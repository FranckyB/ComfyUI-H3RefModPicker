/**
 * Create H3 RefMod From Folder: one fbui card. The extraction preset picks
 * which settings show (Advanced shows more of them); picking a preset fills
 * in its values. The backend applies a preset's values itself, so a hidden
 * preset-managed setting never matters.
 */

import { app } from "../../scripts/app.js";
import { createFileBrowserModal } from "./file_browser.js";
import { mountCard } from "./fbui/card.js";
import { helpBadge, ICONS } from "./fbui/controls.js";
import { chainCallback } from "./fbui/dom.js";
import { findWidget, hideInputsInDef } from "./fbui/widgets.js";
import { textPanel } from "./common/text_panel.js";

const NODE_NAME = "H3RefModCreateFromFolder";
const MIN_WIDTH = 320;

const GUIDE = [
    "Images in each dataset folder should all have the same aspect ratio.",
    "Keep the image count low: six to ten well-chosen images can suffice. Add audio if wanted; videos are ignored.",
    ["Folder", "browse for a folder, or enter an absolute path or a folder inside ComfyUI's input/."],
    ["Subfolders", "one RefMod per immediate subfolder, each named after it."],
    "Connect the H3 video VAE; the audio VAE is optional.",
    ["Pictures", "stores grounding pictures in the RefMod (bigger file)."],
    "Saves to models/refmods/ when Save is on, or use it straight away from the mods output.",
];

const COMMON_PRESET_FIELDS = [
    "concept_type",
    "audio_concept_type",
    "mode",
    "ref_resolution",
    "pool_h",
    "pool_w",
    "max_tokens",
    "identity",
    "merge",
    "multiplier",
    "audio_max_seconds",
    "audio_max_tokens",
    "audio_budget_policy",
    "max_total_tokens",
    "budget_policy",
];

const PRESETS = {
    manual: {
        values: {
            concept_type: "identity",
            audio_concept_type: "voice",
            mode: "Full Reference",
            ref_resolution: 1024,
            pool_h: 16,
            pool_w: 16,
            max_tokens: 8192,
            identity: 500,
            merge: false,
            multiplier: 1,
            audio_max_seconds: 30.0,
            audio_max_tokens: 5120,
            audio_budget_policy: "error",
            max_total_tokens: 0,
            budget_policy: "truncate",
        },
        fields: [],
        compactFields: [],
    },
    identity_encode: {
        values: {
            concept_type: "identity",
            audio_concept_type: "voice",
            mode: "Full Reference",
            ref_resolution: 1024,
            pool_h: 16,
            pool_w: 16,
            max_tokens: 8192,
            identity: 0,
            merge: false,
            multiplier: 1,
            audio_max_seconds: 30.0,
            audio_max_tokens: 5120,
            audio_budget_policy: "error",
            max_total_tokens: 0,
            budget_policy: "truncate",
        },
        fields: [
            "concept_type",
            "audio_concept_type",
            "mode",
            "ref_resolution",
            "identity",
            "merge",
        ],
        compactFields: COMMON_PRESET_FIELDS,
    },
    style_experimental: {
        values: {
            concept_type: "style",
            audio_concept_type: "voice",
            mode: "Compressed Reference",
            ref_resolution: 1024,
            pool_h: 8,
            pool_w: 8,
            max_tokens: 8192,
            identity: 150,
            merge: false,
            multiplier: 1,
            audio_max_seconds: 30.0,
            audio_max_tokens: 5120,
            audio_budget_policy: "error",
            max_total_tokens: 0,
            budget_policy: "truncate",
        },
        fields: [
            "concept_type",
            "audio_concept_type",
            "mode",
            "pool_h",
            "pool_w",
            "identity",
            "merge",
        ],
        compactFields: COMMON_PRESET_FIELDS,
    },
    motion_sequence: {
        values: {
            concept_type: "pose_motion",
            audio_concept_type: "voice",
            mode: "Compressed Reference",
            ref_resolution: 1024,
            pool_h: 16,
            pool_w: 16,
            max_tokens: 8192,
            identity: 500,
            merge: false,
            multiplier: 1,
            audio_max_seconds: 30.0,
            audio_max_tokens: 5120,
            audio_budget_policy: "error",
            max_total_tokens: 0,
            budget_policy: "truncate",
        },
        fields: [
            "concept_type",
            "audio_concept_type",
            "mode",
            "pool_h",
            "pool_w",
            "merge",
        ],
        compactFields: COMMON_PRESET_FIELDS,
    },
};


const PRESET_LABELS = { manual: "Manual", identity_encode: "Identity", style_experimental: "Style", motion_sequence: "Motion" };

