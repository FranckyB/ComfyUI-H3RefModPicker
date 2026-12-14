# Node guide

The nodes share an appearance with [FBnodes](https://github.com/FranckyB/ComfyUI-FBnodes) and Prompt Manager on the classic canvas and in Nodes 2.0. A colour you picked yourself on a node is left alone.

## Visual H3 RefMod Picker

It browses the same way as Load Image+ and Visual LoRA Picker+.

- You see the RefMods in the folder you last opened, then the video and audio weights. A weight only shows when that RefMod has video or audio
- The preview picture sits on the node. Use ‹ › beside RefMod, or the left and right arrow keys while the pointer is over the node, to step through the folder
- The image output provides that preview, or a small black picture when the RefMod has none. The node also outputs the RefMod stack and prompt hint

## Load H3 RefMod Simple

Choose a RefMod and set its video and audio weights. Each weight is shown only when the file has that part.

## Create H3 RefMod From Folder

The extraction preset decides which settings you see, and choosing a preset fills them in. The help mark on the node covers folders, subfolders, and pictures. Video files in the folder are ignored.

Use the folder button to browse, with Input and Output shortcuts. It opens the current path, or Output if the field is empty. Open a folder and choose **Select folder**; paths can still be entered manually.

## Apply, the axis, and RefMods to Video

- **Apply H3 RefMod Simple** shows Video, Audio, and Strength
- **Apply H3 RefMod Axis** shows Video, Audio, and Show info
- **MiniMax H3 RefMods to Video** shows the size, the length, how big the reference pictures should be, which frames of a stack to show, and the prompt on the node

## Collect H3 References

**Collect H3 References** lets you add ordinary media to RefMods to Video. Its inputs grow as you connect them.
