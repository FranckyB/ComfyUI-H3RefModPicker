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
        suppressCorePreview() {},
        findWidget: () => ({ value: "" }),
        queueMicrotask() {},
        requestAnimationFrame() {},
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
    assert.equal(browser[3].formatFileName("example.v2.SAFETENSORS"), "example.v2");
    assert.equal(browser[3].formatFileName("example.safetensors.png"), "example.safetensors.png");
    assert.equal(browser[3].videoPreviews, true);
    assert.equal(browser[3].thumbnailRatio, "2 / 3");
    assert.deepEqual({ ...browser[3].thumbnailWidths }, { grid: 180, icon: 110 });
    browser[3].onSelectNone();
    assert.equal(node.widget.value, "");
    assert.equal(node._fb.entry, null);
    assert.equal(node.properties._vrpPreviewPath, "");
    assert.equal(node.properties._vrpPairedSplit, false);
    assert.equal(node.properties._vrpHasVisual, true);
    assert.equal(node.properties._vrpHasAudio, true);
});

test("mod_path callback follows an external widget restore", () => {
    const callbacks = [];
    const context = vm.createContext({
        app: { registerExtension() {} },
        api: { apiURL: (path) => path },
        mountCard: () => ({ root: { addEventListener() {} }, refresh() {} }),
        chainCallback: (object, name, callback) => { callbacks.push({ object, name, callback }); },
        suppressCorePreview() {},
        findWidget: (node, name) => node.widgets.find((widget) => widget.name === name),
        queueMicrotask() {},
        requestAnimationFrame() {},
        CAPTION_HEIGHT: 24,
        Image: class { set src(_value) {} },
        URLSearchParams,
    });
    vm.runInContext(source, context);
    const first = { path: "/refmods/first.safetensors", has_visual: true, has_audio: true };
    const second = { path: "/refmods/second.safetensors", has_visual: true, has_audio: false };
    const widget = { name: "mod_path", value: "first.safetensors" };
    const node = {
        widgets: [widget],
        properties: {},
        size: [240, 480],
        setSize() {},
    };
    context.setupNode(node);
    node._fb.root = "/refmods";
    node._fb.mods = [first, second];
    node._fb.entry = first;
    node._fb.card = { refresh() {} };
    widget.value = "second.safetensors";
    const hooked = callbacks.find((item) => item.object === widget && item.name === "callback");
    hooked.callback();
    assert.equal(node._fb.entry.path, second.path);
    assert.equal(node.properties._vrpHasAudio, false);
});

test("external mod_path restore updates the picker selection and modality metadata", () => {
    const context = vm.createContext({
        app: { registerExtension() {} },
        api: { apiURL: (path) => path },
        findWidget: (node, name) => node.widgets.find((widget) => widget.name === name),
        Image: class { set src(_value) {} },
        URLSearchParams,
    });
    vm.runInContext(source, context);
    const first = {
        path: "/refmods/first.safetensors",
        preview_path: "/refmods/first.png",
        has_visual: true,
        has_audio: true,
    };
    const second = {
        path: "/refmods/second.safetensors",
        preview_path: "/refmods/second.png",
        has_visual: true,
        has_audio: false,
    };
    const node = {
        widgets: [{ name: "mod_path", value: "second.safetensors" }],
        properties: {
            _vrpModPath: "first.safetensors",
            _vrpPreviewPath: "first.png",
            _vrpHasVisual: true,
            _vrpHasAudio: true,
        },
        _fb: {
            root: "/refmods",
            mods: [first, second],
            entry: first,
            request: 0,
            card: { refresh() {} },
        },
    };
    context.syncFromWidget(node);
    assert.equal(node._fb.entry.path, second.path);
    assert.equal(node.properties._vrpModPath, "second.safetensors");
    assert.equal(node.properties._vrpPreviewPath, "second.png");
    assert.equal(node.properties._vrpHasAudio, false);

    node.widgets[0].value = "first.safetensors";
    node.properties._vrpModDir = "";
    context.syncFromWidget(node);
    assert.equal(node._fb.entry.path, first.path);
    assert.equal(node.properties._vrpPreviewPath, "first.png");
});

