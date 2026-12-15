// A small picture of a Field: shapes only, no text, no external references. Pure: no Node, no DOM.
// Nothing from the Field reaches the markup except numbers and fixed colours.
import type { PublishedField } from "./published.js";
import { cleanBoxBorder, cleanTextStyle, parseButton } from "../types.js";

/** The app's light card colours (template.html, --wash-*). */
const FILL: Record<string, string> = {
  paper: "#ffffff",
  sky: "#e8f2ff",
  butter: "#fff7d6",
  sage: "#e6f6ec",
  peach: "#ffeae3",
  lavender: "#f0ebff",
};
/** The app's light box edges (template.html, --wash-*-border); paper is the ink, faint. */
const EDGE: Record<string, string> = {
  paper: "rgba(30,30,28,.3)",
  sky: "#2563eb",
  butter: "#b4820f",
  sage: "#15803d",
  peach: "#c25526",
  lavender: "#6d28d9",
};
const PICTURE_FILL = "#d6d5cf";
const CODE_FILL = "#1e1e1c";
const INK_DEFAULT = "#1e1e1c";

const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
/** A number for markup: one decimal, no trailing ".0". */
const f = (v: number) => {
  const r = Math.round(v * 10) / 10;
  return Object.is(r, -0) ? "0" : String(r);
};
const fillOf = (c: unknown) => (typeof c === "string" && Object.prototype.hasOwnProperty.call(FILL, c) ? FILL[c]! : FILL.paper!);

const URL_IN_TEXT = /https?:\/\/\S+/g;

function isCode(text: string): boolean {
  const first = text.trimStart().split("\n", 1)[0] ?? "";
  return first.startsWith("```") || /^\/(code|snippet)(\s|$)/i.test(first);
}

/** A Tink that is only a picture: an image on it, and no words of its own besides links and file names. */
function isPicture(card: PublishedField["cards"][number]): boolean {
  const m = card.meta;
  const images = (m?.attachments ?? []).filter((a) => a?.kind === "image");
  const imageLinks = Object.values(m?.unfurls ?? {}).filter((u) => u?.kind === "image");
  if (!images.length && !imageLinks.length) return false;
  let rest = String(card.text ?? "").replace(URL_IN_TEXT, "");
  for (const a of images) if (typeof a.name === "string" && a.name) rest = rest.split(a.name).join("");
  return rest.replace(/[\s[\]()!:]/g, "") === "";
}

