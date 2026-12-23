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
import { createFileBrowserModal } from "./file_browser.js";
import { mountCard } from "./fbui/card.js";
import { button, ICONS } from "./fbui/controls.js";
import { chainCallback, el } from "./fbui/dom.js";
import { CAPTION_HEIGHT } from "./fbui/theme.js";
import { findWidget, hideInputsInDef } from "./fbui/widgets.js";

const NODE_NAME = "H3RefModVisualPicker";
const NONE = "(none)";
const MIN_WIDTH = 240;
const STAGE_MIN_HEIGHT = 220;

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
const entryName = (entry) => String(entry?.name || basenameOf(entry?.path) || "");

const current = (node) => {
    const value = normalizeFsPath(findWidget(node, "mod_path")?.value);
    return value && value.toLowerCase() !== NONE ? value : "";
};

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
    const absolute = resolveFromRoot(current(node), fb.root);
    fb.entry = fb.mods.find((entry) => pathsEqual(entry.path, absolute)) ?? storedEntry(node);
    showPicture(node);
}

// The picked RefMod as remembered in the node's properties, when its folder
// is not the one listed.
function storedEntry(node) {
    const path = current(node);
    if (!path) return null;
    const props = node.properties;
    return {
        path: resolveFromRoot(path, node._fb.root),
        preview_path: resolveFromRoot(props._vrpPreviewPath || "", node._fb.root),
        paired_split: Boolean(props._vrpPairedSplit),
        has_visual: typeof props._vrpHasVisual === "boolean" ? props._vrpHasVisual : true,
        has_audio: typeof props._vrpHasAudio === "boolean" ? props._vrpHasAudio : true,
    };
}

async function showPicture(node) {
    const fb = node._fb;
    const request = ++fb.request;
    fb.picture = null;
    fb.card.refresh();
    const preview = fb.entry && hasVisual(fb.entry) ? fb.entry.preview_path : "";
    if (!preview) return;
    const picture = new Image();
    picture.onload = () => {
        if (request !== fb.request) return;
        fb.picture = picture;
        fb.card.refresh();
    };
    picture.src = api.apiURL(`/h3refmods/refmod-browser/file?${new URLSearchParams({ path: preview })}`);
}

function pick(node, entry) {
    const fb = node._fb;
    const props = node.properties;
    fb.entry = entry?.path ? entry : null;
    props._vrpPreviewPath = relativeToRoot(fb.entry?.preview_path || "", fb.root);
    props._vrpPairedSplit = Boolean(fb.entry?.paired_split);
    props._vrpHasVisual = fb.entry ? hasVisual(fb.entry) : true;
    props._vrpHasAudio = fb.entry ? hasAudio(fb.entry) : true;
    fb.card.setWidget("mod_path", relativeToRoot(fb.entry?.path || "", fb.root));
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
        pick(node, fb.mods.find((entry) => pathsEqual(entry.path, absPath)) ?? { path: absPath });
    }, "input", {
        initialPath,
        selectedAbsPath: value ? resolveFromRoot(value, fb.root) : "",
        onSelectNone: () => pick(node, null),
        showUpTile: true,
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
    const empty = el("div", "fbui-stage-empty");
    const img = el("img");
    img.draggable = false;
    stage.append(img, empty);
    stage.style.cursor = "pointer";
    stage.title = "Click to browse for a RefMod";
    stage.addEventListener("click", () => openBrowser(node));
    return {
        element: stage,
        sync() {
            const has = Boolean(fb.picture);
            img.hidden = !has;
            if (has && img.src !== fb.picture.src) img.src = fb.picture.src;
            empty.textContent = has ? "" : !fb.entry ? "Click to pick a RefMod" : hasVisual(fb.entry) ? "No picture for this RefMod" : "Audio-only RefMod";
        },
    };
}

// The footnote: which RefMod, and the size of its picture.
function captionPanel(node) {
    const fb = node._fb;
    const caption = el("div", "fbui-caption");
    return {
        element: caption,
        sync() {
            if (!fb.entry) {
                caption.textContent = "—";
                return;
            }
            const name = entryName(fb.entry);
            caption.textContent = fb.picture ? `${name} · ${fb.picture.naturalWidth} × ${fb.picture.naturalHeight}` : name;
            caption.title = fb.entry.path;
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
    chainCallback(node, "onMouseEnter", () => { hovered = node; });
    chainCallback(node, "onMouseLeave", () => { if (hovered === node) hovered = null; });
    chainCallback(node, "onRemoved", () => { if (hovered === node) hovered = null; });

    const restore = () => openFolder(node, node.properties._vrpModDir || dirnameOf(current(node)));
    chainCallback(node, "onConfigure", () => {
        fb.configured = true;
        restore();
    });
    queueMicrotask(() => {
        if (fb.configured) return;
        node.setSize([Math.max(MIN_WIDTH, node.size[0]), Math.max(480, node.size[1])]);
        restore();
    });
}

app.registerExtension({
    name: "H3RefModPicker.VisualRefModPicker",
    setup() {
        installArrowKeys();
    },
    beforeRegisterNodeDef(nodeType, nodeData) {
        if (nodeData.name !== NODE_NAME) return;
        hideInputsInDef(nodeData, ["mod_path", "video_weight", "audio_weight"]);
        chainCallback(nodeType.prototype, "onNodeCreated", function () {
            setupNode(this);
        });
    },
});
