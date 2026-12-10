# What changed in 0.3.0

The nodes now match [FBnodes](https://github.com/FranckyB/ComfyUI-FBnodes) and Prompt Manager. Same colours, same switches, same buttons, same way of browsing files, on the classic canvas and in Nodes 2.0. A colour you picked yourself on a node is left alone.

Your old workflows still open. If something feels off, it will get fixed.

## Visual H3 RefMod Picker

It browses the same way as Load Image+ and Visual LoRA Picker+.

- You see the RefMods in the folder you last opened, then the video and audio weights. A weight only shows when that RefMod has video or audio
- The preview picture sits on the node. The left and right arrow keys step through the folder while the pointer is over it
- There is a new image output: that preview, or a small black picture when the RefMod has none. The RefMod stack and the prompt hint are the same as before

## Load H3 RefMod Simple

The RefMod, then a video weight and an audio weight, each one shown only when the file has that part. The old single weight is still remembered with the workflow. You just don't see it.

## Create H3 RefMod From Folder

The extraction preset decides which settings you see, and choosing a preset fills them in. The help mark on the node covers folders, subfolders, and pictures. Video files in the folder are still skipped.

Use the folder button to browse, with Input and Output shortcuts. It opens the current path, or Output if the field is empty. Open a folder and choose **Select folder**; paths can still be entered manually.

## Apply, the axis, and RefMods to Video

- **Apply H3 RefMod Simple** shows Video, Audio, and Strength
- **Apply H3 RefMod Axis** shows Video, Audio, and Show info
- **MiniMax H3 RefMods to Video** shows the size, the length, how big the reference pictures should be, which frames of a stack to show, and the prompt on the node

## Unchanged

**Collect H3 References** looks the same as before. Its inputs grow as you connect them.
