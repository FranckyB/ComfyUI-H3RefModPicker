import assert from "node:assert/strict";
import test from "node:test";
import { installPortraitResize, portraitBounds } from "../js/common/portrait_resize.js";

const start = { x: 40, y: 50, width: 240, height: 500, extraWidth: 44, extraHeight: 206,
    minWidth: 240, minHeight: 426 };

test("portrait drag scales the stage only and anchors the opposite corner", () => {
    for (const corner of ["NW", "SW", "NE", "SE"]) {
        const x = corner.includes("W") ? -100 : 100;
        const y = corner.includes("N") ? -150 : 150;
        for (const [dx, dy] of [[x, 0], [0, y], [x, y]]) {
            const bounds = portraitBounds(start, dx, dy, corner);
            assert.deepEqual(bounds.size, [340, 650]);
            assert.deepEqual(bounds.pos, [x < 0 ? -60 : 40, y < 0 ? -100 : 50]);
        }
    }
    assert.deepEqual(portraitBounds(start, -100, -100, "SE").size, [240, 500]);
});

test("crossing the diagonal with opposing deltas never flips the resize direction abruptly", () => {
    const large = { ...start, width: 440, height: 800 };
    const samples = [-149, -150, -151].map(dy => portraitBounds(large, 100, dy, "SE").size[0]);
    assert.deepEqual(samples, [441, 440, 439]);
});

for (const classic of [true, false]) {
    test((classic ? "Classic" : "Nodes 2.0") + " owns one zoomed drag and releases it", () => {
        const host = new EventTarget();
        let captured, nativeDrags = 0;
        const changes = [];
        host.setPointerCapture = id => { captured = id; };
        host.hasPointerCapture = id => captured === id;
        host.releasePointerCapture = () => { captured = null; };
        host.dataset = { corner: "NW", nodeId: "1" };
        host.closest = () => classic ? null : host;
        const graph = {
            getNodeOnPos: () => node, getNodeById: id => id === "1" ? node : null,
            beforeChange: () => changes.push("start"), afterChange: () => changes.push("end"),
        };
        const node = {
            type: "Picker", graph, pos: [40, 50], size: [240, 500],
            _fb: { stage: { clientWidth: 196, clientHeight: 294 } },
            findResizeDirection: () => "NW", computeSize: () => [240, 426],
            setSize(value) { changes.push(value); this.size = value; }, setDirtyCanvas() {},
        };
        const canvas = { graph, canvas: host, ds: { scale: 0.5 }, convertEventToCanvasOffset: () => [40, 50] };
        const send = (type, x, pointerId = 2) => host.dispatchEvent(Object.assign(new Event(type), {
            button: 0, pointerId, clientX: x, clientY: 50,
        }));
        globalThis.window = host;
        try {
            installPortraitResize({ canvas }, "Picker", 240, 220);
            host.addEventListener("pointerdown", () => nativeDrags++);
            send("pointerdown", 100);
            assert.equal(captured, 2);
            send("pointermove", 99);
            send("pointermove", 0, 3);
            send("pointermove", 75);
            send("pointermove", 50);
            send("pointerup", 50);
            assert.equal(captured, null);
            assert.equal(nativeDrags, 0);
            assert.deepEqual(node.pos, [-60, -100]);
            send("pointermove", 10);
            assert.deepEqual(changes, ["start", [290, 575], [340, 650], "end"]);
            canvas.read_only = true;
            send("pointerdown", 100);
            assert.equal(nativeDrags, 1);
        } finally {
            delete globalThis.window;
        }
    });
}
