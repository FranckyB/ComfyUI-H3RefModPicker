/**
 * Visual H3 RefMod Picker: pick a RefMod by its picture, as FBnodes' Visual
 * LoRA Picker+.
 *
 * The face is one fbui card: the RefMods of the folder last browsed, the
 * video and audio weights (each shown when the RefMod has that modality),
 * and the RefMod's preview picture. The stock widgets (mod_path: the RefMod,
 * relative to models/refmods when inside it; video_weight; audio_weight) stay
 * hidden and hold the saved values. ← / → step through the folder while the
 * pointer is over the node.
 */

import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";
import { installPortraitResize } from "./common/portrait_resize.js";
import { createFileBrowserModal, playOnHover, previewFrameUrl } from "./file_browser.js";
import { mountCard } from "./fbui/card.js";
import { button, ICONS } from "./fbui/controls.js";
import { chainCallback, el } from "./fbui/dom.js";
import { CAPTION_HEIGHT } from "./fbui/theme.js";
import { findWidget, hideInputsInDef, suppressCorePreview } from "./fbui/widgets.js";

const NODE_NAME = "H3RefModVisualPicker";
const NONE = "(none)";
const MIN_WIDTH = 240;
// Leaves approximately 196 × 294 for the portrait after sockets and controls.
const DEFAULT_HEIGHT = 500;
const STAGE_MIN_HEIGHT = 220;
const PORTRAIT_RATIO = "2 / 3";

const normalizeFsPath = (value) => String(value || "").trim().replace(/\\/g, "/").replace(/\/+/g, "/");
const isAbsoluteFsPath = (value) => /^(?:[a-zA-Z]:\/|\/)/.test(normalizeFsPath(value));
const pathsEqual = (a, b) => normalizeFsPath(a).toLowerCase() === normalizeFsPath(b).toLowerCase();
const basenameOf = (value) => normalizeFsPath(value).split("/").pop();
const dirnameOf = (value) => {
    const normalized = normalizeFsPath(value).replace(/\/+$/, "");
    const i = normalized.lastIndexOf("/");
    return i > 0 ? normalized.substring(0, i) : "";
};

// A path inside the refmods root is saved relative to it.
function relativeToRoot(path, root) {
    const normalizedPath = normalizeFsPath(path);
    const normalizedRoot = normalizeFsPath(root).replace(/\/+$/, "");
    if (!normalizedPath || !normalizedRoot || !isAbsoluteFsPath(normalizedPath)) return normalizedPath;
    if (pathsEqual(normalizedPath, normalizedRoot)) return "";
    if (normalizedPath.toLowerCase().startsWith(`${normalizedRoot.toLowerCase()}/`)) return normalizedPath.substring(normalizedRoot.length + 1);
    return normalizedPath;
}

function resolveFromRoot(path, root) {
    const normalizedPath = normalizeFsPath(path);
    const normalizedRoot = normalizeFsPath(root).replace(/\/+$/, "");
    if (!normalizedPath || !normalizedRoot || isAbsoluteFsPath(normalizedPath)) return normalizedPath;
    return `${normalizedRoot}/${normalizedPath}`;
}

const hasVisual = (entry) => (entry?.paired_split ? true : typeof entry?.has_visual === "boolean" ? entry.has_visual : entry?.kind !== "audio");
const hasAudio = (entry) => (entry?.paired_split ? true : typeof entry?.has_audio === "boolean" ? entry.has_audio : entry?.kind === "audio");
const entryName = (entry) => String(entry?.name || basenameOf(entry?.path) || "").replace(/\.safetensors$/i, "");

const current = (node) => {
    const value = normalizeFsPath(findWidget(node, "mod_path")?.value);
    return value && value.toLowerCase() !== NONE ? value : "";
};

const sameModPath = (a, b, root) => {
    if (!a || !b) return false;
    return pathsEqual(a, b) || pathsEqual(resolveFromRoot(a, root), resolveFromRoot(b, root));
};

const folderForCurrent = (node) => dirnameOf(current(node)) || node.properties?._vrpModDir || "";

