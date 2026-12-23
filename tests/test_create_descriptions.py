"""Description persistence through the folder creator without model dependencies."""

import ast
import builtins
import math
import os
from pathlib import Path
import tempfile
import types
import unittest
from unittest.mock import Mock, patch


ROOT = Path(__file__).resolve().parents[1]


class NodeOutput:
    def __init__(self, value):
        self.result = value


def creator_namespace():
    waveform = types.SimpleNamespace(shape=(1, 100))
    latent = types.SimpleNamespace(shape=(1, 32, 1, 40))
    latent.to = lambda dtype: latent
    namespace = {
        "os": os, "math": math, "List": list, "Tuple": tuple, "H3RefMod": object,
        "io": types.SimpleNamespace(ComfyNode=object, NodeOutput=NodeOutput),
        "torch": types.SimpleNamespace(float16="float16"),
        "comfy": types.SimpleNamespace(
            model_management=types.SimpleNamespace(get_torch_device=lambda: "cpu"),
            utils=types.SimpleNamespace(ProgressBar=lambda count: Mock()),
        ),
        "_sanitize_name": lambda name: name,
        "_resolve_folder": lambda folder: folder,
        "_folder_refmod_name": lambda folder: Path(folder).name,
        "normalize_mode": lambda mode: mode,
        "_apply_extraction_preset": lambda *args: args[:9],
        "_scan_folder": lambda folder: ([], [os.path.join(folder, "voice.wav")]),
        "_load_audio_waveform": lambda path: (waveform, 100),
        "_encode_ref_audio": lambda *args: latent,
        "_crop_audio_latent": lambda value, *args: value,
        "_resolve_output_dir": lambda subfolder: "/unused",
        "_base_refmod_name": lambda name: name,
        "_paired_refmod_names": lambda name: (name + "_visual", name + "_audio"),
        "_unique_bundle_mod_path": lambda folder, name: (name, folder + "/" + name),
        "_unique_split_mod_paths": lambda folder, name, audio: (
            name, name + "_visual", folder + "/" + name + "_visual",
            name + "_audio", folder + "/" + name + "_audio",
        ),
        "_make_audio_refmod": lambda name, latent, concept, description, **kwargs:
            types.SimpleNamespace(name=name, description=description, save=lambda path: path + ".safetensors"),
        "_check_total_token_budget": lambda rows, limit: 0,
        "_summarize": lambda mod: mod.name,
        "save_refmod_bundle": Mock(return_value="saved.safetensors"),
        "_copy_refmod_thumbnail": Mock(), "_MOD_CACHE": {}, "_MOD_CACHE_MAX": 24,
        "_nodes_mod": types.SimpleNamespace(_MOD_LIST_CACHE_KEY=None),
    }
    tree = ast.parse((ROOT / "nodes/refmod_create.py").read_text(encoding="utf-8"))
    tree.body = [
        node for node in tree.body
        if isinstance(node, (ast.FunctionDef, ast.ClassDef))
        and node.name in ("_auto_folder_description", "_create_mod_from_folder", "H3RefModCreateFromFolder")
    ]
    exec(compile(tree, "refmod_create.py", "exec"), namespace)
    return namespace


class CreateDescriptionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.folder = Path(self.temp.name) / "Alice"
        self.folder.mkdir()
        self.namespace = creator_namespace()
        self.node = self.namespace["H3RefModCreateFromFolder"]
        self.prints = patch("builtins.print")
        self.prints.start()
        self.addCleanup(self.prints.stop)

    def run_creator(self, **kwargs):
        return self.node.execute(
            str(self.folder), True, "ignored", "encode", "identity", "voice",
            vae=None, audio_vae=object(), **kwargs,
        ).result

    def test_description_round_trip_and_fallback(self):
        path = self.folder / "description.txt"
        self.assertEqual(self.run_creator(save=False)[0][0].description, "Alice persona reference mod")
        self.assertFalse(path.exists())
        path.write_text("  Existing café\nsecond line  ", encoding="utf-8")
        self.assertEqual(self.run_creator(save=True)[0][0].description, "Existing café\nsecond line")
        self.assertEqual(path.read_text(encoding="utf-8"), "  Existing café\nsecond line  ")
        self.assertEqual(self.run_creator(save=False, description="unsaved edit")[0][0].description, "unsaved edit")
        self.assertIn("Existing café", path.read_text(encoding="utf-8"))
        self.assertEqual(self.run_creator(save=True, description=" New text \nline two ")[0][0].description, "New text \nline two")
        self.assertEqual(path.read_text(encoding="utf-8"), "New text \nline two")
        self.assertEqual(self.run_creator(save=False)[0][0].description, "New text \nline two")
        self.assertEqual(self.run_creator(save=True, save_layout="separate_files", description="Split file")[0][0].description, "Split file")
        self.assertEqual(path.read_text(encoding="utf-8"), "Split file")
        path.write_text(" \n ", encoding="utf-8")
        self.assertEqual(self.run_creator(save=False)[0][0].description, "Alice persona reference mod")

    def test_batch_uses_each_subfolder_description(self):
        first = self.folder / "first"
        second = self.folder / "second"
        first.mkdir()
        second.mkdir()
        (first / "description.txt").write_text("First description", encoding="utf-8")
        rows = self.run_creator(use_subfolders=True, save=True, description="ignored")
        self.assertEqual([row[0].description for row in rows], ["First description", "second persona reference mod"])
        self.assertFalse((second / "description.txt").exists())

    def test_errors_are_reported_and_failed_save_does_not_replace_source(self):
        path = self.folder / "description.txt"
        path.write_bytes(b"\xff")
        with self.assertRaises(UnicodeDecodeError):
            self.run_creator(save=False)
        path.write_text("original", encoding="utf-8")
        self.namespace["save_refmod_bundle"].side_effect = RuntimeError("save failed")
        with self.assertRaisesRegex(RuntimeError, "save failed"):
            self.run_creator(save=True, description="do not write")
        self.assertEqual(path.read_text(encoding="utf-8"), "original")

        self.namespace["save_refmod_bundle"].side_effect = None
        real_open = builtins.open
        def fail_write(filename, mode="r", **kwargs):
            if mode == "w" and filename == str(path):
                raise PermissionError("description is read-only")
            return real_open(filename, mode, **kwargs)
        with patch("builtins.open", side_effect=fail_write):
            with self.assertRaisesRegex(PermissionError, "description is read-only"):
                self.run_creator(save=True, description="cannot write")
        self.assertEqual(path.read_text(encoding="utf-8"), "original")


if __name__ == "__main__":
    unittest.main()
