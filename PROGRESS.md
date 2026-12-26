# Development progress

## 2026-12-26 — RefMod portrait previews

On Dev checkout main (c3d6ab0), the picker and both browser tile sizes now center-crop previews to 2:3. The node caption and dropdown show only the RefMod name, with the full path on hover. New pickers start at 240 × 500. Saved sizes are retained. Browser card minimum widths are 180 and 110 px. List view, IMAGE output and LoRA Picker are unchanged. RefMod portrait changes were committed in b86cfb0. Both Dev pickers now opt into hiding .safetensors in grid, tile and list labels. The LoRA picker also has its own portrait layout in FBnodes. Preserve existing user edits in docs/examples. The earlier Identity+ commit was pushed.

All 22 Python tests and three JS test files passed. A headless Firefox fixture checked the actual panel and tile functions at five sizes with synthetic media. Full ComfyUI visual review remains open. The user wants to consider the FBnodes LoRA picker separately.

## 2026-12-26 — H3 Image and Video

Work was done in `/mnt/Neuralnet/ComfyUI-Dev/custom_nodes/ComfyUI-H3RefModPicker`. Local commit `0c87b03` on `dev-ui-refresh` was one commit ahead of origin at handoff. No push was made.

### Current behavior

- The folder creator offers Stacked (default, stored as `legacy`) and Per Image (`image`). Per Image preserves framing and creates a visual member per picture. By Ratio was removed before release.
- Identity keeps the current packing and sets 1024 px and 8,192 visual tokens. Identity+ selects Per Image, 2048 px and 16,384 tokens. Both use adaptive sizing with Per Image. Advanced exposes the editable limits.
- H3 Image skips RefMod audio through a runtime wrapper around `MiniMaxH3Image.extra_conds` in `py/image_conditioning.py`. Video retains audio. The shared hint formatter removes duplicate concept and description pairs without changing reference weights.
- Numeric controls now drag horizontally. The matching canonical change in `../ComfyUI-FBnodes/js/fbui/scrub.js` remains uncommitted in that separate repository.

### Verification and follow-up

- All 22 Python tests and three JavaScript test files passed. Use `source ../../venv/bin/activate` before running the suites in `AGENTS.md`.
- CPU tests exercised ComfyUI’s image and video conditioning layouts. Full generation remains unverified. After restarting ComfyUI and refreshing the browser, try one Identity+ bundle containing audio in both workflows with Audio enabled. Check that Image finishes without a `ref_audio` error and Video retains audio.
- Check a saved workflow after reload for packing, custom limits and weights. The UI tests simulate widget callbacks.