// Saved paths are usually relative to models/refmods, but a restore can also
// hand back just the file name. Match the listed folder by either form.
function findListed(node, path) {
    if (!path) return null;
    const fb = node._fb;
    const absolute = resolveFromRoot(path, fb.root);
    const exact = fb.mods.find((entry) => pathsEqual(entry.path, absolute));
    if (exact) return exact;
    const base = basenameOf(path).toLowerCase();
    const matches = fb.mods.filter((entry) => basenameOf(entry.path).toLowerCase() === base);
    if (matches.length <= 1) return matches[0] ?? null;
    const dir = node.properties?._vrpModDir || "";
    return matches.find((entry) => pathsEqual(dirnameOf(relativeToRoot(entry.path, fb.root)), dir)) ?? matches[0];
}

function entryForCurrent(node) {
    const path = current(node);
    if (!path) return null;
    return findListed(node, path) ?? storedEntry(node);
}

// Load Image re-reads its combo and reloads the preview: once on the
// callback, and again on the next frame because configure restores the
// value without firing that callback. Workflow execution redraws the node
// from that same widget value.
function refreshFromWidget(node) {
    syncFromWidget(node, true);
}

// A saved FLOAT that survived a layout shift is a finite number. Empty
// strings, nulls and blanks are the old preview widget, not a weight.
function finiteWeight(value) {
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    if (typeof value !== "string" || !value.trim()) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

function namedWeight(named, names) {
    for (const name of names) {
        const value = finiteWeight(named?.[name]);
        if (value !== null) return value;
    }
    return null;
}

// Old picker saves kept extra JS widgets in widgets_values:
//   [mod_path, "", video, audio] after serialize:false hid the Python weights
//   [mod_path, null, null, null, null, "", video, audio] with every widget
// The card now restores [mod_path, video_weight, audio_weight], so those
// older arrays land the preview's empty string on video_weight.
function restoreWeights(node, info) {
    const named = info?.widgets_values_named || {};
    const values = Array.isArray(info?.widgets_values) ? info.widgets_values : [];
    const videoWidget = findWidget(node, "video_weight");
    const audioWidget = findWidget(node, "audio_weight");
    let video = null;
    let audio = null;
    // A non-numeric second slot is the old preview widget. After the card
    // conversion that slot is video_weight, so both weights have to be read
    // from the old positions rather than from the shifted live widgets.
    const shiftedPreview = values.length >= 4 && finiteWeight(values[1]) === null;
    if (shiftedPreview && finiteWeight(values[2]) !== null && finiteWeight(values[3]) !== null) {
        video = finiteWeight(values[2]);
        audio = finiteWeight(values[3]);
    } else if (shiftedPreview && values.length >= 8) {
        video = finiteWeight(values[values.length - 2]);
        audio = finiteWeight(values[values.length - 1]);
    }
    video = video ?? finiteWeight(videoWidget?.value) ?? namedWeight(named, ["video_weight", "video_weight#1", "strength"]) ?? 1;
    audio = audio ?? finiteWeight(audioWidget?.value) ?? namedWeight(named, ["audio_weight", "audio_weight#1", "audio_strength"]) ?? 1;
    if (videoWidget) videoWidget.value = video;
    if (audioWidget) audioWidget.value = audio;
}

async function refmodsRoot() {
    try {
        const response = await api.fetchApi("/h3refmods/refmod-browser/root");
        const data = response.ok ? await response.json() : null;
        return data?.ok ? data.root : "";
    } catch {
        return "";
    }
}

// { root, mods } of a folder, or null when it cannot be read.
async function listFolder(path) {
    try {
        const response = await api.fetchApi(`/h3refmods/refmod-browser/list${path ? `?${new URLSearchParams({ path })}` : ""}`);
        return response.ok ? await response.json() : null;
    } catch {
        return null;
    }
}

// The folder to list: the one asked for if it is still there, else the refmods root.
async function openFolder(node, folder) {
    const fb = node._fb;
    fb.root ||= await refmodsRoot();
    let data = await listFolder(resolveFromRoot(folder, fb.root));
    if (!data) data = (await listFolder(fb.root)) ?? { mods: [] };
    fb.root = data.root || fb.root;
    fb.mods = data.mods || [];
    const listed = data.current_path || fb.root;
    node.properties._vrpModDir = pathsEqual(listed, fb.root) ? "" : relativeToRoot(listed, fb.root);
    rememberEntry(node, entryForCurrent(node));
    showPicture(node);
}

// The picked RefMod as remembered in the node's properties, when its folder
// is not the one listed. Saved preview and modality belong to _vrpModPath;
// a later widget restore must not reuse them for a different file.
function storedEntry(node) {
    const path = current(node);
    if (!path) return null;
    const props = node.properties;
    const remembered = sameModPath(props._vrpModPath, path, node._fb.root) || !props._vrpModPath;
    return {
        path: resolveFromRoot(path, node._fb.root),
        preview_path: remembered ? resolveFromRoot(props._vrpPreviewPath || "", node._fb.root) : "",
        paired_split: remembered ? Boolean(props._vrpPairedSplit) : false,
        has_visual: remembered && typeof props._vrpHasVisual === "boolean" ? props._vrpHasVisual : true,
        has_audio: remembered && typeof props._vrpHasAudio === "boolean" ? props._vrpHasAudio : true,
    };
}

function rememberEntry(node, entry) {
    const fb = node._fb;
    const props = node.properties;
    fb.entry = entry?.path ? entry : null;
    props._vrpModPath = relativeToRoot(fb.entry?.path || "", fb.root);
    props._vrpPreviewPath = relativeToRoot(fb.entry?.preview_path || "", fb.root);
    props._vrpPairedSplit = Boolean(fb.entry?.paired_split);
    props._vrpHasVisual = fb.entry ? hasVisual(fb.entry) : true;
    props._vrpHasAudio = fb.entry ? hasAudio(fb.entry) : true;
}

// Timeline tools and other packs write mod_path and fire its callback. The
// card refresh only redraws fb.entry, so the picker has to follow the widget.
function syncFromWidget(node, force = false) {
    const fb = node._fb;
    if (!fb?.card) return;
    const path = current(node);
    if (!path) {
        if (!fb.entry) return;
        rememberEntry(node, null);
        showPicture(node);
        return;
    }
    const listed = findListed(node, path);
    const next = listed ?? storedEntry(node);
    if (!force && fb.entry && next && pathsEqual(fb.entry.path, next.path) && (fb.entry.preview_path || "") === (next.preview_path || "")) return;
    rememberEntry(node, next);
    showPicture(node);
    if (!listed) openFolder(node, folderForCurrent(node));
}

async function showPicture(node) {
    const fb = node._fb;
    const request = ++fb.request;
    fb.picture = null;
    fb.card.refresh();
    const preview = fb.entry && hasVisual(fb.entry) ? fb.entry.preview_path : "";
    if (!preview) return;
    if (/\.(mp4|webm|mov|avi)$/i.test(preview)) {
        fb.picture = { src: previewFrameUrl(preview, 720), video: preview };
        fb.card.refresh();
        return;
    }
    const picture = new Image();
    picture.onload = () => {
        if (request !== fb.request) return;
        fb.picture = picture;
        fb.card.refresh();
    };
    picture.src = api.apiURL(`/h3refmods/refmod-browser/file?${new URLSearchParams({ path: preview })}`);
}

// Execution is the cue to reload the matching picture for the current RefMod.
function showExecutedPicture(node) {
    refreshFromWidget(node);
}

function pick(node, entry) {
    rememberEntry(node, entry);
    node._fb.card.setWidget("mod_path", relativeToRoot(node._fb.entry?.path || "", node._fb.root));
    showPicture(node);
}

async function openBrowser(node) {
    const fb = node._fb;
    fb.root ||= await refmodsRoot();
    const value = current(node);
    const initialPath = resolveFromRoot(node.properties._vrpModDir || dirnameOf(value), fb.root) || fb.root;
    // The shared file browser (as in FBnodes), kept to models/refmods.
    createFileBrowserModal("", async (absPath) => {
        await openFolder(node, dirnameOf(absPath));
        pick(node, findListed(node, absPath) ?? { path: absPath });
    }, "input", {
        initialPath,
        selectedAbsPath: value ? resolveFromRoot(value, fb.root) : "",
        onSelectNone: () => pick(node, null),
        showUpTile: true,
        formatFileName: name => name.replace(/\.safetensors$/i, ""),
        videoPreviews: true,
        thumbnailRatio: PORTRAIT_RATIO,
        thumbnailWidths: { grid: 180, icon: 110 },
        places: [{ label: "RefMods", title: "The models/refmods folder", path: refmodsRoot }],
        custom: null,
        canDelete: false,
        allowedTypes: ["other"],
        filterTypeOptions: ["other"],
        defaultFilter: "other",
    });
}

function step(node, direction) {
    const { mods, entry } = node._fb;
    if (mods.length < 2) return false;
    const index = mods.findIndex((item) => pathsEqual(item.path, entry?.path));
    const next = index < 0 ? (direction > 0 ? 0 : mods.length - 1) : (index + direction + mods.length) % mods.length;
    pick(node, mods[next]);
    return true;
}

// The RefMod list: the folder's RefMods by name, the picked one kept even
// when it lives elsewhere.
function refmodControl(node) {
    const fb = node._fb;
    const field = el("div", "fbui-field");
    const select = el("select", "fbui-select");
    select.addEventListener("change", () => pick(node, select.value === NONE ? null : fb.mods.find((entry) => entry.path === select.value) ?? fb.entry));
    field.append(
        select,
        button("", { icon: ICONS.chevronLeft, title: "Previous RefMod (or press ← with the pointer over the node)", onClick: () => step(node, -1) }),
        button("", { icon: ICONS.chevronRight, title: "Next RefMod (or press → with the pointer over the node)", onClick: () => step(node, 1) }),
        button("", { icon: ICONS.folder, primary: true, title: "Browse for a RefMod", onClick: () => openBrowser(node) }),
    );
    let shown = "";
    return {
        element: field,
        sync() {
            const entries = [...fb.mods];
            if (fb.entry && !entries.some((entry) => pathsEqual(entry.path, fb.entry.path))) entries.push(fb.entry);
            const key = entries.map((entry) => entry.path).join("\n");
            if (key !== shown) {
                shown = key;
                select.replaceChildren(
                    Object.assign(el("option", "", NONE), { value: NONE }),
                    ...entries.map((entry) => Object.assign(el("option", "", entryName(entry)), { value: entry.path, title: entry.path })),
                );
            }
            const value = entries.find((entry) => pathsEqual(entry.path, fb.entry?.path))?.path;
            select.value = value ?? NONE;
            select.title = value || "No RefMod selected";
        },
    };
}

function picturePanel(node) {
    const fb = node._fb;
    const stage = el("div", "fbui-stage");
    fb.stage = stage;
    const empty = el("div", "fbui-stage-empty");
    const img = el("img");
    img.draggable = false;
    // Fit a centered portrait inside the resizable stage. Only crop the preview.
    stage.style.containerType = "size";
    const portrait = {
        width: `min(100%, 100cqh * ${PORTRAIT_RATIO})`,
        height: `min(100%, 100cqw / (${PORTRAIT_RATIO}))`,
        margin: "auto",
        objectFit: "cover",
        objectPosition: "center",
    };
    Object.assign(img.style, portrait);
    let shown;
    stage.append(img, empty);
    stage.style.cursor = "pointer";
    stage.title = "Click to browse for a RefMod";
    stage.addEventListener("click", () => openBrowser(node));
    return {
        element: stage,
        sync() {
            const has = Boolean(fb.picture);
            if (shown !== fb.picture) {
                shown = fb.picture;
                fb.stopPreview?.();
                fb.stopPreview = shown?.video ? playOnHover(stage, shown.video, portrait) : null;
            }
            img.hidden = !has;
            if (has && img.src !== fb.picture.src) img.src = fb.picture.src;
            if (!has) img.removeAttribute("src");
            empty.textContent = has ? "" : !fb.entry ? "Click to pick a RefMod" : hasVisual(fb.entry) ? "No preview for this RefMod" : "Audio-only RefMod";
        },
    };
}

// Keep the full file path available on hover.
function captionPanel(node) {
    const fb = node._fb;
    const caption = el("div", "fbui-caption");
    return {
        element: caption,
        sync() {
            caption.textContent = entryName(fb.entry) || "—";
            caption.title = fb.entry?.path || "";
        },
    };
}

// ← / → step through the folder while the pointer is over a picker.
let hovered = null;
function installArrowKeys() {
    window.addEventListener("keydown", (event) => {
        if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        if (/^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName ?? "") || event.target?.isContentEditable) return;
        if (!hovered?.graph || hovered.flags?.collapsed) return;
        if (!step(hovered, event.key === "ArrowRight" ? 1 : -1)) return;
        event.preventDefault();
        event.stopPropagation();
    }, true);
}