test("workflow execution re-reads mod_path and updates the preview", () => {
    const callbacks = [];
    const context = vm.createContext({
        app: { registerExtension() {} },
        api: { apiURL: (path) => path },
        mountCard: () => ({ root: { addEventListener() {} }, refresh() {} }),
        chainCallback: (object, name, callback) => { callbacks.push({ object, name, callback }); },
        suppressCorePreview() {},
        findWidget: (node, name) => node.widgets.find((widget) => widget.name === name),
        queueMicrotask() {},
        requestAnimationFrame() {},
        CAPTION_HEIGHT: 24,
        Image: class { set src(_value) {} },
        URLSearchParams,
    });
    vm.runInContext(source, context);
    const first = {
        path: "/refmods/Malcom/first.safetensors",
        preview_path: "/refmods/Malcom/first.png",
        has_visual: true,
        has_audio: true,
    };
    const second = {
        path: "/refmods/Malcom/second.safetensors",
        preview_path: "/refmods/Malcom/second.png",
        has_visual: true,
        has_audio: false,
    };
    const widget = { name: "mod_path", value: "Malcom/first.safetensors" };
    const node = {
        widgets: [widget],
        properties: { _vrpModDir: "Malcom" },
        size: [240, 480],
        setSize() {},
    };
    context.setupNode(node);
    node._fb.root = "/refmods";
    node._fb.mods = [first, second];
    node._fb.entry = first;
    node._fb.card = { refresh() {} };
    widget.value = "Malcom/second.safetensors";
    const drawn = callbacks.find((item) => item.object === node && item.name === "onDrawBackground");
    drawn.callback();
    assert.equal(node._fb.entry.path, second.path);
    assert.equal(node.properties._vrpPreviewPath, "Malcom/second.png");
    assert.equal(node.properties._vrpHasAudio, false);

    node._fb.entry = first;
    widget.value = "Malcom/second.safetensors";
    const executed = callbacks.find((item) => item.object === node && item.name === "onExecuted");
    executed.callback();
    assert.equal(node._fb.entry.path, second.path);
    assert.equal(node.properties._vrpPreviewPath, "Malcom/second.png");
});

test("old picker widgets_values restore numeric video and audio weights", () => {
    const context = vm.createContext({
        app: { registerExtension() {} },
        findWidget: (node, name) => node.widgets.find((widget) => widget.name === name),
    });
    vm.runInContext(source, context);

    const shifted = {
        widgets: [
            { name: "mod_path", value: "first.safetensors" },
            { name: "video_weight", value: "" },
            { name: "audio_weight", value: 0.8 },
        ],
    };
    context.restoreWeights(shifted, {
        widgets_values: ["first.safetensors", "", 0.8, 0.4],
        widgets_values_named: { mod_path: "first.safetensors", vrp_preview: "", "video_weight#1": 0.8, "audio_weight#1": 0.4 },
    });
    assert.equal(shifted.widgets[1].value, 0.8);
    assert.equal(shifted.widgets[2].value, 0.4);

    const legacy = {
        widgets: [
            { name: "mod_path", value: "Malcom/adamdriver_v1_refmod.safetensors" },
            { name: "video_weight", value: null },
            { name: "audio_weight", value: null },
        ],
    };
    context.restoreWeights(legacy, {
        widgets_values: ["Malcom/adamdriver_v1_refmod.safetensors", null, null, null, null, "", 0.7, 0.3],
    });
    assert.equal(legacy.widgets[1].value, 0.7);
    assert.equal(legacy.widgets[2].value, 0.3);

    const current = {
        widgets: [
            { name: "mod_path", value: "first.safetensors" },
            { name: "video_weight", value: 0.5 },
            { name: "audio_weight", value: 0.25 },
        ],
    };
    context.restoreWeights(current, { widgets_values: ["first.safetensors", 0.5, 0.25] });
    assert.equal(current.widgets[1].value, 0.5);
    assert.equal(current.widgets[2].value, 0.25);
});

