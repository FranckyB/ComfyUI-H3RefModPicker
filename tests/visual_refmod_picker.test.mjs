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
