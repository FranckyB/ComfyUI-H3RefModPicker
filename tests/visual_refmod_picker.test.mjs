import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../js/visual_refmod_picker.js", import.meta.url), "utf8")
    .replace(/^import .*;\r?\n/gm, "");

test("RefMod buttons cycle the current folder and preserve selection metadata", () => {
    const context = vm.createContext({
        app: { registerExtension() {} },
        ICONS: { chevronLeft: "left", chevronRight: "right", folder: "folder" },
        el: () => ({ children: [], append(...children) { this.children.push(...children); }, addEventListener() {} }),
        button: (label, options) => ({ label, ...options }),
        findWidget: (node) => node.widget,
    });
    vm.runInContext(source, context);
    const mods = [
        { path: "/refmods/a.safetensors", has_visual: true, has_audio: false },
        { path: "/refmods/b.safetensors", has_visual: false, has_audio: true, paired_split: true },
    ];
    const node = {
        widget: { value: "" },
        properties: {},
        _fb: { root: "/refmods", mods, entry: null, request: 0, card: { refresh() {}, setWidget(_name, value) { node.widget.value = value; } } },
    };
    const { element } = context.refmodControl(node);
    const [, previous, next, browse] = element.children;
    assert.deepEqual([previous.icon, next.icon, browse.icon], ["left", "right", "folder"]);
    assert.match(previous.title, /←.*pointer over the node/);
    assert.match(next.title, /→.*pointer over the node/);
    assert.equal(browse.label, "");
    assert.equal(browse.primary, true);
    next.onClick();
    assert.equal(node.widget.value, "a.safetensors");
    assert.equal(node.properties._vrpHasAudio, false);
    previous.onClick();
    assert.equal(node.widget.value, "b.safetensors");
    assert.equal(node.properties._vrpPairedSplit, true);
    assert.equal(node.properties._vrpHasVisual, true);
    next.onClick();
    assert.equal(node.widget.value, "a.safetensors");
    node._fb.entry = { path: "/outside.safetensors" };
    previous.onClick();
    assert.equal(node.widget.value, "b.safetensors");
    node._fb.mods = [mods[0]];
    next.onClick();
    assert.equal(node.widget.value, "b.safetensors");
});

test("weight controls share a row only when both modalities are available", () => {
    let rows;
    const context = vm.createContext({
        app: { registerExtension() {} },
        mountCard: (_node, options) => {
            rows = options.rows;
            return { root: { addEventListener() {} } };
        },
        chainCallback() {},
        queueMicrotask() {},
        CAPTION_HEIGHT: 24,
    });
    vm.runInContext(source, context);
    const node = { properties: {} };
    context.setupNode(node);

    const weightRows = rows.filter((row) => row.pair || row.widget?.endsWith("_weight"));
    const visible = () => weightRows.filter((row) => row.when({}, node));
    assert.deepEqual(Array.from(visible()[0].pair), ["video_weight", "audio_weight"]);
    assert.equal(visible().length, 1);
    node.properties._vrpHasAudio = false;
    assert.equal(visible().length, 1);
    assert.equal(visible()[0].widget, "video_weight");
    node.properties._vrpHasVisual = false;
    node.properties._vrpHasAudio = true;
    assert.equal(visible().length, 1);
    assert.equal(visible()[0].widget, "audio_weight");
    node.properties._vrpHasAudio = false;
    assert.equal(visible().length, 0);
});

test("browser none selection clears the RefMod and its preview metadata", async () => {
    let browser;
    const context = vm.createContext({
        app: { registerExtension() {} },
        createFileBrowserModal: (...args) => { browser = args; },
        findWidget: (node) => node.widget,
    });
    vm.runInContext(source, context);
    const node = {
        widget: { value: "a.safetensors" },
        properties: { _vrpPreviewPath: "a.png", _vrpPairedSplit: true, _vrpHasVisual: false, _vrpHasAudio: false },
        _fb: {
            root: "/refmods", entry: { path: "/refmods/a.safetensors" }, request: 0,
            card: { refresh() {}, setWidget(_name, value) { node.widget.value = value; } },
        },
    };
    await context.openBrowser(node);
    assert.equal(browser[3].showUpTile, true);
    browser[3].onSelectNone();
    assert.equal(node.widget.value, "");
    assert.equal(node._fb.entry, null);
    assert.equal(node.properties._vrpPreviewPath, "");
    assert.equal(node.properties._vrpPairedSplit, false);
    assert.equal(node.properties._vrpHasVisual, true);
    assert.equal(node.properties._vrpHasAudio, true);
});
