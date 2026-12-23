# Node guide

The nodes share an appearance with [FBnodes](https://github.com/FranckyB/ComfyUI-FBnodes) and Prompt Manager on the classic canvas and in Nodes 2.0. A colour you picked yourself on a node is left alone.

## Visual H3 RefMod Picker

It browses the same way as Load Image+ and Visual LoRA Picker+.

- You see the RefMods in the folder you last opened, then the video and audio weights. A weight only shows when that RefMod has video or audio
- Select the **(none)** thumbnail in the browser to clear the RefMod
- Use the **Back** thumbnail to go to the parent folder
- The preview picture sits on the node. Use ‹ › beside RefMod, or the left and right arrow keys while the pointer is over the node, to step through the folder
- The image output provides that preview, or a small black picture when the RefMod has none. The node also outputs the RefMod stack and prompt hint

## Load H3 RefMod Simple

Choose a RefMod from the folder-grouped list and set its video and audio weights. Matching split visual (or video) and audio files appear once and load together; standalone files and bundles remain available. Previously saved audio-only selections still load only audio. Each weight is shown only when the selection has that part.

The list hides `_visual` and `_video` in display names unless needed to distinguish entries; saved selections keep their original filenames.

Existing workflows that load both members in separate nodes should remove the audio-only node or set the paired node's audio weight to zero to avoid loading audio twice.

## Create H3 RefMod From Folder

The extraction preset decides which settings you see, and choosing a preset fills them in. The help mark on the node covers folders, subfolders, and pictures. Video files in the folder are ignored.

Use the folder button to browse, with Input and Output shortcuts. It opens the current path, or Output if the field is empty. Open a folder and choose **Select folder**; paths can still be entered manually.

When Description is empty, the node uses `description.txt` from the source folder, or generates a description from the folder name if the file is absent or empty. When saving a RefMod with a typed description, it also writes that text to `description.txt` in the source folder, replacing any existing file. With Subfolders on, the field is ignored and each subfolder uses its own file or generated description. The file is read during execution; it does not fill the text field.

## Apply, the axis, and RefMods to Video

- **Apply H3 RefMod Simple** shows Video, Audio, and Strength
- **Apply H3 RefMod Axis** shows Video, Audio, and Show info
- **MiniMax H3 RefMods to Video** shows the size, the length, how big the reference pictures should be, which frames of a stack to show, and the prompt on the node

## Collect H3 References

**Collect H3 References** lets you add ordinary media to RefMods to Video. Its inputs grow as you connect them.
