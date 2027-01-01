# ComfyUI-H3RefModPicker

Companion add-on for [ComfyUI-MiniMaxH3Mod](https://github.com/Luisacaotica/ComfyUI-MiniMaxH3Mod)

This add-on can work alongside **MiniMaxH3Mod**. It provides a small, focused subset of RefMod features: a Visual Picker, a simple loader, an apply axis, a batch Create From Folder node, and grounded RefMods-to-Video generation with an optional reference collector. It keeps compatibility with both the original RefMod format and the newer bundle format.

If you want the fuller MiniMax H3 RefMod toolset and more creation/apply options, the recommended install is [ComfyUI-MiniMaxH3Mod](https://github.com/Luisacaotica/ComfyUI-MiniMaxH3Mod).


## Appearance

**Better Minimax Image Support in 0.3.1:** The new **[Identity+ preset](#identity-presets)** in **Create H3 RefMod From Folder** can preserve more detail in a single RefMod compatible with both **MiniMax H3 Image** and **MiniMax H3 Video**. Use **Apply H3 RefMod Simple** the same way in either workflow. H3 Image automatically skips RefMod audio conditioning.


**UI update in 0.3.0:** H3 RefMod Picker has a refreshed look across its nodes.

The nodes share an appearance with FBnodes and Prompt Manager on the classic canvas and in Nodes 2.0. The Visual Picker browses RefMods, shows their preview pictures on the node, and can output those pictures.

In settings, **FBnodes > Appearance > Node appearance** offers Midnight Harbor (the original blue), Porcelain, Quiet Graphite, Ember Workshop, Twilight Garden, and ComfyUI's theme colors. The choice is shared with FBnodes and Prompt Manager. Manually colored node outlines are preserved.

For a quick guide to the nodes, see [docs/README.md](docs/README.md).

## Identity presets

**Identity+** doubles the visual token budget and selects **Per Image** packing. Each picture keeps its own framing, even when aspect ratios differ. **Stacked**, the default, uses a shared canvas and may crop pictures.

| Preset | Packing on selection | Max Short Edge | Max Tokens |
| --- | --- | ---: | ---: |
| Identity | Keeps current choice | 1024 px | 8,192 |
| Identity+ | Per Image | 2048 px | 16,384 |

With **Per Image**, both presets use spare tokens to retain detail up to **Max Short Edge**. Adjust the limits under **Advanced**.
**Identity+** is ideal for creating Refmods that work with both **MiniMax H3 Image** and **MiniMax H3 Video**

## Preview image naming

Place a preview beside the RefMod using the same base name. Preview can be either an image or video.

- For the newer bundle format, the image and the RefMod just need to share the exact same name. Example: `character_refMod.safetensors` with `character_refMod.png`.
- For split RefMods, use the shared base name for the preview: `character_refMod_v2_visual.safetensors` and `character_refMod_v2_audio.safetensors` use `character_refMod_v2.png`. `_video` also works in place of `_visual`; the older `character_refMod_visual_v2.safetensors` naming is supported too.
- When a matching `_visual` and `_audio` pair exists, plus that shared preview image, the picker sees them as one logical item.
- Separate-file creation puts `_visual` and `_audio` after the complete name; duplicate names get a version such as `_v2`.


<p align="center">
  <img src="docs/examples/browser_example.png" alt="Extract H3 RefMod in use" />
  <br />
  <em>Example using refMods from <a href="https://huggingface.co/spaces/malcolmrey/browser">Malcolm Reynolds</a>.</em>
</p>

<p align="center">
  <img src="docs/examples/workflow_example.png" alt="Workflow example" />
  <br />
  <em>Use Left and Right arrows when over Picker to switch quickly.</em>
</p>

<p align="center">
  <img src="docs/examples/create_from_folder_example.png" alt="Create from folder example" />
  <br />
  <em>Create refMods from Folder example.</em>
</p>

## Nodes

- `Visual RefMod Picker` lets you browse using a **RefMods** browser. Use ‹ › beside RefMod, or ← / → with the pointer over the node, to cycle through the folder. Video and audio weights share a row when both are available. It supports legacy split RefMods and the newer single-file bundle format.
- For legacy split RefMods, found pairs are grouped as one item in the picker. They are shown as one entry and loaded together, with separate video/audio weight controls. This uses a weight behavior: `0..1` is regular strength, values above 1 expand into repeated copies. For example, a weight of 2.7 would be the same as strength: 1.0, copies: 2.7.
- `Create H3 RefMod From Folder` scans a folder of reference images and optional audio, and saves in the bundle format by default. Around six to ten images can be sufficient. It can also batch-create RefMods for all subfolders found. The optional `include_images` switch adds reconstructed encoder pictures to visual RefMods while keeping the existing latent format compatible; it is off by default.
- `Load RefMod Simple` is a singular loader. It supports standalone visual/audio RefMods and the new bundle format, while still using the same weight behavior as the Picker.
- `MiniMax H3 RefMods to Video` grounds prompt labels with RefMod pictures and applies their visual/audio latents, returning positive conditioning, an empty AV latent, and a reference map. Optional ordinary media can be added through `Collect H3 References`. It accepts mods directly, without a separate apply node.
- `Apply H3 RefMod Simple` is a streamlined version of the Apply H3 RefMod, without the extra controls.

## RefMods to Video Node

The grounded RefMods-to-Video node builds on work by [Adudeguyman's ComfyUI-Fantastic-MiniMaxH3-PromptBuilder](https://github.com/Adudeguyman/ComfyUI-Fantastic-MiniMaxH3-PromptBuilder).

Unlike plain prompt encoding followed by RefMod Apply, this node gives the text encoder visual content behind labels such as `<Picture 1>` and `<Video 1>`, while supplying the corresponding latents to diffusion. This lets you refer to specific references in your prompt, but does not guarantee exclusive character or voice assignment.

Connect an H3 CLIP and the `mods` output from the Picker, Prompt Manager's `Prompt Composer`, a RefMod loader, or MiniMaxH3Mod's standard stack to `MiniMax H3 RefMods to Video`. Prompt Composer preserves embedded encoder images and returns weights above 1 as repeated stack rows, matching the Picker. For RefMod-only generation, leave `references` disconnected. To add ordinary media, connect `Collect H3 References`; connect video frame batches to `ref_video_N` and their soundtracks to the same-numbered `ref_video_audio_N`. The reference inputs grow as connections are added. Use `Unpack H3 References` to recover the individual images, video frames, soundtracks and audio.

`video_vae` reconstructs visual RefMods without stored encoder pictures, and encodes raw images/videos. Encoder pictures stored by this creator or Fantastic can be read without decoding. `audio_vae` is needed to encode raw audio, not audio RefMods. As in the native reference node, raw media without its VAE only enters the encoder presentation. Latent-only visual RefMods require `video_vae`. Video playback is assumed to be 24 fps.

The `reference_map` string output contains only prompt labels and reference names, such as `<Video 1> = Alice_visual`. Connect it to a text display to see the mapping. Raw references are presented first (pictures, videos with soundtracks, standalone audio), followed by active RefMods in stack order. Counters are separate per media type. For example, if the map lists Alice as `<Video 1>` and Bob as `<Video 2>`:

```text
<Subject 1> is based on <Video 1>.
<Subject 2> is based on <Video 2>.
```

`stack_pictures` controls which reconstructed pictures from an image-stack RefMod the encoder sees. It never removes latent frames from the diffusion reference. Grounding helps the model associate labels with visual content; it does not enforce exclusive character assignments. Legacy combined visual/audio RefMods are supported. Do not Apply the same RefMods again after this node, as their latent references are already included.

### Include Encoder Images

`Create H3 RefMod From Folder` has an `include_images` switch, off by default. When enabled, it stores JPEG pictures reconstructed from the final visual latent, like Fantastic's creator, retaining every stored latent frame for image stacks. These are reconstructions, not copies of the original source images. Latents and audio are unchanged.

With the switch off, creation retains the existing latent-only behavior. Older RefMods without pictures remain supported by RefMods-to-Video through VAE reconstruction; adding pictures does not require converting existing files or change how their latents are applied.

The pictures are retained in both bundle and separate-file layouts and can be used by this add-on's RefMods-to-Video node without decoding again. Both layouts use Fantastic's `enc_N` tensor keys and `enc_times` / `enc_fps` metadata. In bundles, the picture metadata stays on the visual member; the optional audio member has no pictures. The version-5 bundle container is unchanged, so other loaders can read its standard latents, but reuse of its pictures depends on their bundle support. Enabling the switch adds a VAE decode during creation and increases file size. It also applies in subfolder mode and to unsaved mods passed directly to another node.

## Notes

- Supported RefMod files include older split `_visual` / `_audio` saves, single-file MiniMax bundles, and RefMods with stored encoder images, including the image-inclusive bundles added by this add-on. Existing latent-only files remain supported.
- For more options and the complete MiniMax H3 RefMod feature set, use [ComfyUI-MiniMaxH3Mod](https://github.com/Luisacaotica/ComfyUI-MiniMaxH3Mod).

## Installation

### Manual
```bash
cd ComfyUI/custom_nodes
git clone https://github.com/FranckyB/ComfyUI-H3RefModPicker
```