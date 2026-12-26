"""Keep RefMod audio out of the visual-only H3 Image sampling layout."""

from functools import wraps


def install_image_audio_filter():
    # Apply receives conditioning without a model. Filter only at the point
    # where ComfyUI knows the target, before it collects latents and positions.
    from comfy import model_base

    image_model = getattr(model_base, "MiniMaxH3Image", None)
    if image_model is None or getattr(image_model.extra_conds, "_h3_refmod_audio_filter", False):
        return

    original = image_model.extra_conds

    @wraps(original)
    def image_conds(self, **kwargs):
        refs = kwargs.get("minimax_refs")
        if refs and any(r.get("refmod") and r.get("ref_audio_t") for r in refs):
            visual = []
            for ref in refs:
                if ref.get("refmod") and ref.get("ref_audio_t"):
                    if ref["kind"] == "audio":
                        continue
                    # Older bundles can attach audio directly to a visual block.
                    kind = "video" if ref["kind"] == "video_audio" else ref["kind"]
                    ref = dict(ref, kind=kind, ref_audio_t=0, audio_latent=None)
                visual.append(ref)
            kwargs["minimax_refs"] = visual
        return original(self, **kwargs)

    image_conds._h3_refmod_audio_filter = True
    image_model.extra_conds = image_conds
