import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

function setupCreator() {
    const source = readFileSync(new URL("../js/refmod_create.js", import.meta.url), "utf8")
        .replace(/^import .*;/gm, "");
    let extension, rows;
    const node = {
        extraction_preset: { value: "identity_plus" },
        ref_resolution: { value: 1536 },
        max_long_edge: { value: 0 },
        packing: { value: "legacy" },
        max_tokens: { value: 8192 },
    };
    vm.runInNewContext(source, {
        app: { registerExtension(value) { extension = value; } },
        ICONS: {}, textPanel() {}, helpBadge() {}, hideInputsInDef() {},
        mountCard(node, options) { rows = options.rows; return { refresh() {} }; },
        chainCallback(target, name, callback) { target[name] = callback; },
        findWidget(target, name) { return target[name]; },
    });
    extension.beforeRegisterNodeDef({ prototype: node }, { name: "H3RefModCreateFromFolder" });
    node.onNodeCreated();
    return { node, rows };
}

test("Compression controls follow the effective mode and preset visibility", () => {
    const { rows } = setupCreator();
    const controls = ["Pool", "Refinement", "Merge"].map(label => rows.find(row => row.label === label));
    for (const advanced of [false, true]) {
        for (const [extraction_preset, mode, expected] of [
            ["manual", "Full Reference", [false, false, false]],
            ["manual", "Compressed Reference", [true, true, true]],
            ["identity_encode", "Compressed Reference", [false, false, false]],
            ["identity_plus", "Compressed Reference", [false, false, false]],
            ["style_experimental", "Full Reference", [false, false, false]],
            ["motion_sequence", "Full Reference", [false, advanced, false]],
        ]) {
            const values = { extraction_preset, mode, advanced };
            assert.deepEqual(controls.map(row => row.when(values)), expected, JSON.stringify(values));
        }
    }
});

test("Identity+ only fills packing and token settings on explicit selection", () => {
    const { node, rows } = setupCreator();
    const packing = rows.find(row => row.widget === "packing");
    assert.deepEqual({ ...packing.labels }, { legacy: "Stacked", image: "Per Image" });
    const limits = rows.filter(row => ["ref_resolution", "max_long_edge"].includes(row.widget));
    assert.deepEqual(Array.from(limits, row => row.label), ["Max Short Edge", "Max Long Edge"]);
    const controls = [...limits, rows.find(row => row.widget === "background_retention")];
    for (const extraction_preset of ["manual", "identity_encode", "identity_plus", "style_experimental", "motion_sequence"]) {
        for (const advanced of [false, true]) {
            for (const row of controls) {
                assert.equal(row.when({ extraction_preset, advanced }), advanced || extraction_preset === "manual");
            }
        }
    }
    assert.equal(node.ref_resolution.value, 1536);
    const maxTokens = rows.find((row) => row.widget === "max_tokens");
    for (const advanced of [false, true]) {
        assert.equal(maxTokens.when({ extraction_preset: "identity_plus", advanced }), advanced);
    }
    assert.equal(node.max_tokens.value, 8192);
    assert.equal(node.packing.value, "legacy");
    node.extraction_preset.callback();
    assert.equal(node.packing.value, "image");
    assert.equal(node.max_tokens.value, 16384);
    assert.equal(node.ref_resolution.value, 2048);
    node.extraction_preset.value = "identity_encode";
    node.extraction_preset.callback();
    assert.equal(node.max_tokens.value, 8192);
    assert.equal(node.ref_resolution.value, 1024);
});

test("Every number control ignores vertical motion even when a drag starts vertically", () => {
    const source = readFileSync(new URL("../js/fbui/scrub.js", import.meta.url), "utf8")
        .replace(/^import .*;/gm, "").replace(/^export /gm, "");
    const document = {
        createElement: () => ({
            children: [],
            append(child) { this.children.push(child); },
            addEventListener(name, callback) { this[name] = callback; },
            setPointerCapture() {},
        }),
    };
    const makeScrub = vm.runInNewContext(source + "\nmakeScrub", { document });
    const control = makeScrub({ value: 16, step: 2 });
    const input = control.root.children[0];
    assert.match(input.title, /left to decrease or right to increase/);
    input.pointerdown({ button: 0, clientX: 20, clientY: 20, preventDefault() {} });
    input.pointermove({ clientX: 20, clientY: 80 });
    assert.equal(control.get(), 16);
    input.pointermove({ clientX: 28, clientY: 90 });
    assert.ok(control.get() > 16);
    input.pointermove({ clientX: 12, clientY: 0 });
    assert.ok(control.get() < 16);
});
