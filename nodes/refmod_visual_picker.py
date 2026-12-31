from __future__ import annotations

import asyncio
import io
import os
from typing import Dict, List, Tuple

import numpy as np
import server
import torch
from PIL import Image, ImageOps

from ..py.refmod_browser import (
    PREVIEW_EXTS,
    VIDEO_PREVIEW_EXTS,
    _find_preview,
    browser_root,
    file_browser_listing,
    folder_browser_listing,
    list_browser_dir,
    paired_mod_path,
    safe_file_path,
)
from ..py.refmod_core import H3RefMod, load_refmods_from_file
from ..py.refmod_common import _prompt_hint
from .refmod_loader import _MAX_WEIGHT, _find_mod_path, _append_weighted_mod, _weight_display

_VISUAL_MOD_CACHE: Dict[str, Tuple[H3RefMod, ...]] = {}
_VISUAL_MOD_CACHE_MAX = 24


def _load_mods_from_path(mod_path: str) -> List[H3RefMod]:
    path = safe_file_path(mod_path)
    if not path.lower().endswith(".safetensors"):
        raise ValueError("Selected file is not a RefMod safetensors file.")
    if path in _VISUAL_MOD_CACHE:
        return list(_VISUAL_MOD_CACHE[path])
    mods = list(load_refmods_from_file(path[:-len(".safetensors")], device="cpu"))
    if not any(mod.kind == "audio" for mod in mods):
        paired_audio = paired_mod_path(path[:-len(".safetensors")], "audio")
        if paired_audio is not None:
            mods.extend(load_refmods_from_file(paired_audio[:-len(".safetensors")], device="cpu"))
    _VISUAL_MOD_CACHE[path] = tuple(mods)
    if len(_VISUAL_MOD_CACHE) > _VISUAL_MOD_CACHE_MAX:
        _VISUAL_MOD_CACHE.pop(next(iter(_VISUAL_MOD_CACHE)))
    return mods


def _preview_image(mod_path: str) -> torch.Tensor:
    """The RefMod's preview picture (same base name) as an IMAGE, or a small
    black one when there is none, as Visual LoRA Picker+'s image output."""
    preview = _find_preview(mod_path[:-len(".safetensors")]) if mod_path else None
    if not preview or preview.lower().endswith(VIDEO_PREVIEW_EXTS):
        return torch.zeros((1, 64, 64, 3), dtype=torch.float32)
    with Image.open(preview) as img:
        picture = np.array(ImageOps.exif_transpose(img).convert("RGB")).astype(np.float32) / 255.0
    return torch.from_numpy(picture).unsqueeze(0)


def _pick_result(rows, hint, preview):
    # A ui payload is what makes ComfyUI send executed. The card then reloads
    # the matching RefMod picture; it does not need a temp copy.
    return {"ui": {"preview": [True]}, "result": (rows, hint, preview)}


class H3RefModVisualPicker:
    """Pick a RefMod by browsing models/refmods thumbnails and append it to a bundle."""

    NAME = "Visual RefMod Picker"
    CATEGORY = "H3RefModPicker"

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "mod_path": (
                    "STRING",
                    {
                        "default": "",
                        "tooltip": "Selected RefMod safetensors path from the thumbnail browser.",
                    },
                ),
                "video_weight": (
                    "FLOAT",
                    {
                        "default": 1.0,
                        "min": 0.0,
                        "max": _MAX_WEIGHT,
                        "step": 0.01,
                        "tooltip": "Unified video weight control. 0 skips video. 0..1 behaves like the old strength control. Values above 1 repeat the same video RefMod as extra copies.",
                    },
                ),
                "audio_weight": (
                    "FLOAT",
                    {
                        "default": 1.0,
                        "min": 0.0,
                        "max": _MAX_WEIGHT,
                        "step": 0.01,
                        "tooltip": "Unified audio weight control. 0 skips audio. 0..1 behaves like the old audio strength control. Values above 1 repeat the same audio RefMod as extra copies.",
                    },
                ),
            },
            "optional": {
                "mods": ("H3_REF_MODS",),
            },
        }

    RETURN_TYPES = ("H3_REF_MODS", "STRING", "IMAGE")
    RETURN_NAMES = ("mods", "prompt_hint", "image")
    FUNCTION = "pick"
    DESCRIPTION = (
        "Pick a RefMod by browsing models/refmods and its subfolders. "
        "Shows a matching image or video preview. Hover to play videos; "
        "otherwise a placeholder is used. When a matching *_Audio file exists "
        "beside a *_Video or *_Visual file, both are loaded together and appended to the bundle, "
        "with separate video/audio weights. A weight in 0..1 behaves like the old strength control; "
        "a weight above 1 repeats the same RefMod as extra copies. Legacy combined RefMods still use one shared video weight."
    )

    @classmethod
    def VALIDATE_INPUTS(cls, **kwargs):
        return True

    def pick(self, mod_path: str, video_weight: float = 1.0, audio_weight: float = 1.0,
             mods=None, strength=None, audio_strength=None):
        rows: List[Tuple[H3RefMod, float]] = []
        if mods is not None and isinstance(mods, (list, tuple)):
            rows.extend(list(mods))

        selected = str(mod_path or "").strip()
        if not selected or selected.lower() == "(none)":
            hint = _prompt_hint(rows)
            return _pick_result(rows, hint, _preview_image(""))

        if strength is not None:
            video_weight = strength
        if audio_strength is not None:
            audio_weight = audio_strength
        selected_mods = _load_mods_from_path(selected)
        hint_rows = list(mods) if mods is not None and isinstance(mods, (list, tuple)) else []
        summaries = []
        for mod in selected_mods:
            weight = audio_weight if mod.kind == "audio" else video_weight
            clipped = _append_weighted_mod(rows, mod, weight)
            if clipped > 0.0:
                hint_rows.append((mod, min(1.0, clipped)))
            summaries.append(f"{mod.name}({_weight_display(clipped)})")
        print("[H3RefModVisualPicker] " + ", ".join(summaries))
        hint = _prompt_hint(hint_rows)
        if hint:
            print(f"[H3RefModVisualPicker] prompt_hint: {hint}")
        return _pick_result(rows, hint, _preview_image(safe_file_path(selected)))


