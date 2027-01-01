"""H3 reference sockets shared by FBnodes and H3RefModPicker."""

from comfy_api.latest import io


REFERENCE_TYPE = "H3_REFMOD_REFERENCES"
CATEGORY = "H3RefModPicker"
GROUPS = (
    ("ref_image", io.Image, 9, None),
    ("ref_video", io.Image, 3, "Video frame batch at 24 fps."),
    ("ref_video_audio", io.Audio, 3, "Soundtrack for the same-numbered video input."),
    ("ref_audio", io.Audio, 3, "Standalone audio."),
)


def reference_groups():
    return [
        io.Autogrow.Input(name + "s", optional=True, template=io.Autogrow.TemplatePrefix(
            input=socket.Input(name, tooltip=tooltip), prefix=name + "_", min=0, max=limit))
        for name, socket, limit, tooltip in GROUPS
    ]


def reference_entries(ref_images=None, ref_videos=None, ref_video_audios=None, ref_audios=None):
    videos = ref_videos or {}
    tracks = ref_video_audios or {}
    for name, track in tracks.items():
        if track is not None and videos.get(name.replace("video_audio", "video")) is None:
            raise ValueError(f"{name} needs its same-numbered ref_video input. Use ref_audio for standalone audio.")
    entries = []
    for kind, group in (("image", ref_images), ("video", videos), ("audio", ref_audios)):
        for name, value in sorted((group or {}).items(), key=lambda pair: int(pair[0].rsplit("_", 1)[1])):
            if value is None:
                continue
            entry = {"kind": kind, "data": value, "name": name}
            if kind == "video":
                entry["audio"] = tracks.get(name.replace("video", "video_audio"))
            entries.append(entry)
    return entries


class H3CollectReferences(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id="H3CollectReferences", display_name="Collect H3 References", category=CATEGORY,
            inputs=reference_groups(),
            outputs=[io.Custom(REFERENCE_TYPE).Output("references")],
        )

    @classmethod
    def execute(cls, ref_images=None, ref_videos=None, ref_video_audios=None, ref_audios=None):
        return io.NodeOutput(reference_entries(ref_images, ref_videos, ref_video_audios, ref_audios))


class H3UnpackReferences(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id="H3UnpackReferences", display_name="Unpack H3 References", category=CATEGORY,
            description="Split references into numbered images, video frames, soundtracks and audio. Empty slots return None.",
            inputs=[io.Custom(REFERENCE_TYPE).Input("references")],
            outputs=[socket.Output(f"{name}_{index}", tooltip=tooltip)
                     for name, socket, limit, tooltip in GROUPS for index in range(limit)],
        )

    @classmethod
    def execute(cls, references):
        slots = {}
        for entry in references or ():
            name = entry["name"]
            slots[name] = entry["data"]
            if entry["kind"] == "video":
                slots[name.replace("video", "video_audio")] = entry.get("audio")
        return io.NodeOutput(*(slots.get(f"{name}_{index}")
                               for name, _, limit, _ in GROUPS for index in range(limit)))


class H3RefModReferences(io.ComfyNode):
    """Existing workflows may have a link to the original first input."""

    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id="H3RefModReferences", display_name="Collect H3 References (legacy)",
            category=CATEGORY, is_deprecated=True,
            inputs=[io.Custom(REFERENCE_TYPE).Input("references", optional=True), *reference_groups()],
            outputs=[io.Custom(REFERENCE_TYPE).Output("references")],
        )

    @classmethod
    def execute(cls, references=None, ref_images=None, ref_videos=None, ref_video_audios=None, ref_audios=None):
        entries = reference_entries(ref_images, ref_videos, ref_video_audios, ref_audios)
        return io.NodeOutput(list(references or []) + entries)


NODE_CLASS_MAPPINGS = {
    "H3CollectReferences": H3CollectReferences,
    "H3UnpackReferences": H3UnpackReferences,
    "H3RefModReferences": H3RefModReferences,
}
NODE_DISPLAY_NAME_MAPPINGS = {
    "H3CollectReferences": "Collect H3 References",
    "H3UnpackReferences": "Unpack H3 References",
    "H3RefModReferences": "Collect H3 References (legacy)",
}
