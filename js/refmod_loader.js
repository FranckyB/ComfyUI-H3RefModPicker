/**
 * Load H3 RefMod Simple: one fbui card, the RefMod list and its video and
 * audio weights, each shown when the RefMod has that modality (asked of the
 * server). The legacy `weight` widget stays hidden.
 */

import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";
import { mountCard } from "./fbui/card.js";
import { toast } from "./fbui/comfy.js";
import { chainCallback } from "./fbui/dom.js";
import { findWidget, hideInputsInDef, hideWidget } from "./fbui/widgets.js";

const NODE_NAME = "H3RefModLoader";
const BOTH = { has_visual: true, has_audio: true };

const parts = (value) => String(value).replace(/^(\[[^\]]+\])\s+/, "$1/").split(/[\\/]/);
const folderOf = (value, values) => {
    const dirs = parts(value).slice(0, -1);
    const others = values.map((item) => parts(item).slice(0, -1));
    let shared = 0;
    while (shared < dirs.length && others.every((other) => other[shared] === dirs[shared])) shared++;
    return dirs.slice(shared).join(" / ");
};

function comparePaths(left, right) {
    const a = parts(left), b = parts(right);
    const fileA = a.pop(), fileB = b.pop();
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
        const order = a[i].localeCompare(b[i]);
        if (order) return order;
    }
    return a.length - b.length || fileA.localeCompare(fileB);
}

function setupOptions(node) {
    const widget = findWidget(node, "mod");
    const options = widget.options;
    const readValues = (value) => {
        const result = typeof value === "function" ? value(widget) : value;
        return Array.isArray(result) ? [...result] : [];
    };
    let all = readValues(options.values);
    let shown = all;
    let hidden = new Set();
    let internal = false;
    let values = shown;
    let request = 0;
    const label = (value) => {
        const name = parts(value).pop();
        return name.replace(/_(?:visual|video)(?=_(?:v)?\d+$|$)/i, "");
    };
    options.getOptionLabel = (value) => {
        const name = label(value);
        const twins = shown.filter((other) => other !== value && label(other) === name);
        const twin = twins.length > 0;
        const folder = twin ? folderOf(value, shown) : "";
        if (twins.some((other) => folderOf(other, shown) === folder)) return parts(value).pop();
        return folder ? `${name} (${folder})` : name;
    };
    const apply = () => {
        shown = all.filter((value) => !hidden.has(value)).sort(comparePaths);
        internal = true;
        options.values = shown;
        internal = false;
        node._fb.card?.refresh();
        node.setDirtyCanvas?.(true, true);
    };
    async function refreshOptions() {
        const current = ++request;
        try {
            const response = await api.fetchApi("/h3refmods/refmod-loader/options");
            const data = await response.json();
            if (!response.ok || !data.ok) throw new Error(data.error || `Request failed (${response.status})`);
            if (current !== request) return;
            hidden = new Set(data.hidden);
            apply();
        } catch (error) {
            if (current === request) toast(`Could not list RefMod pairs: ${error.message}`, { severity: "error" });
        }
    }
    Object.defineProperty(options, "values", {
        get: () => values,
        set(next) {
            values = next;
            if (internal) return;
            all = readValues(next);
            apply();
            refreshOptions();
        },
        enumerable: true,
        configurable: true,
    });
    apply();
    refreshOptions();
    return {
        labels: (value) => options.getOptionLabel(value),
        groups: (value) => folderOf(value, shown) || null,
    };
}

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
            const list = setupOptions(node);
            node._fb.card = mountCard(node, {
                minWidth: 240,
                rows: [
                    { widget: "mod", label: "RefMod", kind: "select", ...list },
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
