// Drawing's toolbar (D, or Create's Sketch): its inks, pen sizes, Select, Erase, Undo, Clear and Done, made the first
// time drawing starts (a rare part, rare.ts). app.ts keeps what is chosen and marks the pressed ones.
import { h } from "./kit.js";
import { FIELD_INK_COLORS, FIELD_INK_WIDTHS } from "./wave2-cards.js";

/** What the toolbar's buttons do in the page. */
export interface SketchHere {
  ink(hex: string): void;
  width(w: number): void;
  erase(): void;
  select(): void;
  undo(): void;
  clear(): void;
  done(): void;
}

const INK_NAMES: Record<string, string> = {
  "#1e1e1c": "Ink",
  "#2563eb": "Blue",
  "#dc2626": "Red",
  "#16a34a": "Green",
  "#d97706": "Amber",
  "#7c3aed": "Purple",
};
const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+";

export function sketchBar(bar: HTMLElement, a: SketchHere): void {
  const colorsWrap = h("div", { class: "fw-sketch-colors", role: "group", "aria-label": "Ink colour" });
  for (const hex of FIELD_INK_COLORS) {
    const name = INK_NAMES[hex] ?? hex;
    const sw = h("button", {
      type: "button",
      class: "fw-sketch-swatch",
      "data-ink": hex,
      "aria-label": `Ink ${name}`,
      title: `Ink colour: ${name}`,
    });
    if (hex !== "#1e1e1c") sw.style.background = hex;
    sw.addEventListener("click", () => a.ink(hex));
    colorsWrap.appendChild(sw);
  }

  const toolsWrap = h("div", { class: "fw-sketch-tools", role: "group", "aria-label": "Drawing tools" });
  for (const sz of FIELD_INK_WIDTHS) {
    const wb = h("button", {
      type: "button",
      class: "fw-sketch-btn",
      "data-w": String(sz.w),
      "aria-label": `Pen size ${sz.label}`,
      title: `Pen size ${sz.label}`,
      text: sz.label,
    });
    wb.addEventListener("click", () => a.width(sz.w));
    toolsWrap.appendChild(wb);
  }
  const tool = (text: string, run: () => void, attrs: Record<string, string> = {}) => {
    const b = h("button", { type: "button", class: "fw-sketch-btn", text, ...attrs });
    b.addEventListener("click", run);
    return b;
  };
  toolsWrap.append(
    // Select: a tap takes a drawing, a box drawn round several takes them (and the Tinks inside).
    tool("Select", a.select, { "data-sketch-select": "1" }),
    tool("Erase", a.erase, { "data-sketch-erase": "1" }),
    tool("↶ Undo", a.undo, { title: `Undo last stroke (${MOD}Z)` }),
    tool("Clear", a.clear, { title: "Clear all freehand ink here" }),
    tool("Done", a.done, { class: "fw-sketch-btn done", title: "Finish drawing (Esc)" }),
  );
  bar.append(colorsWrap, toolsWrap);
}