// A preset-managed setting shows in Manual, or when the preset does not set
// it: in simple view the preset hides all of COMMON_PRESET_FIELDS, in
// advanced view only its own fields.
function settingShown(values, name) {
    const preset = PRESETS[values.extraction_preset];
    if (!preset || values.extraction_preset === "manual") return true;
    return !(values.advanced ? preset.fields : preset.compactFields).includes(name);
}
const managed = (name) => (values) => settingShown(values, name);

function applyPreset(node) {
    const preset = PRESETS[findWidget(node, "extraction_preset")?.value] ?? PRESETS.manual;
    for (const [name, value] of Object.entries(preset.values)) {
        const widget = findWidget(node, name);
        if (widget) widget.value = value;
    }
    node._fb.card.refresh();
}

const single = (values) => !values.use_subfolders;
const saving = (values) => values.save !== false;

const ROWS = [
    { section: "Source" },
    { widget: "folder", label: "Folder", kind: "text", placeholder: "absolute path, or a folder in input/",
        button: { icon: ICONS.folder, title: "Browse for a folder", onClick: (node, card) => {
            createFileBrowserModal("", (path) => {
                card.setWidget("folder", path);
                card.refresh();
            }, "output", {
                initialPath: String(findWidget(node, "folder")?.value ?? "").trim().replace(/^"|"$/g, ""),
                navKind: "folder",
                selectFolder: true,
                custom: null,
            });
        } },
    },
    { widget: "use_subfolders", label: "Subfolders" },
    { widget: "use_folder_as_name", label: "Folder name", when: single },
    { widget: "name", label: "Name", kind: "text", when: (values) => single(values) && !values.use_folder_as_name },
    { section: "Extraction" },
    { widget: "extraction_preset", label: "Preset", kind: "segment", labels: PRESET_LABELS },
    { widget: "advanced", label: "Advanced", when: (values) => values.extraction_preset !== "manual" },
    { widget: "concept_type", label: "Concept", kind: "select", when: managed("concept_type") },
    { widget: "audio_concept_type", label: "Audio concept", kind: "select", when: managed("audio_concept_type") },
    { widget: "mode", label: "Mode", kind: "segment", labels: { "Full Reference": "Full", "Compressed Reference": "Compressed" }, when: managed("mode") },
    { widget: "ref_resolution", label: "Resolution", suffix: "px", when: managed("ref_resolution") },
    { pair: ["pool_h", "pool_w"], label: "Pool", prefixes: ["H", "W"], when: managed("pool_h") },
    { widget: "max_tokens", label: "Max tokens", when: managed("max_tokens") },
    { widget: "identity", label: "Refinement", when: managed("identity") },
    { widget: "merge", label: "Merge", offText: "stack", onText: "merge", when: managed("merge") },
    { widget: "multiplier", label: "Multiplier", when: managed("multiplier") },
    { widget: "background_retention", label: "Background" },
    { widget: "audio_max_seconds", label: "Audio length", suffix: "s", when: managed("audio_max_seconds") },
    { widget: "audio_max_tokens", label: "Audio tokens", when: managed("audio_max_tokens") },
    { widget: "audio_budget_policy", label: "Audio over", kind: "segment", when: managed("audio_budget_policy") },
    { widget: "max_total_tokens", label: "Total tokens", when: managed("max_total_tokens") },
    { widget: "budget_policy", label: "Over budget", kind: "segment", when: managed("budget_policy") },
    { section: "Save" },
    { widget: "save", label: "Save" },
    { widget: "subfolder", label: "Subfolder", kind: "text", placeholder: "inside models/refmods", when: saving },
    { widget: "save_layout", label: "Layout", kind: "segment", labels: { bundle: "Bundle", separate_files: "Separate" }, when: saving },
    { widget: "include_images", label: "Pictures", when: saving },
    { section: "Description" },
    { panel: textPanel("description", "Empty: use description.txt or the folder name"), height: 64, widgets: ["description"] },
];
const CARD_WIDGETS = ROWS.flatMap((row) => row.pair ?? (row.widget ? [row.widget] : [])).concat("description");

app.registerExtension({
    name: "H3RefModPicker.RefModCreate",
    beforeRegisterNodeDef(nodeType, nodeData) {
        if (nodeData.name !== NODE_NAME) return;
        hideInputsInDef(nodeData, CARD_WIDGETS);
        chainCallback(nodeType.prototype, "onNodeCreated", function () {
            this._fb = {};
            this._fb.card = mountCard(this, { minWidth: MIN_WIDTH, rows: ROWS });
            helpBadge(this, GUIDE);
            // A preset picked by hand fills in its values; a loaded workflow keeps its own.
            chainCallback(findWidget(this, "extraction_preset"), "callback", () => applyPreset(this));
        });
    },
});
