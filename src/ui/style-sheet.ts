// Style: one sheet for how a Tink looks, the same from the editor, a selected Tink and its ⋯. Its rows are drawn here
// (a rare part, rare.ts); app.ts opens, places and closes the sheet.
import { CARD_COLORS } from "../constants.js";
import type { CardColor, TextStyle } from "../types.js";
import { BUTTON_SHAPES, TEXT_BGS, TEXT_PRESETS, cleanTextStyle } from "../types.js";
import { h } from "./kit.js";

/** What the Style sheet changes: the editor's draft, or a Tink on the Field (at once). */
export interface StyleSrc {
  ts(): TextStyle | undefined;
  setTs(next: TextStyle | undefined): void;
  color(): string;
  paint(c: CardColor): void;
  /** A button Tink (its link only in the editor, where it is the second line), or null. */
  button(): { link: string; setLink?: (v: string) => void } | null;
  /** A shell or a picture without its card: only the colour. */
  plain?: boolean;
  /** Where the focus goes back when the sheet closes (the editor's text box). */
  back: HTMLElement | null;
}
/** The sheet in the page, and what it changes now. */
export interface StyleHere {
  sheet: HTMLElement;
  src(): StyleSrc | null;
  close(refocus: boolean): void;
  redraw(): void;
  /** Where a button may go: other thoughts and Tinks, as [value, label]. */
  targets(): Array<[string, string]>;
}

const LOOK_COLOURS = [["Ink", "#141412"], ["White", "#ffffff"], ["Yellow", "#facc15"], ["Red", "#dc2626"], ["Blue", "#2563eb"], ["Green", "#16a34a"], ["Purple", "#7c3aed"]] as const;
const cap = (w: string) => w[0]!.toUpperCase() + w.slice(1);
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/** The rows, drawn again after each change: Colour, Font, Behind, Ink, Size, Align (a button: Font, Text, Shape, Size, Fill, Link). */
export function drawStyle(a: StyleHere): void {
  const s = a.src();
  if (!s) return;
  const styleSheet = a.sheet;
  const cur = s.ts() ?? {};
  const btn = s.button();
  // The focused control keeps the focus across the redraw (by its row and place).
  const was = styleSheet.contains(document.activeElement) ? [...styleSheet.querySelectorAll("button,input")].indexOf(document.activeElement as Element) : -1;
  const put = (k: keyof TextStyle, v: unknown) => s.setTs(cleanTextStyle({ ...cur, [k]: cur[k] === v ? undefined : v, ...(k === "preset" ? { font: undefined } : {}) }));
  const row = (label: string, ...kids: Node[]) => h("div", { class: "ts-row", role: "group", "aria-label": label }, h("span", { class: "menu-seg-label", text: label }), h("div", { class: "ts-opts" }, ...kids));
  const b = (text: string, pressed: boolean, fn: () => void, cls = "", label = "") => {
    const el = h("button", { type: "button", class: `ts-btn ${cls}`, text, "aria-pressed": String(pressed), ...(label ? { "aria-label": label, title: label } : {}) });
    el.addEventListener("click", fn);
    return el;
  };
  const word = (text: string, k: keyof TextStyle, v: unknown, cls = "") => b(text, cur[k] === v, () => put(k, v), cls);
  const swatches = (k: "color" | "fill", label: string) => {
    const col = h("input", { type: "color", class: "backdrop-custom ts-color", title: `${label}: any colour`, "aria-label": `${label}: any colour`, value: cur[k] || "#141412" }) as HTMLInputElement;
    col.addEventListener("change", () => s.setTs(cleanTextStyle({ ...cur, [k]: col.value })));
    return row(label, ...LOOK_COLOURS.map(([name, hex]) => {
      const sw = b("", cur[k] === hex, () => put(k, hex), "ts-sw", `${label} ${name}`);
      sw.style.setProperty("--sw", hex);
      return sw;
    }), col);
  };
  const close = h("button", { type: "button", class: "btn", text: "✕", "aria-label": "Close Style", title: "Close (Esc)" });
  close.addEventListener("click", () => a.close(true));
  const rows: Node[] = [h("div", { class: "dialog-head" }, h("span", { text: "Style" }), close)];
  if (!btn) {
    const c = s.color();
    rows.push(row("Colour", ...CARD_COLORS.map((k) => {
      const sw = b("", c === k, () => (s.paint(k), a.redraw()), "swatch", `Colour ${k}`);
      sw.dataset.color = k;
      return sw;
    })));
  }
  if (!s.plain) {
    rows.push(row("Font", ...TEXT_PRESETS.map((p) => word(cap(p), "preset", p, `ts-pre tsp-${p}`))));
    if (!btn) rows.push(row("Behind", ...[["None", undefined], ...TEXT_BGS.map((x) => [cap(x), x])].map(([t, v]) => word(t as string, "bg", v))));
    rows.push(swatches("color", btn ? "Text" : "Ink"));
    if (btn) {
      rows.push(row("Shape", ...BUTTON_SHAPES.map((sh) => word(cap(sh), "shape", sh === "pill" && !cur.shape ? undefined : sh))));
      rows.push(row("Size", ...([["S", 13], ["M", 16], ["L", 22]] as const).map(([t, v]) => word(t, "size", v))));
      rows.push(swatches("fill", "Fill"));
      if (btn.setLink) {
        const list = h("datalist", { id: "tk-btn-to" });
        for (const [value, label] of a.targets()) list.append(h("option", { value, label }));
        const inp = h("input", { type: "text", class: "ts-link", placeholder: "https://…, a Tink or a thought", "aria-label": "Link: a web address, a Tink or a thought", list: "tk-btn-to", value: btn.link }) as HTMLInputElement;
        inp.addEventListener("change", () => btn.setLink!(inp.value.trim()));
        inp.addEventListener("keydown", (e) => e.key === "Enter" && (e.preventDefault(), inp.blur()));
        rows.push(row("Link", inp, list));
      }
    } else {
      const sz = cur.size ?? 14;
      const size = (n: number | undefined) => s.setTs(cleanTextStyle({ ...cur, size: n }));
      rows.push(row("Size",
        b("A−", false, () => size(clamp(sz - (sz > 24 ? 4 : 2), 10, 96)), "", "Smaller text"),
        b(`${Math.round(sz)}`, false, () => size(undefined), "ts-num", `Text size ${Math.round(sz)}: press for the usual size`),
        b("A+", false, () => size(clamp(sz + (sz >= 24 ? 4 : 2), 10, 96)), "", "Larger text")));
      rows.push(row("Align", ...([["left", "Left"], ["center", "Centre"], ["right", "Right"]] as const).map(([v, t]) => b(t, (cur.align ?? "left") === v, () => s.setTs(cleanTextStyle({ ...cur, align: v === "left" ? undefined : v }))))));
    }
  }
  styleSheet.replaceChildren(...rows);
  if (was >= 0) (styleSheet.querySelectorAll("button,input")[was] as HTMLElement | undefined)?.focus({ preventScroll: true });
}
