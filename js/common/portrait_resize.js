// Measure both axes in preview-width units. Opposing movements cancel
// continuously instead of switching abruptly between growing and shrinking.
export function portraitBounds(start, dx, dy, corner) {
    const west = corner.includes("W");
    const north = corner.includes("N");
    const horizontal = west ? -dx : dx;
    const vertical = (north ? -dy : dy) * 2 / 3;
    const change = Math.max(0, horizontal, vertical) + Math.min(0, horizontal, vertical);
    const initial = Math.min(start.width - start.extraWidth, (start.height - start.extraHeight) * 2 / 3);
    const preview = Math.max(initial + change, start.minWidth - start.extraWidth,
        (start.minHeight - start.extraHeight) * 2 / 3);
    const width = Math.round(preview + start.extraWidth);
    const height = Math.round(preview * 1.5 + start.extraHeight);
    return {
        size: [width, height],
        pos: [start.x + (west ? start.width - width : 0),
            start.y + (north ? start.height - height : 0)],
    };
}

// Handle just the picker's corner drag. Letting the host first write an
// unconstrained rectangle produces a second, visibly different layout.
export function installPortraitResize(app, type, minWidth, minStageHeight) {
    window.addEventListener("pointerdown", event => {
        if (event.button !== 0 || event.isPrimary === false || event.defaultPrevented) return;
        const canvas = app.canvas;
        const graph = canvas?.graph;
        if (!graph || canvas.read_only || canvas.selectOnly || canvas.allow_interaction === false ||
            canvas.allow_dragnodes === false || canvas.dragging_canvas) return;
        const handle = event.target.closest?.("[data-corner]");
        let node, corner;
        if (handle) {
            const host = handle.closest("[data-node-id]");
            if (!host) return;
            node = graph.getNodeById(host.dataset.nodeId);
            corner = handle.dataset.corner;
        } else if (event.target === canvas.canvas) {
            const [x, y] = canvas.convertEventToCanvasOffset(event);
            node = graph.getNodeOnPos(x, y);
            corner = node?.findResizeDirection?.(x, y);
        }
        if (!corner || node?.type !== type || node.flags?.collapsed || node.flags?.pinned ||
            node.resizable === false) return;
        const stage = node._fb?.stage;
        if (!stage?.clientWidth || !stage.clientHeight) return;
        const [width, height] = node.size;
        const [x, y] = node.pos;
        const floor = node.computeSize();
        const extraHeight = height - stage.clientHeight;
        const start = {
            x, y, width, height, extraWidth: width - stage.clientWidth, extraHeight,
            minWidth: Math.max(minWidth, floor[0]),
            minHeight: Math.max(extraHeight + minStageHeight, floor[1]),
        };
        const scale = canvas.ds?.scale || 1;
        const target = handle || canvas.canvas;
        const id = event.pointerId;
        event.preventDefault();
        event.stopImmediatePropagation();
        target.setPointerCapture(id);

        const controller = new AbortController();
        const options = { capture: true, signal: controller.signal };
        let changed = false;
        const resize = move => {
            if (node.graph !== graph || canvas.read_only) return;
            const dx = move.clientX - event.clientX;
            const dy = move.clientY - event.clientY;
            if (!changed && Math.hypot(dx, dy) < 3) return;
            const { pos, size } = portraitBounds(start, dx / scale, dy / scale, corner);
            if (size[0] === node.size[0] && size[1] === node.size[1]) return;
            if (!changed) graph.beforeChange(node);
            changed = true;
            if (pos[0] !== node.pos[0] || pos[1] !== node.pos[1]) node.pos = pos;
            node.setSize(size);
            node.setDirtyCanvas(true, true);
        };
        window.addEventListener("pointermove", move => {
            if (move.pointerId !== id) return;
            move.stopImmediatePropagation();
            resize(move);
        }, options);
        const finish = end => {
            if (end.pointerId != null && end.pointerId !== id) return;
            controller.abort();
            if (end.type === "pointerup") {
                end.stopImmediatePropagation();
                resize(end);
            }
            if (target.hasPointerCapture(id)) target.releasePointerCapture(id);
            if (changed) graph.afterChange(node);
        };
        for (const name of ["pointerup", "pointercancel"]) window.addEventListener(name, finish, options);
        target.addEventListener("lostpointercapture", finish, options);
        window.addEventListener("blur", finish, { signal: controller.signal });
    }, true);
}
