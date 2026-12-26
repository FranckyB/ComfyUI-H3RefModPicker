# Development progress

<!-- Update the existing entry for related fixes until pushed. -->

## Visual RefMod Picker — pending

The picker and browser tiles use 2:3 previews. Corner resizing now matches FBnodes and preserves saved sizes until dragged. Videos loop muted on hover. Still images take priority. Video-only previews leave IMAGE blank.

All 23 Python tests and four JS test files passed. Firefox fixtures verified playback and dragging. Check resize smoothness in Classic and Nodes 2.0 in ComfyUI-Dev.

## RefMod folder creator — 2026-12-26

- Stacked is the default (`legacy`). Per Image (`image`) preserves framing and creates one visual member per picture. By Ratio was removed before release.
- Identity keeps the selected packing and sets 1,024 px and 8,192 visual tokens. Identity+ selects Per Image with 2,048 px and 16,384 tokens. Both use adaptive sizing with Per Image.
- Advanced exposes editable limits. Numeric controls drag horizontally.

## H3 Image and Video — live checks pending

H3 Image skips RefMod audio through a wrapper around `MiniMaxH3Image.extra_conds` in `py/image_conditioning.py`. Video retains audio. The shared hint formatter deduplicates concept and description pairs without changing reference weights.

CPU tests passed. Live generation remains unverified. Run an Identity+ bundle with audio enabled in both workflows. Confirm Image skips audio without a `ref_audio` error and Video retains audio. Check packing, custom limits and weights after workflow reload.