function setupNode(node) {
    node.properties ??= {};
    suppressCorePreview(node);
    const fb = { request: 0, root: "", mods: [], entry: null, picture: null, configured: false };
    node._fb = fb;

    const visual = (_values, n) => n.properties._vrpHasVisual !== false;
    const audio = (_values, n) => n.properties._vrpHasAudio !== false;
    fb.card = mountCard(node, {
        minWidth: MIN_WIDTH,
        rows: [
            { label: "RefMod", control: refmodControl, widgets: ["mod_path"] },
            { pair: ["video_weight", "audio_weight"], label: "Video", sep: "", prefixes: ["", "Audio"], when: (values, n) => visual(values, n) && audio(values, n) },
            { widget: "video_weight", label: "Video", when: (values, n) => visual(values, n) && !audio(values, n) },
            { widget: "audio_weight", label: "Audio", when: (values, n) => audio(values, n) && !visual(values, n) },
            { panel: picturePanel, grow: true, height: STAGE_MIN_HEIGHT },
            { panel: captionPanel, height: CAPTION_HEIGHT },
        ],
    });

    const card = fb.card.root;
    card.addEventListener("pointerenter", () => { hovered = node; });
    card.addEventListener("pointerleave", () => { if (hovered === node) hovered = null; });
    chainCallback(findWidget(node, "mod_path"), "callback", () => refreshFromWidget(node));
    chainCallback(node, "onMouseEnter", () => { hovered = node; });
    chainCallback(node, "onMouseLeave", () => { if (hovered === node) hovered = null; });
    chainCallback(node, "onRemoved", () => {
        if (hovered === node) hovered = null;
        fb.request++;
        fb.stopPreview?.();
    });
    chainCallback(node, "onExecuted", () => showExecutedPicture(node));

    const restore = () => openFolder(node, folderForCurrent(node));
    chainCallback(node, "onConfigure", (info) => {
        fb.configured = true;
        restoreWeights(node, info);
        restore();
        requestAnimationFrame(() => refreshFromWidget(node));
    });
    chainCallback(node, "onDrawBackground", () => syncFromWidget(node));
    // The restored widget value is not on the node yet when the node is
    // created, and configure does not call the widget callback.
    requestAnimationFrame(() => {
        if (!fb.configured) {
            node.setSize([MIN_WIDTH, DEFAULT_HEIGHT]);
            restore();
        }
        refreshFromWidget(node);
    });
}

app.registerExtension({
    name: "H3RefModPicker.VisualRefModPicker",
    setup() {
        installArrowKeys();
        installPortraitResize(app, NODE_NAME, MIN_WIDTH, STAGE_MIN_HEIGHT);
        api.addEventListener("execution_start", () => {
            for (const node of app.graph?._nodes ?? []) {
                if (node.type === NODE_NAME || node.comfyClass === NODE_NAME) syncFromWidget(node);
            }
        });
    },
    beforeRegisterNodeDef(nodeType, nodeData) {
        if (nodeData.name !== NODE_NAME) return;
        hideInputsInDef(nodeData, ["mod_path", "video_weight", "audio_weight"]);
        chainCallback(nodeType.prototype, "onNodeCreated", function () {
            setupNode(this);
        });
    },
});