NODE_CLASS_MAPPINGS = {"H3RefModVisualPicker": H3RefModVisualPicker}
NODE_DISPLAY_NAME_MAPPINGS = {"H3RefModVisualPicker": "Visual H3 RefMod Picker"}


@server.PromptServer.instance.routes.get("/h3refmods/refmod-browser/root")
async def refmod_browser_root(request):
    try:
        return server.web.json_response({"ok": True, "root": browser_root()})
    except Exception as exc:
        return server.web.json_response({"ok": False, "error": str(exc)}, status=500)


@server.PromptServer.instance.routes.get("/h3refmods/refmod-browser/list")
async def refmod_browser_list(request):
    try:
        data = list_browser_dir(request.query.get("path", "").strip())
        return server.web.json_response({"ok": True, **data})
    except ValueError as exc:
        return server.web.json_response({"ok": False, "error": str(exc)}, status=404)
    except Exception as exc:
        return server.web.json_response({"ok": False, "error": str(exc)}, status=500)


@server.PromptServer.instance.routes.get("/h3refmods/path-browser/list")
async def refmod_file_browser_list(request):
    """The listing for the shared file browser (js/file_browser.js)."""
    try:
        path = request.query.get("path", "").strip()
        listing = folder_browser_listing if request.query.get("kind") == "folder" else file_browser_listing
        return server.web.json_response(listing(path))
    except ValueError as exc:
        return server.web.json_response({"ok": False, "error": str(exc)}, status=404)
    except Exception as exc:
        return server.web.json_response({"ok": False, "error": str(exc)}, status=500)


def _recipe_thumbnail(name: str) -> bytes:
    # Resolve the same portable name used for loading, including duplicate roots.
    stem = _find_mod_path(name)
    preview = _find_preview(stem)
    if not preview or not preview.lower().endswith(PREVIEW_EXTS):
        raise FileNotFoundError(name)
    with Image.open(safe_file_path(preview)) as source:
        source.thumbnail((360, 480))
        image = ImageOps.exif_transpose(source)
        buf = io.BytesIO()
        image.convert("RGBA").save(buf, format="PNG")
        return buf.getvalue()


@server.PromptServer.instance.routes.get("/h3refmods/refmod-browser/thumbnail")
async def refmod_thumbnail(request):
    try:
        data = await asyncio.to_thread(_recipe_thumbnail, request.query.get("name", ""))
    except (OSError, ValueError):
        return server.web.Response(status=404)
    return server.web.Response(body=data, content_type="image/png", headers={"Cache-Control": "private, max-age=60"})


@server.PromptServer.instance.routes.get("/h3refmods/refmod-browser/file")
async def refmod_browser_file(request):
    try:
        path = safe_file_path(request.query.get("path", "").strip())
        if os.path.splitext(path)[1].lower() not in PREVIEW_EXTS + VIDEO_PREVIEW_EXTS:
            return server.web.json_response(
                {"ok": False, "error": "Unsupported file type"}, status=403
            )
        return server.web.FileResponse(path, headers={"Cache-Control": "no-cache"})
    except ValueError as exc:
        return server.web.json_response({"ok": False, "error": str(exc)}, status=404)
    except Exception as exc:
        return server.web.json_response({"ok": False, "error": str(exc)}, status=500)


def _preview_frame(path: str, size: int) -> bytes:
    import av

    with av.open(path) as container:
        frame = next(container.decode(video=0), None)
        if frame is None:
            raise ValueError("No video frames")
        image = frame.to_image()
    image.thumbnail((size, size))
    output = io.BytesIO()
    image.save(output, format="JPEG", quality=90)
    return output.getvalue()


@server.PromptServer.instance.routes.get("/h3refmods/refmod-browser/video-frame")
async def refmod_preview_frame(request):
    try:
        path = safe_file_path(request.query.get("filename", ""))
        if not path.lower().endswith(VIDEO_PREVIEW_EXTS):
            return server.web.Response(status=403)
        size = max(1, min(720, int(request.query.get("size", "360"))))
    except ValueError:
        return server.web.Response(status=404)
    try:
        data = await asyncio.to_thread(_preview_frame, path, size)
    except Exception:
        return server.web.Response(status=422)
    return server.web.Response(body=data, content_type="image/jpeg", headers={"Cache-Control": "no-cache"})