/** A picture of the board, default 800×600, transparent, fitted to the content with a 6% margin. */
export function fieldPictureSvg(p: PublishedField, opts: { width?: number; height?: number } = {}): string {
  const W = fin(opts.width) ? Math.round(Math.min(4000, Math.max(16, opts.width))) : 800;
  const H = fin(opts.height) ? Math.round(Math.min(4000, Math.max(16, opts.height))) : 600;
  const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;

  const cards = (Array.isArray(p?.cards) ? p.cards : []).filter((c) => c && fin(c.x) && fin(c.y) && fin(c.w) && fin(c.h) && c.w > 0 && c.h > 0);
  const boxes = (Array.isArray(p?.boxes) ? p.boxes : []).filter((b) => b && fin(b.x) && fin(b.y) && fin(b.w) && fin(b.h) && b.w > 0 && b.h > 0);
  const strokes = (Array.isArray(p?.strokes) ? p.strokes : []).filter((s) => s && Array.isArray(s.pts) && s.pts.length >= 2);

  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (x: number, y: number, w = 0, h = 0) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x + w);
    y1 = Math.max(y1, y + h);
  };
  for (const c of cards) grow(c.x, c.y, c.w, c.h);
  for (const b of boxes) grow(b.x, b.y, b.w, b.h);
  for (const s of strokes) {
    for (let i = 0; i + 1 < s.pts.length; i += 2) if (fin(s.pts[i]) && fin(s.pts[i + 1])) grow(s.pts[i]!, s.pts[i + 1]!);
  }
  if (!(x1 >= x0 && y1 >= y0)) return `${open}</svg>`;

  const mx = W * 0.06, my = H * 0.06;
  const bw = Math.max(1, x1 - x0), bh = Math.max(1, y1 - y0);
  const k = Math.min((W - 2 * mx) / bw, (H - 2 * my) / bh);
  const ox = (W - bw * k) / 2 - x0 * k;
  const oy = (H - bh * k) / 2 - y0 * k;
  const X = (v: number) => f(ox + v * k);
  const Y = (v: number) => f(oy + v * k);
  const rect = (x: number, y: number, w: number, h: number, extra = "") =>
    `<rect x="${X(x)}" y="${Y(y)}" width="${f(Math.max(0.5, w * k))}" height="${f(Math.max(0.5, h * k))}"${extra}/>`;

  const parts: string[] = [open];
  const bg = p?.backdrop?.color;
  if (typeof bg === "string" && /^#[0-9a-f]{6}$/.test(bg)) {
    parts.push(`<rect width="${W}" height="${H}" fill="${bg}"/>`);
  }

  // Boxes: a frame in their colour, styled as on the Field (cleanBoxBorder's values only).
  for (const b of boxes) {
    const st = cleanBoxBorder(b.border) ?? {};
    const c = typeof b.color === "string" && Object.prototype.hasOwnProperty.call(EDGE, b.color) ? b.color : "paper";
    const sw = st.weight === "thick" ? 2 : st.weight === "medium" ? 1.5 : 1;
    const dash = st.line === "dashed" ? ` stroke-dasharray="${sw * 4} ${sw * 3}"` : st.line === "dotted" ? ` stroke-dasharray="${sw} ${sw * 2}"` : "";
    const stroke = st.line === "none" ? ` stroke="none"` : ` stroke="${EDGE[c]}" stroke-width="${sw}"${dash}`;
    const fill = st.fill === "soft" ? ` fill="${fillOf(c)}" fill-opacity=".6"` : ` fill="none"`;
    const rx = st.corners === "square" ? "" : ` rx="${f(Math.min(14 * k, (b.w * k) / 2, (b.h * k) / 2))}"`;
    parts.push(rect(b.x, b.y, b.w, b.h, `${fill}${stroke}${rx}`));
  }

  // Wires, centre to centre, one path.
  const centre = new Map<string, [number, number]>();
  for (const b of boxes) centre.set(b.id, [b.x + b.w / 2, b.y + b.h / 2]);
  for (const c of cards) centre.set(c.id, [c.x + c.w / 2, c.y + c.h / 2]);
  let d = "";
  for (const w of Array.isArray(p?.wires) ? p.wires : []) {
    const a = centre.get(w?.fromId), b = centre.get(w?.toId);
    if (!a || !b) continue;
    d += `M${X(a[0])} ${Y(a[1])}L${X(b[0])} ${Y(b[1])}`;
  }
  if (d) parts.push(`<path d="${d}" fill="none" stroke="#8b8b85" stroke-width="1.5"/>`);

  // Tinks, grouped by fill; then the bars for their first lines.
  const cardGroups = new Map<string, string[]>();
  let bars = "";
  let heads = "";
  let looks = "";
  for (const c of cards) {
    const text = typeof c.text === "string" ? c.text : "";
    const ts = cleanTextStyle(c.meta?.textStyle);
    // A button: its shape in its fill (validated #rrggbb only).
    if (parseButton(text)) {
      const r = ts?.shape === "square" ? 0 : ts?.shape === "rounded" ? 6 * k : ts?.shape === "circle" ? Math.min(c.w, c.h) * k : (c.h * k) / 2;
      looks += rect(c.x, c.y, c.w, c.h, ` rx="${f(Math.min(r, (c.w * k) / 2, (c.h * k) / 2))}" fill="${ts?.fill ?? INK_DEFAULT}"`);
      continue;
    }
    // Words on a pill (solid or see-through): their bars in the pill's colour.
    const pill = ts?.bg === "solid" || ts?.bg === "soft" ? ts.fill ?? ts.color ?? INK_DEFAULT : null;
    const special = isPicture(c) ? PICTURE_FILL : isCode(text) ? CODE_FILL : null;
    const fill = special ?? fillOf(c.color);
    const pw = c.w * k, ph = c.h * k;
    const r = f(Math.min(6, pw / 2, ph / 2));
    const g = cardGroups.get(fill) ?? [];
    g.push(rect(c.x, c.y, c.w, c.h, ` rx="${r}"`));
    cardGroups.set(fill, g);
    if (special) continue;

    // Up to four bars, as many as fit, widths following the first lines' lengths.
    const pad = Math.min(8, pw * 0.12, ph * 0.18);
    const innerW = pw - 2 * pad;
    if (innerW < 3) continue;
    const charsPerLine = Math.max(1, (c.w - 24) / 7.2);
    let top = oy + c.y * k + pad;
    const bottom = oy + (c.y + c.h) * k - pad;
    const lines = text.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 4);
    for (const line of lines) {
      const head = /^# /.test(line);
      const bh2 = head ? 8 : 5;
      if (top + bh2 > bottom) break;
      const len = (head ? line.slice(2) : line).length;
      const bwid = Math.max(3, innerW * Math.min(1, len / charsPerLine));
      const seg = `M${f(ox + c.x * k + pad)} ${f(top)}h${f(bwid)}v${bh2}h${f(-bwid)}z`;
      if (pill) looks += `<path d="${seg}" fill="${pill}"${ts!.bg === "soft" ? ` fill-opacity=".55"` : ""}/>`;
      else if (head) heads += seg;
      else bars += seg;
      top += bh2 + 9;
    }
  }
  for (const [fill, rs] of cardGroups) {
    parts.push(`<g fill="${fill}" stroke="rgba(0,0,0,.28)" stroke-width="1">${rs.join("")}</g>`);
  }
  if (bars) parts.push(`<path d="${bars}" fill="rgba(0,0,0,.16)"/>`);
  if (heads) parts.push(`<path d="${heads}" fill="rgba(0,0,0,.55)"/>`);
  if (looks) parts.push(looks);

  // Ink, in its own colour and width.
  for (const s of strokes) {
    let pts = "";
    for (let i = 0; i + 1 < s.pts.length; i += 2) {
      if (fin(s.pts[i]) && fin(s.pts[i + 1])) pts += `${pts ? " " : ""}${X(s.pts[i]!)},${Y(s.pts[i + 1]!)}`;
    }
    if (!pts) continue;
    const color = typeof s.c === "string" && /^#[0-9a-f]{6}$/.test(s.c) ? s.c : INK_DEFAULT;
    const width = f(Math.max(0.5, (fin(s.w) ? s.w : 2) * k));
    parts.push(`<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  parts.push("</svg>");
  return parts.join("");
}
