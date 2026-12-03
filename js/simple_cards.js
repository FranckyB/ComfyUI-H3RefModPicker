/**
 * Card faces for the H3RefModPicker nodes whose face is only their own
 * settings. Each lists its rows; the stock widgets stay hidden and hold the
 * values. (Collect H3 References keeps its stock face: its inputs grow.)
 */

import { app } from "../../scripts/app.js";
import { mountCard } from "./fbui/card.js";
import { chainCallback } from "./fbui/dom.js";
import { findWidget, hideInputsInDef, hideWidget } from "./fbui/widgets.js";
import { textPanel } from "./common/text_panel.js";

const CARDS = {
    H3RefModApplySimple: {
        minWidth: 240,
        rows: [
            { widget: "use_video", label: "Video" },
            { widget: "use_audio", label: "Audio" },
            { widget: "strength", label: "Strength" },
        ],
    },
    H3RefModApplyAxis: {
        minWidth: 240,
        rows: [
            { widget: "video_value", label: "Video" },
            { widget: "audio_value", label: "Audio" },
            { widget: "show_info", label: "Show info" },
        ],
    },
    H3RefModsToVideo: {
        minWidth: 320,
        rows: [
            { pair: ["width", "height"], label: "Size", sep: "×" },
            { widget: "length", label: "Length", suffix: "f" },
            { widget: "ref_image_size", label: "References", kind: "segment", labels: { match: "Match", max: "Max" }, title: "Reference picture size: match the video, or the largest the model takes" },
            { widget: "stack_pictures", label: "Stack", kind: "segment", title: "Which pictures of a reference video are stacked" },
            { section: "Prompt" },
            { panel: textPanel("prompt", "Prompt"), grow: true, height: 90 },
        ],
        panelWidgets: ["prompt"],
    },
};

app.registerExtension({
    name: "H3RefModPicker.SimpleCards",
    beforeRegisterNodeDef(nodeType, nodeData) {
        const card = CARDS[nodeData.name];
        if (!card) return;
        const panelWidgets = card.panelWidgets ?? [];
        hideInputsInDef(nodeData, card.rows.flatMap((row) => row.pair ?? (row.widget ? [row.widget] : [])).concat(panelWidgets));
        chainCallback(nodeType.prototype, "onNodeCreated", function () {
            for (const name of panelWidgets) hideWidget(findWidget(this, name));
            mountCard(this, { minWidth: card.minWidth, rows: card.rows });
        });
    },
});