test("picker centers a portrait crop and keeps the original preview source", () => {
    const context = vm.createContext({
        app: { registerExtension() {} },
        el: () => ({
            style: {}, addEventListener() {},
            append(...children) { this.children = children; },
            removeAttribute(key) { delete this[key]; },
        }),
    });
    vm.runInContext(source, context);
    const node = { _fb: { picture: { src: "wide.png" } } };
    const panel = context.picturePanel(node);
    panel.sync();
    const [image] = panel.element.children;
    assert.equal(image.src, "wide.png");
    assert.equal(image.style.objectFit, "cover");
    assert.equal(image.style.objectPosition, "center");
    assert.equal(image.style.margin, "auto");
    assert.match(image.style.width, /2 \/ 3/);
    node._fb.picture = null;
    panel.sync();
    assert.equal(image.hidden, true);
    assert.equal(image.src, undefined);
});

test("picker caption shows only the RefMod name and keeps the original path on hover", () => {
    const context = vm.createContext({ app: { registerExtension() {} }, el: () => ({}) });
    vm.runInContext(source, context);
    const path = "/refmods/character.v2_visual.safetensors";
    const node = { _fb: {
        entry: { name: "character.v2.SAFETENSORS", path },
        picture: { naturalWidth: 512, naturalHeight: 768 },
    } };
    const panel = context.captionPanel(node);
    panel.sync();
    assert.equal(panel.element.textContent, "character.v2");
    assert.equal(panel.element.title, path);
    node._fb.entry = { path };
    node._fb.picture = null;
    panel.sync();
    assert.equal(panel.element.textContent, "character.v2_visual");
    node._fb.entry = null;
    panel.sync();
    assert.equal(panel.element.textContent, "—");
    assert.equal(panel.element.title, "");
});

test("portrait sizing applies only to newly created pickers", () => {
    let frame;
    const context = vm.createContext({
        app: { registerExtension() {} },
        mountCard: () => ({ root: { addEventListener() {} } }),
        chainCallback(target, key, callback) { target[key] = callback; },
        findWidget: () => ({ value: "" }),
        suppressCorePreview() {},
        requestAnimationFrame(callback) { frame = callback; },
        CAPTION_HEIGHT: 24,
    });
    vm.runInContext(source + "\nopenFolder = () => {};", context);
    for (const saved of [false, true]) {
        const node = { size: [270, 480], setSize(size) { this.size = Array.from(size); } };
        context.setupNode(node);
        const initialize = frame;
        if (saved) node.onConfigure({});
        initialize();
        assert.deepEqual(node.size, saved ? [270, 480] : [240, 500]);
    }
});

test("visual previews reuse the hover player and release it for audio-only entries", async () => {
    const context = vm.createContext({
        app: { registerExtension() {} },
        el: () => ({
            style: {}, addEventListener() {},
            append(...children) { this.children = children; },
            removeAttribute(key) { delete this[key]; },
        }),
        previewFrameUrl: path => "still:" + path,
        playOnHover(stage, path, style) {
            stage.playing = { path, style };
            return () => { stage.playing = null; };
        },
    });
    vm.runInContext(source, context);
    const fb = { request: 0, entry: { preview_path: "example.webm", has_visual: true } };
    const node = { _fb: fb };
    const panel = context.picturePanel(node);
    fb.card = { refresh: panel.sync };
    await context.showPicture(node);
    const [image] = panel.element.children;
    assert.equal(image.src, "still:example.webm");
    assert.equal(panel.element.playing.path, "example.webm");
    assert.equal(panel.element.playing.style.height, image.style.height);
    fb.entry.has_visual = false;
    await context.showPicture(node);
    assert.equal(panel.element.playing, null);
    assert.equal(image.hidden, true);
});
