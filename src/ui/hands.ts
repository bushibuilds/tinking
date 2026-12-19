// Hands (CONTRACT 68), the page's side (site build, a thought edited together): this person's pointer goes to the
// others here (live-engine.ts sends it), and theirs are drawn over the board, moving smoothly, each with its @name.
// A Tink someone else is typing in has a thin outline with their initial. Nothing is kept: what is drawn is what the
// thought's object told this page since it opened, and it goes when they go.
// Calm with many: the five hands that moved last carry their names; the others are a bare dot. A hand outside the
// view waits at the edge, small. A hand that stops fades after 3 s. Reduced motion: no glide, no fade.
// Sent: at most every 80 ms, only when the pointer moved; nothing while still, when the tab is hidden (the hand goes),
// or when the switch is off ("tinking:hands" = "off" on this device; off: no hand is sent and none is seen).
import { h } from "./kit.js";
import { liveInfo } from "./live.js";

export interface HandsHost {
  viewport: HTMLElement;
  cam(): { x: number; y: number; zoom: number };
  /** The Tink this person is typing in, if any. */
  editing(): string | null;
  /** A Tink's place on the board. */
  card(id: string): { x: number; y: number; w?: number; h?: number } | null;
}
interface Hand { n: string; x: number; y: number; tx: number; ty: number; k: number; c: string | null; at: number; cAt: number; el: HTMLElement; box: HTMLElement | null }

const KEY = "tinking:hands";
const NAMED = 5;
const CSS = "#hands{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:6;color:#fff;mix-blend-mode:difference}" +
  ".hand{position:absolute;left:0;top:0;transition:opacity 1s;font:500 11px/1 var(--font-mono);white-space:nowrap}" +
  ".hand i{position:absolute;left:-1px;top:-1px;width:12px;height:16px;background:currentColor;clip-path:polygon(0 0,0 100%,30% 72%,58% 100%,72% 92%,46% 64%,100% 62%)}" +
  ".hand.k i{left:-9px;top:-9px;width:14px;height:14px;border:2px solid;border-radius:50%;background:none;clip-path:none}" +
  ".hand span{position:absolute;left:13px;top:15px}.hand.k span{left:10px;top:8px}" +
  ".hand.dot i,.hand.edge i{left:-3px;top:-3px;width:6px;height:6px;border:0;border-radius:50%;background:currentColor;clip-path:none}" +
  ".hand.dot span{display:none}.hand.edge span{left:6px;top:-4px}" +
  ".hand.still{opacity:0}.hand-in{position:absolute;left:0;top:0;border:1px solid;border-radius:6px;opacity:.6}" +
  ".hand-in b{position:absolute;left:-1px;top:-15px;font:500 10px/1 var(--font-mono)}" +
  "@media (prefers-reduced-motion:reduce){.hand{transition:none}}";

