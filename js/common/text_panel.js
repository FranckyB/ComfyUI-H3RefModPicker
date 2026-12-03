// A multiline text widget as a card panel: a dark text area writing the
// hidden widget, as Prompt Manager's prompt text.
import { el } from "../fbui/dom.js";

export function textPanel(name, placeholder = "") {
    return (node, card) => {
        const area = el("textarea", "fbui-text");
        area.spellcheck = false;
        area.placeholder = placeholder;
        area.style.cssText = "width:100%;height:100%;padding:6px 8px;box-sizing:border-box;resize:none;pointer-events:auto";
        area.addEventListener("input", () => card.setWidget(name, area.value, { settle: false }));
        area.addEventListener("change", () => card.setWidget(name, area.value));
        // Typing and selecting here must not drag the node or reach the canvas.
        area.addEventListener("pointerdown", (event) => event.stopPropagation());
        area.addEventListener("keydown", (event) => event.stopPropagation());
        return {
            element: area,
            sync(values) {
                const shown = String(values[name] ?? "");
                if (area.value !== shown && document.activeElement !== area) area.value = shown;
            },
        };
    };
}
