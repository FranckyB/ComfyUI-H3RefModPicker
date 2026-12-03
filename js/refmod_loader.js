/**
 * Load H3 RefMod Simple: one fbui card, the RefMod list and its video and
 * audio weights, each shown when the RefMod has that modality (asked of the
 * server). The legacy `weight` widget stays hidden.
 */

import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";
import { mountCard } from "./fbui/card.js";
import { chainCallback } from "./fbui/dom.js";
import { findWidget, hideInputsInDef, hideWidget } from "./fbui/widgets.js";

const NODE_NAME = "H3RefModLoader";
const BOTH = { has_visual: true, has_audio: true };

// { has_visual, has_audio } of the picked RefMod; both when it cannot be told.
async function capabilities(mod) {
    if (!mod) return BOTH;
    try {
        const response = await api.fetchApi(`/h3refmods/refmod-loader/capabilities?${new URLSearchParams({ mod })}`);
        const data = response.ok ? await response.json() : null;
        return data?.ok ? data : BOTH;
    } catch {
        return BOTH;
    }
}

async function refreshCapabilities(node) {
    const mod = String(findWidget(node, "mod")?.value || "").trim();
    const caps = await capabilities(mod);
    if (String(findWidget(node, "mod")?.value || "").trim() !== mod) return;
    node._fb.caps = caps;
    node._fb.card.refresh();
}

app.registerExtension({
    name: "H3RefModPicker.RefModLoader",
    beforeRegisterNodeDef(nodeType, nodeData) {
        if (nodeData.name !== NODE_NAME) return;
        hideInputsInDef(nodeData, ["mod", "weight", "video_weight", "audio_weight"]);
        chainCallback(nodeType.prototype, "onNodeCreated", function () {
            const node = this;
            node._fb = { caps: BOTH };
            hideWidget(findWidget(node, "weight"));
            node._fb.card = mountCard(node, {
                minWidth: 240,
                rows: [
                    { widget: "mod", label: "RefMod", kind: "select" },
                    { widget: "video_weight", label: "Video", when: (_values, n) => n._fb.caps.has_visual !== false },
                    { widget: "audio_weight", label: "Audio", when: (_values, n) => n._fb.caps.has_audio !== false },
                ],
            });
            chainCallback(findWidget(node, "mod"), "callback", () => refreshCapabilities(node));
            chainCallback(node, "onConfigure", () => refreshCapabilities(node));
            refreshCapabilities(node);
        });
    },
});