export function startHands(o: HandsHost): () => void {
  const api = liveInfo.hands;
  if (!api) return () => {};
  let on = true;
  try { on = localStorage.getItem(KEY) !== "off"; } catch { /* on */ }
  // Asked for now if the socket's hello came already (else at its hello: live-engine.ts).
  api.set(on);
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const style = h("style", { text: CSS });
  document.head.append(style);
  const layer = h("div", { id: "hands", "aria-hidden": "true" });
  o.viewport.append(layer);
  const all = new Map<unknown, Hand>();
  let raf = 0, last = 0, fadeT = 0;

  // ---- drawn
  function draw(): void {
    const z = o.cam(), W = o.viewport.clientWidth, H = o.viewport.clientHeight, now = Date.now();
    const order = [...all.values()].sort((a, b) => b.at - a.at);
    order.forEach((e, i) => {
      const sx = z.x + e.x * z.zoom, sy = z.y + e.y * z.zoom;
      const out = sx < 0 || sy < 0 || sx > W || sy > H;
      e.el.className = `hand${e.k ? " k" : ""}${out ? " edge" : ""}${i >= NAMED ? " dot" : ""}${now - e.at > 3000 ? " still" : ""}`;
      e.el.style.transform = `translate(${Math.min(W - 8, Math.max(4, sx)).toFixed(1)}px,${Math.min(H - 8, Math.max(4, sy)).toFixed(1)}px)`;
      const c = e.c && now - e.cAt < 4000 ? o.card(e.c) : null;
      if (!c) e.box?.remove(), (e.box = null);
      else {
        e.box ??= layer.appendChild(h("div", { class: "hand-in" }, h("b", { text: e.n.slice(0, 1).toUpperCase() })));
        e.box.style.transform = `translate(${(z.x + c.x * z.zoom - 3).toFixed(1)}px,${(z.y + c.y * z.zoom - 3).toFixed(1)}px)`;
        e.box.style.width = `${((c.w ?? 220) * z.zoom + 6).toFixed(1)}px`;
        e.box.style.height = `${((c.h ?? 80) * z.zoom + 6).toFixed(1)}px`;
      }
    });
    // Once nothing moves: drawn again when the next hand fades (no frames meanwhile).
    clearTimeout(fadeT);
    const next = Math.min(...order.map((e) => [e.at + 3000, e.c ? e.cAt + 4000 : Infinity].filter((t) => t > now)).flat());
    if (next < Infinity) fadeT = window.setTimeout(draw, next - now + 30);
  }
  function frame(t: number): void {
    raf = 0;
    const k = Math.min(1, ((t - last) / 1000 || 1 / 60) * 14);
    last = t;
    let more = false;
    for (const e of all.values()) {
      e.x += (e.tx - e.x) * k;
      e.y += (e.ty - e.y) * k;
      if (Math.abs(e.tx - e.x) + Math.abs(e.ty - e.y) > 0.5) more = true;
      else (e.x = e.tx), (e.y = e.ty);
    }
    draw();
    if (more) raf = requestAnimationFrame(frame);
  }
  function move(): void {
    if (still.matches) {
      for (const e of all.values()) (e.x = e.tx), (e.y = e.ty);
      return draw();
    }
    if (!raf) (last = performance.now()), (raf = requestAnimationFrame(frame));
  }

  // ---- heard
  api.take = (m) => {
    if (m.all) all.forEach((e) => (e.el.remove(), e.box?.remove())), all.clear();
    for (const g of m.g ?? []) {
      const e = all.get(g);
      if (e) e.el.remove(), e.box?.remove(), all.delete(g);
    }
    const now = Date.now();
    for (const r of (m.h ?? []) as [unknown, string, number, number, number, string | null][]) {
      const [id, n, x, y, k, c] = r;
      let e = all.get(id);
      if (!e) all.set(id, (e = { n, x, y, tx: x, ty: y, k, c, at: now, cAt: now, el: layer.appendChild(h("div", { class: "hand" }, h("i"), h("span", { text: `@${n}` }))), box: null }));
      Object.assign(e, { tx: x, ty: y, k, at: now }, c ? { c, cAt: now } : e.c && now - e.cAt > 1500 ? { c: null } : {});
    }
    move();
  };

  // ---- sent
  let px = NaN, py = NaN, pk = 0, sentAt = 0, sent = "", timer = 0;
  const send = () => {
    timer = 0;
    if (!api.on || document.hidden || Number.isNaN(px)) return;
    const c = o.editing(), key = `${Math.round(px)},${Math.round(py)},${pk},${c}`;
    // The same place again: only to say, every 2 s, that the Tink is still being typed in.
    if (key === sent && !(c && Date.now() - sentAt > 2000)) return;
    sent = key;
    sentAt = Date.now();
    api.send({ x: Math.round(px), y: Math.round(py), ...(pk ? { k: 1 } : {}), ...(c ? { c } : {}) });
  };
  const soon = () => void (timer ||= window.setTimeout(send, 80));
  const at = (e: PointerEvent) => {
    if (!api.on || (e.pointerType === "touch" && e.type === "pointermove" && !e.isPrimary)) return;
    const z = o.cam(), r = o.viewport.getBoundingClientRect();
    px = (e.clientX - r.left - z.x) / z.zoom;
    py = (e.clientY - r.top - z.y) / z.zoom;
    pk = e.pointerType === "touch" ? 1 : 0;
    soon();
  };
  o.viewport.addEventListener("pointermove", at, { passive: true });
  o.viewport.addEventListener("pointerdown", at, { passive: true });
  // Typing: the hand says which Tink (the pointer may be still meanwhile).
  document.addEventListener("input", () => void (o.editing() && soon()), true);
  const off = () => {
    if (Number.isNaN(px)) return;
    px = py = NaN;
    sent = "";
    api.send({ off: 1 });
  };
  o.viewport.addEventListener("pointerleave", (e) => void (e.pointerType === "mouse" && off()));
  document.addEventListener("visibilitychange", () => void (document.hidden && off()));

  // The switch (the thought's menu): off, nothing is sent and nothing seen.
  const set = api.set.bind(api);
  api.set = (v) => {
    try { if (v) localStorage.removeItem(KEY); else localStorage.setItem(KEY, "off"); } catch { /* this tab only */ }
    off();
    set(v);
  };
  return () => void (all.size && draw());
}
