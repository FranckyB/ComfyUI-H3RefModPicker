"""Tests for the creator's folder-only browser listing."""

import importlib.util
import os
from pathlib import Path
import sys
import tempfile
import types
import unittest
from unittest.mock import patch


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


if __name__ == "__main__":
    unittest.main()
