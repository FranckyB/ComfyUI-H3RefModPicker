import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../js/refmod_loader.js", import.meta.url), "utf8")
    .replace(/^import .*;\r?\n/gm, "");
const settle = () => new Promise((resolve) => setImmediate(resolve));

async function setup(paths, selected, response) {
    let extension;
    let rows;
    const notifications = [];
    const context = vm.createContext({
        app: { registerExtension(value) { extension = value; } },
        api: { fetchApi: async (url) => url.endsWith("/options")
            ? { ok: true, json: async () => response }
            : { ok: true, json: async () => ({ ok: true, has_visual: true, has_audio: true }) } },
        toast: (message) => notifications.push(message),
        findWidget: (node, name) => node.widgets.find((item) => item.name === name),
        hideInputsInDef() {},
        hideWidget() {},
        mountCard(_node, options) { rows = options.rows; return { refresh() {} }; },
        chainCallback(object, name, callback) {
            const previous = object[name];
            object[name] = function (...args) { previous?.apply(this, args); return callback.apply(this, args); };
        },
        URLSearchParams,
    });
    vm.runInContext(source, context);
    class Node {
        constructor() {
            this.widgets = [
                { name: "mod", value: selected, options: { values: paths } },
                { name: "weight" }, { name: "video_weight" }, { name: "audio_weight" },
            ];
        }
    }
    extension.beforeRegisterNodeDef(Node, { name: "H3RefModLoader" });
    const node = new Node();
    node.onNodeCreated();
    await settle();
    return { node, mod: node.widgets[0], row: rows[0], notifications };
}

test("simple loader groups folders, shows pairs once and retains real values", async () => {
    const paths = [
        "People/Sleepy_v2_audio", "People/Sleepy_v2_visual", "People/Sub/Other_video_v3",
        "People/Sub/Other_audio_v3", "Audio/Voice_audio", "root",
    ];
    const data = { ok: true, hidden: [paths[0], paths[3]], paired: [paths[1], paths[2]] };
    const { mod, row } = await setup(paths, paths[1], data);
    assert.deepEqual(Array.from(mod.options.values), [paths[5], paths[4], paths[1], paths[2]]);
    assert.deepEqual(Array.from(mod.options.values, (value) => row.groups(value)), [null, "Audio", "People", "People / Sub"]);
    assert.equal(row.labels(paths[1]), "Sleepy_v2");
    assert.equal(row.labels(paths[2]), "Other_v3");
    assert.equal(mod.value, paths[1]);
});

test("saved audio selections stay valid and refreshed options remain grouped", async () => {
    const paths = ["People/Sleepy_visual", "People/Sleepy_audio", "Audio/Voice_audio"];
    const data = { ok: true, hidden: [paths[1]], paired: [paths[0]] };
    const { mod, row } = await setup(paths, paths[1], data);
    assert.equal(mod.value, paths[1]);
    assert.equal(row.labels(mod.value), "Sleepy_audio");
    mod.options.values = [...paths, "People/Another_visual"];
    await settle();
    assert.deepEqual(Array.from(mod.options.values), [paths[2], "People/Another_visual", paths[0]]);
    assert.equal(mod.value, paths[1]);
});

test("standalone visual and video entries display base names without changing stored values", async () => {
    const paths = ["People/Sleepy_visual", "People/Dream_v2_video", "People/Quiet_visual_v3", "People/Voice_audio"];
    const { mod, row } = await setup(paths, paths[0], { ok: true, hidden: [], paired: [] });
    assert.deepEqual(paths.map((path) => row.labels(path)), ["Sleepy", "Dream_v2", "Quiet_v3", "Voice_audio"]);
    assert.equal(mod.value, paths[0]);
    assert.ok(mod.options.values.includes(paths[0]));
});

test("option-list errors are surfaced without losing available choices", async () => {
    const { mod, notifications } = await setup(["People/mod"], "People/mod", { ok: false, error: "listing failed" });
    assert.match(notifications[0], /listing failed/);
    assert.deepEqual(Array.from(mod.options.values), ["People/mod"]);
});

test("unpaired visual and video alternatives in one folder remain distinguishable", async () => {
    const paths = ["People/Sleepy_visual", "People/Sleepy_video", "People/Sleepy_audio"];
    const { row } = await setup(paths, paths[0], { ok: true, hidden: [], paired: [] });
    assert.equal(row.labels(paths[0]), "Sleepy_visual");
    assert.equal(row.labels(paths[1]), "Sleepy_video");
});
