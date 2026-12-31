"""Integration tests using ComfyUI's CPU runtime and a shape-preserving VAE stub."""

import importlib.util
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[1]


@unittest.skipUnless((ROOT.parents[1] / "comfy").exists() and
                     importlib.util.find_spec("torch"), "requires ComfyUI environment")
class PackingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        sys.path.insert(0, str(ROOT.parents[1]))
        cls.addClassCleanup(sys.path.pop, 0)
        import comfy.cli_args
        cpu = patch.object(comfy.cli_args.args, "cpu", True)
        cpu.start()
        cls.addClassCleanup(cpu.stop)
        package = types.ModuleType("picker_test")
        package.__path__ = [str(ROOT)]
        routes = types.SimpleNamespace(get=lambda *a: lambda f: f, post=lambda *a: lambda f: f)
        server = types.SimpleNamespace(PromptServer=types.SimpleNamespace(instance=types.SimpleNamespace(routes=routes)))
        for key, value in (("picker_test", package), ("server", server)):
            if key in sys.modules:
                cls.addClassCleanup(sys.modules.__setitem__, key, sys.modules[key])
            else:
                cls.addClassCleanup(sys.modules.pop, key)
            sys.modules[key] = value
        with patch("builtins.print"):
            from picker_test.nodes import refmod_create, refmod_apply
            from picker_test.py import refmod_core
            from comfy.ldm.minimax.model import PackedLayout
            cls.create = refmod_create
            cls.apply = refmod_apply.H3RefModApplySimple
            cls.core = refmod_core
            cls.layout = PackedLayout

    def test_recipe_metadata_describes_paired_and_bundled_mods_without_tensors(self):
        from picker_test.nodes import refmod_loader

        files = {"actor": "/mods/actor", "voice": "/mods/voice"}
        metadata = {"/mods/actor": {"kind": "bundle", "_format_version": 5, "members": [
            {"kind": "image", "name": "face"}, {"kind": "video", "name": "motion"}]},
            "/mods/voice": {"kind": "audio", "name": "voice"}}
        with patch.object(refmod_loader, "_refresh_mod_lookup", return_value=files), \
             patch.object(refmod_loader, "read_refmod_meta", side_effect=metadata.get), \
             patch.object(refmod_loader, "paired_mod_path", return_value="/mods/voice.safetensors"), \
             patch.object(refmod_loader, "_load_mods", side_effect=AssertionError("loaded tensors")):
            read = refmod_loader.H3RefModLoader.recipe_metadata
            self.assertEqual(read("/unknown"), [])
            rows = read("actor")
            self.assertEqual([(r["path"], r["member"], r["kind"]) for r in rows],
                             [("actor", 0, "image"), ("actor", 1, "video"), ("voice", 0, "audio")])
            metadata["/mods/actor"] = {"name": "actor", "kind": "video", "ref_audio_t": 3}
            self.assertEqual([(r["member"], r["kind"]) for r in read("actor")], [(0, "video"), (1, "audio")])

    def test_prompt_hint_preserves_distinct_concepts_and_descriptions(self):
        from picker_test.py.refmod_common import _prompt_hint

        rows = [(types.SimpleNamespace(concept_type=concept, description=description), 1.0)
                for concept, description in [
                    ("identity", "Alice"), ("voice", "Alice"), ("identity", "Alice"),
                    ("identity", ""), ("identity", "Bob"), ("voice", "Alice"),
                ]]
        self.assertEqual(_prompt_hint(rows), "identity: Alice; voice: Alice; identity: Bob")

    def test_sheet_size_before_budget(self):
        for size, limit, expected in [
            ((5500, 3600), 0, (1568, 1024)),
            ((5500, 3600), 1024, (1024, 672)),
            ((3600, 5500), 1024, (672, 1024)),
        ]:
            with patch.object(self.create, "_image_size", return_value=size):
                groups = self.create._visual_groups(["sheet"], "image", 1024, "encode",
                                                    1, 0, "error", limit)
                self.assertEqual(groups, [(["sheet"], expected)])

    def test_long_edge_at_vae(self):
        import torch
        from PIL import Image
        from unittest.mock import Mock

        with tempfile.TemporaryDirectory() as folder:
            Image.new("RGB", (1280, 640)).save(Path(folder) / "sheet.png")
            for packing in ("legacy", "image"):
                with self.subTest(packing=packing), patch.object(self.create, "_resolve_output_dir", return_value=folder):
                    vae = Mock()
                    vae.encode.return_value = torch.ones(1, 24, 1, 20, 40)
                    self.create._create_mod_from_folder(
                        folder, "sheet", "encode", "identity", "voice", vae, save=False,
                        packing=packing, max_long_edge=640, extraction_preset="identity_encode")
                    self.assertEqual(tuple(vae.encode.call_args.args[0].shape), (1, 320, 640, 3))

    def test_shared_error_budget(self):
        with patch.object(self.create, "_image_size", side_effect=[(640, 320), (320, 640)]):
            with self.assertRaisesRegex(ValueError, "400 tokens"):
                self.create._visual_groups(["a", "b"], "image", 1024, "encode", 1, 300, "error")

    def test_round_trip(self):
        import torch
        from PIL import Image

        class VAE:
            def encode(self, image):
                _, h, w, _ = image.shape
                return torch.ones(1, 24, 1, h // 16, w // 16)

            def decode(self, latent):
                h, w = latent.shape[-2:]
                return torch.zeros(1, h, w, 3)

        with tempfile.TemporaryDirectory() as folder:
            for i, size in enumerate([(640, 320), (320, 640), (1280, 640)]):
                Image.new("RGB", size).save(Path(folder) / f"{i}.png")
            for packing, kinds in [("legacy", ["video"]), ("image", ["image"] * 3)]:
                with self.subTest(packing=packing), patch.object(self.create, "_resolve_output_dir", return_value=folder), patch.object(self.create, "_copy_refmod_thumbnail"):
                    rows = self.create._create_mod_from_folder(
                        folder, packing, "encode", "identity", "voice", VAE(),
                        packing=packing, include_images=True, max_tokens=3000)
                    self.assertLessEqual(sum(m.token_count for m, _ in rows), 3000)
                    mods = self.core.load_refmods_from_file(str(Path(folder) / packing))
                    self.assertEqual([m.refmod_member for m in mods], list(range(len(mods))))
                    self.assertTrue(all(m.refmod_stem == str(Path(folder) / packing) for m in mods))
                    self.assertEqual([len(m.enc_frames) for m in mods], [m.latent_t for m in mods])
                    original = [[None, {}]]
                    out = self.apply.execute(original, [(m, 1.0) for m in mods], strength=0.7)
                    blocks = out.result[0][0][1]["minimax_refs"]
                    self.assertEqual(original[0][1], {})
                    self.assertEqual([b["kind"] for b in blocks], kinds)
                    self.assertGreater(blocks[0]["latent_w"], blocks[0]["latent_h"])
                    if packing == "image":
                        self.assertLess(blocks[1]["latent_w"], blocks[1]["latent_h"])
                    self.layout(8, 1, 64, 64, 0, refs=blocks)

    def test_per_image_audio_round_trip(self):
        import torch
        from PIL import Image
        from unittest.mock import Mock
        from comfy.ldm.minimax.vae import H3ImageVAE

        with tempfile.TemporaryDirectory() as folder:
            for i in range(2):
                Image.new("RGB", (512, 512)).save(Path(folder) / f"{i}.png")
            (Path(folder) / "voice.wav").touch()
            for layout, edge in [("bundle", 1024), ("separate_files", 512)]:
                vae = Mock()
                if layout == "bundle":
                    vae.first_stage_model = Mock(spec=H3ImageVAE)
                vae.encode.return_value = torch.ones(1, 24, 1, edge // 16, edge // 16)
                audio = torch.ones(1, 32, 2, 8)
                with (
                    self.subTest(layout=layout),
                    patch.object(self.create, "_resolve_output_dir", return_value=folder),
                    patch.object(self.create, "_copy_refmod_thumbnail"),
                    patch.object(self.create, "_load_audio_waveform", return_value=(torch.ones(2, 320), 32000)),
                    patch.object(self.create, "_encode_ref_audio", return_value=audio),
                ):
                    self.create._create_mod_from_folder(
                        folder, layout, "encode", "identity", "voice", vae, audio_vae=object(),
                        packing="image", save_layout=layout)
                    self.assertEqual(vae.encode.call_count, 2)
                    self.assertEqual(vae.encode.call_args.args[0].shape[1], edge)
                    names = [layout] if layout == "bundle" else self.create._paired_refmod_names(layout)
                    mods = [mod for name in names
                            for mod in self.core.load_refmods_from_file(str(Path(folder) / name))]
                    self.assertEqual([m.kind for m in mods], ["image", "image", "audio"])
                    self.assertTrue(torch.equal(mods[-1].latent, audio))

    def test_matching_canvas_skips_image_and_mask_resampling(self):
        import torch

        rgba = torch.rand(1, 64, 96, 4)
        mask = rgba[..., 3]
        with patch.object(self.create.comfy.utils, "common_upscale") as resize:
            for canvas in (None, (96, 64)):
                rgb = self.create._resize_ref(rgba, 1024, canvas)
                self.assertTrue(torch.equal(rgb, rgba[..., :3]))
            self.assertTrue(torch.equal(self.create._resize_mask(mask, 64, 96), mask))
            resize.assert_not_called()

    def test_adaptive_group_sizes(self):
        sizes = {"small": (512, 512), "large": (4096, 4096)}
        with patch.object(self.create, "_image_size", side_effect=sizes.get):
            def plan(packing, budget, **kwargs):
                return self.create._visual_groups(
                    list(sizes), packing, 2048, "encode", 2, budget, "error",
                    adaptive=True, **kwargs)

            self.assertEqual(plan("image", 8192), [
                (["small"], (512, 512)), (["large"], (1952, 1952))])
            self.assertEqual(plan("image", 16384)[1][1], (2048, 2048))
            self.assertEqual(plan("image", 16384, remaining_tokens=2560)[1][1], (1024, 1024))
            self.assertEqual(plan("image", 0, max_long_edge=1280)[1][1], (1280, 1280))
            self.assertEqual(plan("legacy", 16384), [(list(sizes), None)])

    def test_identity_plus_backend_budget(self):
        from unittest.mock import Mock

        with (
            tempfile.TemporaryDirectory() as folder,
            patch.object(self.create, "_scan_folder", return_value=(list("abcd"), [])),
            patch.object(self.create, "_image_size", return_value=(2048, 2048)),
            patch.object(self.create, "_resolve_output_dir", return_value=folder),
            patch.object(self.create, "_summarize", return_value="test"),
            patch.object(self.create, "_encode_visual_group", return_value=Mock(token_count=1)) as encode,
        ):
            for preset, limit, budget, edge in [
                ("manual", 1024, 8192, 1024),
                ("identity_encode", 1024, 8192, 1024),
                ("identity_encode", 2048, 8192, 1440),
                ("identity_plus", 2048, 16384, 2048),
                ("identity_plus", 2048, 8192, 1440),
                ("identity_plus", 1536, 16384, 1536),
            ]:
                self.create._create_mod_from_folder(
                    folder, "test", "encode", "identity", "voice", Mock(), save=False,
                    extraction_preset=preset, packing="image", max_tokens=budget, ref_resolution=limit)
                self.assertEqual(encode.call_args.args[1], (edge, edge))

    def test_image_skips_refmod_audio_without_changing_video(self):
        import torch
        import comfy.model_management
        from comfy.model_base import MiniMaxH3, MiniMaxH3Image
        from unittest.mock import Mock

        audio = torch.ones(1, 32, 2, 8)
        picture = dict(kind="image", latent=torch.ones(1, 24, 1, 8, 8), latent_h=8, latent_w=8)
        sound = dict(kind="audio", ref_audio_t=8, audio_latent=audio)
        combined = dict(picture, kind="video_audio", latent_t=1, ref_audio_t=8, audio_latent=audio)
        mods = []
        for block in (picture, sound, combined):
            mod = Mock()
            mod.ref_block.return_value = block
            mods.append((mod, 1.0))
        conditioning = self.apply.execute([[None, {}]], mods).result[0]
        metadata = conditioning[0][1]

        def payload(model_type, refs, shapes):
            model = object.__new__(model_type)
            model.latent_shapes = None
            model.concat_cond = model.encode_adm = lambda **kwargs: None
            with patch.object(comfy.model_management, "in_training", True):
                result = model.extra_conds(
                    minimax_refs=refs, cross_attn=torch.zeros(1, 8, 4),
                    noise=torch.zeros(1, 24, 1, 8, 8), latent_shapes=shapes)
            return result["minimax_payload"].cond

        refs = metadata["minimax_refs"]
        image = payload(MiniMaxH3Image, refs, None)
        self.assertEqual([r["kind"] for r in image["refs"]], ["image", "video"])
        self.assertEqual(len(image["cond_video_latents"]), 2)
        self.assertEqual(image["cond_audio_latents"], [])
        self.assertNotIn("ref_audio", [s[2] for s in image["layout"].segments])
        self.assertEqual(payload(MiniMaxH3Image, refs[1:2], None)["refs"], [])
        video = payload(MiniMaxH3, refs, [(1, 24, 1, 8, 8), (1, 32, 2, 8)])
        self.assertEqual(len(video["cond_audio_latents"]), 2)
        self.assertIn("ref_audio", [s[2] for s in video["layout"].segments])
        self.assertIs(refs[2]["audio_latent"], audio)
