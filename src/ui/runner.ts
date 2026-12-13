// The runner on the local app's page: "Run my cloud Fields on this computer" with its switch, and the
// list "Waiting for your yes". Built on its own into dist/runner.js (scripts/build.mjs), served by
// `tinking web` at /runner.js and loaded by publish.js (so only once signed in): the page itself carries
// none of it. It talks only to this computer's own doors (/api/runner, /api/runner/answer), which answer
// only this page: nothing on tinking.app can press Yes. Every word from a Field is shown as text.

import { HIDDEN_LINE, hasHiddenChars, visibleText } from "../engine/visible.js";

interface Pending {
  signature: string;
  handle: string;
  field: string;
  title: string;
  tinkId: string;
  kind: "shell" | "agent";
  text: string;
  writtenBy: string;
  command?: string;
  input?: { preview: string; length: number; more: boolean };
  runsWith?: { harness: string; model: string; effort: string | null };
}
interface State {
  signedIn: boolean;
  on: boolean;
  name: string;
  connected: boolean;
  error: string | null;
  elsewhere: number | null;
  pending: Pending[];
}

const CSS = `
.tkr{position:fixed;left:12px;bottom:12px;z-index:60;max-width:min(440px,calc(100vw - 24px));font:13px/1.4 var(--font-sans,system-ui);color:var(--text-primary,#222)}
.tkr-pill{display:flex;align-items:center;gap:8px;padding:6px 10px;border:1px solid var(--border,#ccc);border-radius:999px;background:var(--surface,#fff);cursor:pointer}
.tkr-dot{width:8px;height:8px;border-radius:50%;background:#aaa}
.tkr-dot.on{background:#2e9d5b}
.tkr-panel{margin-top:6px;padding:12px;border:1px solid var(--border,#ccc);border-radius:10px;background:var(--surface,#fff);max-height:70vh;overflow:auto;box-shadow:0 6px 24px rgba(0,0,0,.12)}
.tkr-row{display:flex;align-items:center;justify-content:space-between;gap:10px}
.tkr-small{margin:6px 0 0;color:var(--text-muted,#666);font-size:12px}
.tkr-h{margin:12px 0 6px;font-weight:650}
.tkr-item{border-top:1px solid var(--border,#ddd);padding:8px 0}
.tkr-pre{margin:6px 0;padding:8px;white-space:pre-wrap;word-break:break-word;background:var(--surface-2,#f4f4f2);border-radius:6px;font:12px/1.4 ui-monospace,Menlo,monospace;max-height:180px;overflow:auto}
.tkr-btns{display:flex;flex-wrap:wrap;gap:6px}
.tkr-btns button{font:inherit;padding:4px 10px;border-radius:6px;border:1px solid var(--border,#ccc);background:var(--surface,#fff);cursor:pointer}
.tkr-warn{margin:6px 0;color:var(--danger,#b42318);font-weight:600}
.tkr-btns button.y{background:var(--accent,#2e6fd8);color:#fff;border-color:transparent}`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

let state: State | null = null;
let open = false;
const root = el("div", "tkr");

async function call(path: string, body?: unknown): Promise<void> {
  try {
    const res = await fetch(path, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = (await res.json()) as State & { error?: string };
    if (!res.ok) throw new Error(j.error || "That did not work.");
    state = j;
  } catch (e) {
    if (state) state.error = e instanceof Error ? e.message : String(e);
  }
  draw();
}

function draw(): void {
  root.replaceChildren();
  const s = state;
  if (!s || !s.signedIn) return;
  const waiting = s.pending.length;
  const pill = el("button", "tkr-pill");
  pill.type = "button";
  pill.append(el("span", `tkr-dot${s.on && s.connected ? " on" : ""}`), el("span", "", waiting ? `Waiting for your yes (${waiting})` : s.on ? `Runs my cloud Fields` : "Run my cloud Fields here"));
  pill.addEventListener("click", () => ((open = !open), draw()));
  root.append(pill);
  if (!open && !waiting) return;
  const panel = el("div", "tkr-panel");
  const row = el("label", "tkr-row");
  const sw = el("input");
  sw.type = "checkbox";
  sw.setAttribute("role", "switch");
  sw.checked = s.on;
  sw.addEventListener("change", () => void call("/api/runner", { on: sw.checked }));
  row.append(el("span", "", "Run my cloud Fields on this computer"), sw);
  panel.append(row);
  panel.append(el("p", "tkr-small", s.on
    ? s.connected ? `On as ${s.name}. Only what you say yes to here runs.` : s.elsewhere ? `On: running in another Tinking on this computer.` : s.error || "Connecting…"
    : "Off. Turned on, your Fields at tinking.app can ask this computer to run their /ai and /sh Tinks; each asks you here first."));
  if (waiting) {
    panel.append(el("div", "tkr-h", "Waiting for your yes"));
    for (const p of s.pending) {
      // Every character as it is: controls and hidden marks shown as \x.. and \u{..}.
      const v = visibleText;
      const item = el("div", "tkr-item");
      item.append(el("div", "", `${v(p.title)} · The Field says it was written by ${v(p.writtenBy)}`));
      if ([p.text, p.command ?? "", p.input?.preview ?? "", p.title].some(hasHiddenChars)) item.append(el("div", "tkr-warn", HIDDEN_LINE));
      if (p.command !== undefined) {
        item.append(el("div", "tkr-small", "This command runs on this computer:"), el("pre", "tkr-pre", v(p.command)));
      }
      if (p.input) {
        item.append(
          el("div", "tkr-small", `This command reads input. A yes covers this exact input (${p.input.length.toLocaleString("en-US")} characters${p.input.more ? `, the first ${p.input.preview.length.toLocaleString("en-US")} shown; more not shown` : ""}):`),
          el("pre", "tkr-pre", v(p.input.preview)),
        );
      }
      if (p.runsWith) item.append(el("div", "tkr-small", `Runs with: ${[p.runsWith.harness, p.runsWith.model, p.runsWith.effort ?? "default effort"].map(v).join(", ")}`));
      item.append(el("pre", "tkr-pre", v(p.text)));
      const btns = el("div", "tkr-btns");
      const b = (label: string, answer: string, cls = "") => {
        const x = el("button", cls, label);
        x.type = "button";
        x.addEventListener("click", () => void call("/api/runner/answer", { id: p.signature, answer }));
        btns.append(x);
      };
      b("Yes once", "once", "y");
      b(p.input ? "Always for this Tink as written, with this input" : "Always for this Tink as written", "always");
      b("No", "no");
      item.append(btns);
      panel.append(item);
    }
  }
  root.append(panel);
}

export function registerRunner(): void {
  if (document.getElementById("tkr-css")) return;
  const style = el("style");
  style.id = "tkr-css";
  style.textContent = CSS.replace(/\n/g, "");
  document.head.append(style);
  document.body.append(root);
  // Every 3 s while it is on or the panel is open; off and closed, every 30 s (nothing runs, little to show).
  let quiet = 0;
  const tick = (): void => {
    const busy = open || Boolean(state && state.on);
    if (document.visibilityState === "visible" && (busy || ++quiet % 10 === 0)) void call("/api/runner");
    window.setTimeout(tick, 3000);
  };
  void call("/api/runner");
  window.setTimeout(tick, 3000);
}
