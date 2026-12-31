# Development progress

<!-- Update the existing entry for related fixes until pushed. -->

## Prompt Manager and video recipes — 2026-12-30

Prompt Manager Recipe Extractor now scans VisualLoraPicker, H3RefModVisualPicker and H3RefModLoader from API and canvas metadata. The H3 loader describes registered file members and paired audio using headers only. Without the file the extractor can retain the picker selection but cannot discover bundle contents. FBnodes uses the shared extractor unchanged. Isolated ComfyUI-Dev runs on port 8190 passed two synthetic WebM files through Get Video Components+ and Prompt Manager V2, one prompt-only and one workflow-only. Both recovered the prompt, LoRA at 0.65 and both reference members at 1.3. No model generation. Prompt Manager Python ran 64 with two skips, H3 passed all 24, and FBnodes passed 149 of 151 with the known LoRA merge defaults. JS passed except for the existing GGUF warning text mismatch.

Get Latent Components+ accepts a connected None from Get Video Components+. Numeric outputs are zero, the latent, recipe and all reference slots are None, and the displayed details clear. An isolated ComfyUI-Dev graph on port 8190 with If Any and If/Else Switch+ chose 160 px for a synthetic paired latent and 360 px for the video alone. No generation required. All 13 save-video tests and 21 JS files passed. The full Python suite passed 149 of 151 with the two existing LoRA merge default failures.

FBnodes now unloads the preview player and releases timers and frames at completion, interruption or error. Only the final canvas remains, with controls and clicks disabled. Isolated Firefox on port 8190 verified identical frame pixels with a playing WebM, hidden speaker and pause controls, ignored clicks and playback on the next run. All 30 preview tests and all 21 FBnodes JS test files passed. MiniMax H3 Image uses the still path with its H3 decoder. All 55 Python and 30 JavaScript preview tests and the full JS suite passed. Isolated Firefox checks on port 8190 verified an unchanged video frame after completion and hidden controls during and after a synthetic MiniMax Image run. Real model generation remains untested.

FBnodes latent preview reports the active MiniMax or LTX audio stream to the sampling client. An empty model-specific audio VAE selection shows a toolbar badge and menu warning when Audio is enabled. An isolated Firefox check with a synthetic MiniMax AV preview on port 8190 verified the warning, eye icon on Audio off and live VAE selection. All 30 preview JS and 54 preview Python tests passed. The full FBnodes suite retained two unrelated LoRA merge failures. No full model generation was run for this change.

Latent browser hover playback now uses the same full-frame fit as the still. Explicit portrait tiles keep their cover crop. Synced the canonical FBnodes browser and kit to both sibling packs. Isolated Firefox on port 8190 confirmed contain for both the poster and playing 360 × 640 WebM inside a 295 × 220 tile. All 41 browser tests passed, including grid, icon and portrait playback. Across the three packs the remaining test failures are the pre-existing Prompt Generator library test and two FBnodes LoRA merge tests.

Prompt Manager places RefMods immediately after LoRA stacks on both sides and migrates serialized workflow links. Hovering a RefMod requests a still from the H3 thumbnail route. Live testing returned a 360×179 thumbnail and 404 for an unknown name. All 16 Prompt Manager selection tests passed, including hover cleanup and migration. Visual checks in both renderers remain open.

H3 records source stems and member indexes on loaded and saved RefMods. The loader exposes registered file names and individual file members to Prompt Manager V2. Prompt Manager stores names, kinds, member indexes, active flags and strengths, and restores the active bundle. FBnodes Save Video+ automatically embeds manager data in the latent header with Data on. Only a missing latent triggers JSON output. The old recipe widget remains hidden for workflow compatibility. Load Latent+ (LoadLatentFile) browses latent files and outputs a single LATENT. The original SaveVideoPlus ID now takes manager_data in place of string metadata. Replace old string links.

FBnodes Save Video+ packs all latent tensors contiguously and separates shared storage. Load Latent+ and Get Video Components+ restore nested noise masks. On port 8190 a synthetic MiniMax video/audio pair with expanded and strided masks passed save and reload with automatic embedding for both old selector values. JSON fallback without a latent and Data off passed too. The maintainer confirmed a 0.3 MP T2VA uprez round trip with prompt, LoRAs and RefMods.

Save Video+ starts with Data off. Enabling it reveals latent, manager_data and progressive reference inputs. Disabling preserves the linked prefix. It saves one tensor per reference and video settings in the latent header. Both Load Latent+ and Get Video Components+ carry references, timing and recipe over one LATENT connection. Get Latent Components+ unpacks that connection inside a subgraph. It reads current MiniMax H3 tensor dimensions and native timing or saved clip settings. The experimental LoadLatentPlus layout and direct reference outputs on the sources were removed without migration at the maintainer’s request.

Get Latent Components+ always exposes image_1 and adds a spare after the last connected image. Absent images return None and file changes leave links intact. Firefox in Classic and Nodes 2.0 on port 8190 preserved 13 prewired links through reload and switches between zero, one (image_2 only) and 25 embedded images. MiniMax H3 Reference to Video with a test text encoder skipped absent inputs. The FBnodes JS suite and all 12 Save Video tests passed. The full Python suite still has two unrelated LoRA merge defaults failures out of 148.

In isolated ComfyUI-Dev on port 8190, both sources restored a synthetic video/audio latent, masks, recipe, LoRAs, RefMods and 25 references. Firefox Classic and Nodes 2.0 verified sparse output links through reload and saved image_25 from inside a subgraph with one LATENT input. All 179 JS tests passed. Of 147 Python tests, only two unrelated LoRA merge defaults tests failed. Full Ref2VA generation remains untested.

Get Video Components+ appends manager_data at output 10. Prompt Manager V2 records its resolved JSON-safe recipe on the workflow node. Save Video+ embeds connected manager data in video metadata when metadata is enabled. Data off now suppresses the extra files only. Get Video Components+ checks the latent and JSON first, then video metadata. Recipe Extractor recognizes a unique workflow snapshot before trying to infer settings from legacy graphs.

CPU runs on port 8190 verified video-only recovery with Data off and workflow-only recovery with both RefMods and LoRA settings. Old Prompt Manager and generic CLIP Text Encode fixtures restored prompt text. A clip with no metadata returned None. All seven Save Video Python tests passed, including corrupt sidecar recovery.

Live ComfyUI-Dev CPU testing on port 8190 saved three synthetic clips. Both recipe formats restored the prompt, one LoRA with model/clip strengths 0.75/0.5, and two bundle members at 1.5. The no-latent fallback wrote JSON. The browser listed two latents with their matching videos.

H3 passed 23 Python tests and four JS suites. Prompt Manager passed 59 Python tests with two skips and four of five JS suites. The generator warning wording assertion differs from its current copy. FBnodes passed 141 of 143 Python tests and all 21 JS suites. Two unrelated LoRA merge tests expect fp16 while the implementation defaults to float32. Check Classic and Nodes 2.0 visually, saved workflows with the maintainer, and a full MiniMax generation.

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
