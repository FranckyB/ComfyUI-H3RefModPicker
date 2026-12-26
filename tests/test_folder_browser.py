"""Tests for the creator's folder-only browser listing."""

import ast
import importlib.util
import os
from pathlib import Path
import re
import shutil
import sys
import tempfile
import types
import unittest
from unittest.mock import Mock, patch


ROOT = Path(__file__).resolve().parents[1]
PACKAGE = "_folder_browser_test"
package = types.ModuleType(PACKAGE)
package.__path__ = [str(ROOT)]
py_package = types.ModuleType(f"{PACKAGE}.py")
py_package.__path__ = [str(ROOT / "py")]
common = types.ModuleType(f"{PACKAGE}.py.refmod_common")
common.refmods_dir = lambda: ""
common.refmods_dirs = lambda: []
core = types.ModuleType(f"{PACKAGE}.py.refmod_core")
core.read_refmod_meta = lambda path: None
core.refmod_capabilities = lambda meta: {}
spec = importlib.util.spec_from_file_location(f"{PACKAGE}.py.refmod_browser", ROOT / "py" / "refmod_browser.py")
browser = importlib.util.module_from_spec(spec)
with patch.dict(sys.modules, {
    PACKAGE: package,
    f"{PACKAGE}.py": py_package,
    f"{PACKAGE}.py.refmod_common": common,
    f"{PACKAGE}.py.refmod_core": core,
}):
    spec.loader.exec_module(browser)


class FolderBrowserTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.input = self.root / "input"
        self.output = self.root / "output"
        self.input.mkdir()
        self.output.mkdir()
        self.folder_paths = types.SimpleNamespace(
            get_input_directory=lambda: str(self.input),
            get_output_directory=lambda: str(self.output),
        )
        self.modules = patch.dict(sys.modules, {"folder_paths": self.folder_paths})
        self.modules.start()
        self.addCleanup(self.modules.stop)

    def test_roots_and_relative_folder(self):
        folder = self.input / "dataset"
        folder.mkdir()
        (folder / "subfolder").mkdir()
        (folder / ".hidden").mkdir()
        (folder / "image.png").touch()
        listing = browser.folder_browser_listing("dataset")
        self.assertEqual(listing["current_path"], str(folder))
        self.assertEqual(listing["parent_path"], str(self.input))
        self.assertEqual(listing["roots"], [str(self.input), str(self.output)])
        self.assertEqual(listing["dirs"], [{"name": "subfolder", "path": str(folder / "subfolder")}])
        self.assertEqual(listing["files"], [])
        self.assertEqual(browser.folder_browser_listing(), {
            "ok": True, "mode": "roots", "roots": [str(self.input), str(self.output)],
        })

    def test_absolute_output_and_other_locations(self):
        for folder in (self.output, self.root):
            with self.subTest(folder=folder):
                self.assertEqual(browser.folder_browser_listing(str(folder))["current_path"], str(folder))
        root_listing = browser.folder_browser_listing(os.path.abspath(os.sep))
        self.assertIsNone(root_listing["parent_path"])

    def test_missing_and_inaccessible_folders_fail(self):
        with self.assertRaisesRegex(ValueError, "Folder not found"):
            browser.folder_browser_listing("missing")
        with patch.object(browser.os, "scandir", side_effect=PermissionError()):
            with self.assertRaisesRegex(ValueError, "Access denied"):
                browser.folder_browser_listing(str(self.input))

    def test_refmod_browser_remains_restricted(self):
        with patch.object(browser, "browser_roots", return_value=[str(self.input)]):
            with self.assertRaisesRegex(ValueError, "outside models/refmods"):
                browser.safe_dir_path(str(self.output))

    def test_split_names_pair_and_show_the_versioned_preview(self):
        for visual, audio in (
            ("Sleepy_refMod_v2_visual", "Sleepy_refMod_v2_audio"),
            ("Sleepy_refMod_v2_video", "Sleepy_refMod_v2_audio"),
            ("Sleepy_refMod_visual_v2", "Sleepy_refMod_audio_v2"),
            ("Sleepy_refMod_Video_v2", "Sleepy_refMod_Audio_v2"),
            ("Sleepy_refMod_visual_2", "Sleepy_refMod_audio_2"),
            ("Sleepy_refMod_visual_v2", "Sleepy_refMod_v2_audio"),
        ):
            with self.subTest(visual=visual, audio=audio), tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                visual_path = root / (visual + ".safetensors")
                audio_path = root / (audio + ".safetensors")
                preview = root / ("Sleepy_refMod_2.png" if visual.endswith("_2") else "Sleepy_refMod_v2.png")
                for path in (visual_path, audio_path, preview):
                    path.touch()
                self.assertEqual(browser.paired_mod_path(str(visual_path)[:-12], "audio"), str(audio_path))
                self.assertEqual(browser.paired_mod_path(str(audio_path)[:-12], "visual"), str(visual_path))
                self.assertEqual(browser._find_preview(str(visual_path)[:-12]), str(preview))
                with patch.object(browser, "read_refmod_meta", side_effect=lambda path: {
                    "kind": "audio" if "_audio" in path.lower() else "video",
                }), patch.object(browser, "refmod_capabilities", side_effect=lambda meta: {
                    "kind": meta["kind"], "has_visual": meta["kind"] == "video", "has_audio": meta["kind"] == "audio",
                }):
                    visual_entry = browser._mod_entry(str(visual_path))
                    self.assertIsNone(browser._mod_entry(str(audio_path)))
                self.assertTrue(visual_entry["paired_split"])
                self.assertTrue(visual_entry["has_visual"] and visual_entry["has_audio"])
                self.assertEqual(visual_entry["preview_path"], str(preview))
                self.assertEqual(visual_entry["name"], preview.stem + ".safetensors")

    def test_version_pairing_does_not_mix_versions_or_treat_two_visuals_as_audio(self):
        for name in ("Sleepy_visual_v2", "Sleepy_video_v2", "Sleepy_audio_v3"):
            (self.root / (name + ".safetensors")).touch()
        visual = str(self.root / "Sleepy_visual_v2")
        self.assertIsNone(browser.paired_mod_path(visual, "audio"))
        self.assertIsNone(browser.paired_mod_path(visual, "visual"))
        with patch.object(browser, "read_refmod_meta", return_value={"kind": "video"}), \
             patch.object(browser, "refmod_capabilities", return_value={"kind": "video", "has_visual": True, "has_audio": False}):
            entry = browser._mod_entry(visual + ".safetensors")
        self.assertFalse(entry["paired_split"])
        self.assertFalse(entry["has_audio"])

    def test_video_preview_matches_bundles_and_split_pairs_without_replacing_stills(self):
        for ext in browser.VIDEO_PREVIEW_EXTS:
            with self.subTest(ext=ext), tempfile.TemporaryDirectory() as folder:
                base = Path(folder) / "Example_v2"
                video = base.with_suffix(ext)
                video.touch()
                self.assertEqual(browser._find_preview(str(base)), str(video))
                visual = str(base) + "_visual"
                self.assertEqual(browser._find_preview(visual), str(video))
                Path(visual + ".jpg").touch()
                self.assertEqual(browser._find_preview(visual), visual + ".jpg")

    def test_picker_loads_versioned_split_pair(self):
        tree = ast.parse((ROOT / "nodes/refmod_visual_picker.py").read_text(encoding="utf-8"))
        tree.body = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == "_load_mods_from_path"]
        namespace = {
            "List": list, "H3RefMod": object, "safe_file_path": lambda path: path,
            "paired_mod_path": browser.paired_mod_path,
            "_VISUAL_MOD_CACHE": {}, "_VISUAL_MOD_CACHE_MAX": 24,
            "load_refmods_from_file": Mock(side_effect=lambda path, device: [
                types.SimpleNamespace(kind="audio" if "_audio" in path else "video", name=path),
            ]),
        }
        exec(compile(tree, "refmod_visual_picker.py", "exec"), namespace)
        for visual, audio in (("Sleepy_v2_visual", "Sleepy_v2_audio"), ("Sleepy_visual_v3", "Sleepy_audio_v3")):
            for name in (visual, audio):
                (self.root / (name + ".safetensors")).touch()
            mods = namespace["_load_mods_from_path"](str(self.root / (visual + ".safetensors")))
            self.assertEqual([mod.kind for mod in mods], ["video", "audio"])
            self.assertEqual(mods[1].name, str(self.root / audio))

    def test_split_saves_put_versions_before_modality_and_avoid_existing_files(self):
        tree = ast.parse((ROOT / "nodes/refmod_create.py").read_text(encoding="utf-8"))
        names = {"_sanitize_name", "_base_refmod_name", "_paired_refmod_names", "_unique_split_mod_paths", "_copy_refmod_thumbnail"}
        tree.body = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name in names]
        namespace = {
            "os": os, "re": re, "Tuple": tuple, "List": list, "VISUAL_SUFFIX": "_visual", "AUDIO_SUFFIX": "_audio",
            "VISUAL_FILE_SUFFIXES": browser.VISUAL_FILE_SUFFIXES, "AUDIO_FILE_SUFFIXES": browser.AUDIO_FILE_SUFFIXES,
            "_strip_known_suffix": browser._strip_known_suffix, "_split_mod_stems": browser._split_mod_stems,
            "shutil": shutil, "_choose_thumb_source": lambda images: images[0],
        }
        exec(compile(tree, "refmod_create.py", "exec"), namespace)
        unique = namespace["_unique_split_mod_paths"]
        self.assertEqual(unique(str(self.root), "Sleepy_visual_v2", True)[0:2], ("Sleepy_v2", "Sleepy_v2_visual"))
        for name in ("Sleepy_visual", "Sleepy_audio_v2", "Sleepy_v3_video"):
            (self.root / (name + ".safetensors")).touch()
        result = unique(str(self.root), "Sleepy", True)
        self.assertEqual((result[0], result[1], result[3]), ("Sleepy_v4", "Sleepy_v4_visual", "Sleepy_v4_audio"))
        self.assertEqual(unique(str(self.root), "Sleepy_v2", True)[0], "Sleepy_v4")
        source = self.root / "source.png"
        source.write_bytes(b"preview")
        with patch("builtins.print"):
            namespace["_copy_refmod_thumbnail"]([str(source)], result[2])
        self.assertEqual((self.root / "Sleepy_v4.png").read_bytes(), b"preview")

    def test_simple_loader_combines_pairs_without_changing_saved_audio_or_decode(self):
        first, second = self.root / "first", self.root / "second"
        for root in (first, second):
            (root / "people").mkdir(parents=True)
            for name in ("Sleepy_v2_visual", "Sleepy_v2_audio"):
                (root / "people" / (name + ".safetensors")).touch()
        for name in ("Legacy_video_v3", "Legacy_audio_v3", "Solo_audio", "Invalid_visual", "Invalid_audio",
                     "Embedded_visual", "Embedded_audio"):
            (first / "people" / (name + ".safetensors")).touch()

        def metadata(path):
            name = Path(path).name
            if name == "Invalid_audio":
                return None
            if name == "Embedded_visual":
                return {"kind": "bundle"}
            return {"kind": "audio" if "_audio" in name else "video"}

        def capabilities(meta):
            return {"kind": meta["kind"], "has_visual": meta["kind"] in ("video", "bundle"),
                    "has_audio": meta["kind"] in ("audio", "bundle")}

        tree = ast.parse((ROOT / "nodes/refmod_loader.py").read_text(encoding="utf-8"))
        names = {
            "_iter_mod_paths", "_mod_scan_signature", "_root_display_labels", "_refresh_mod_lookup", "_list_mod_names",
            "_find_mod_path", "_load_mods", "_load_mod", "_paired_audio_name", "_simple_mod_options", "_mod_capabilities",
            "_normalize_weight", "_expand_weight", "_append_weighted_mod", "_weight_display", "H3RefModLoader",
        }
        tree.body = [node for node in tree.body if isinstance(node, (ast.FunctionDef, ast.ClassDef)) and node.name in names]
        namespace = {
            "os": os, "Dict": dict, "List": list, "Tuple": tuple, "H3RefMod": object,
            "refmods_dirs": lambda: [str(first), str(second)], "read_refmod_meta": metadata,
            "refmod_capabilities": capabilities, "paired_mod_path": browser.paired_mod_path,
            "load_refmods_from_file": Mock(side_effect=lambda path, device: [
                types.SimpleNamespace(name=path, kind=metadata(path)["kind"]),
            ]),
            "_MOD_CACHE": {}, "_MOD_CACHE_MAX": 24, "_MOD_LIST_CACHE_KEY": None,
            "_MOD_LIST_CACHE_VAL": None, "_MOD_PATH_CACHE_KEY": None, "_MOD_PATH_CACHE_VAL": {},
            "_MOD_SKIP_DIRS": set(), "_MAX_WEIGHT": 10.0, "_prompt_hint": lambda rows: "",
        }
        exec(compile(tree, "refmod_loader.py", "exec"), namespace)
        options = namespace["_simple_mod_options"]()
        self.assertEqual(set(options["hidden"]), {
            "people/Sleepy_v2_audio", "[second] people/Sleepy_v2_audio", "people/Legacy_audio_v3",
        })
        self.assertEqual(set(options["paired"]), {
            "people/Sleepy_v2_visual", "[second] people/Sleepy_v2_visual", "people/Legacy_video_v3",
        })
        self.assertIn("people/Sleepy_v2_audio", namespace["_list_mod_names"]())
        self.assertEqual(namespace["_mod_capabilities"]("people/Sleepy_v2_visual"), {"has_visual": True, "has_audio": True})
        self.assertEqual(namespace["_mod_capabilities"]("people/Solo_audio"), {"has_visual": False, "has_audio": True})
        loader = namespace["H3RefModLoader"]()
        visual_name = "people/Sleepy_v2_visual"
        with patch("builtins.print"):
            self.assertEqual([mod.kind for mod in namespace["_load_mods"](visual_name)], ["video"])
            rows, _ = loader.load(visual_name, video_weight=0.5, audio_weight=0.25)
            audio_only, _ = loader.load("people/Sleepy_v2_audio")
            other, _ = loader.load("[second] people/Sleepy_v2_visual")
            legacy, _ = loader.load("people/Legacy_video_v3")
            embedded, _ = loader.load("people/Embedded_visual")
            muted, _ = loader.load(visual_name, video_weight=1, audio_weight=0)
        self.assertEqual([(mod.kind, weight) for mod, weight in rows], [("video", 0.5), ("audio", 0.25)])
        self.assertEqual([mod.kind for mod, _ in audio_only], ["audio"])
        self.assertTrue(all(mod.name.startswith(str(second)) for mod, _ in other))
        self.assertEqual([mod.kind for mod, _ in legacy], ["video", "audio"])
        self.assertEqual(len(embedded), 1)
        self.assertNotIn("people/Embedded_audio", options["hidden"])
        self.assertEqual([mod.kind for mod, _ in muted], ["video"])


if __name__ == "__main__":
    unittest.main()
