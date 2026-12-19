// The runner on the local app's page: "Run my cloud Tinks on this computer" with its switch, and the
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
  kind: "shell" | "agent" | "trust";
  text: string;
  writtenBy: string;
  command?: string;
  input?: { preview: string; length: number; more: boolean };
  inputBy?: string[];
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
  handle: string | null;
  trustSaid: string[];
  trust: unknown[];
  log: Array<{ at: string; field: string; title: string; tink: string; line: string; by: string; status: string }>;
}

/** The one honest line, as the command line prints it (src/cli/runner.ts trustLine). */
const trustLine = (sh: boolean) => `Anyone who gets into your tinking.app account will be able to run AI Tinks${sh ? " and commands" : ""} on this computer without asking.`;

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
    if (state) state.error = e instanceof Error && e.name === "Error" ? e.message : "That did not work. Try again.";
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
  pill.append(el("span", `tkr-dot${s.on && s.connected ? " on" : ""}`), el("span", "", waiting ? `Waiting for your yes (${waiting})` : s.on ? `Runs my cloud Tinks` : "Run my cloud Tinks here"));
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
  row.append(el("span", "", "Run my cloud Tinks on this computer"), sw);
  panel.append(row);
  panel.append(el("p", "tkr-small", s.on
    ? s.connected ? `On as ${s.name}. Only what you say yes to here runs.` : s.elsewhere ? `On: running in another Tinking on this computer.` : s.error || "Connecting…"
    : "Off. Turned on, your thoughts at tinking.app can ask this computer to run their /ai and /sh Tinks; each asks you here first."));
  if (waiting) {
    panel.append(el("div", "tkr-h", "Waiting for your yes"));
    for (const p of s.pending) {
      // Every character as it is: controls and hidden marks shown as \x.. and \u{..}.
      const v = visibleText;
      if (p.kind === "trust") {
        panel.append(trustAsked(p));
        continue;
      }
      const item = el("div", "tkr-item");
      item.append(el("div", "", `${v(p.title)} · It says it was written by ${v(p.writtenBy)}`));
      if ([p.text, p.command ?? "", p.input?.preview ?? "", p.title].some(hasHiddenChars)) item.append(el("div", "tkr-warn", HIDDEN_LINE));
      if (p.command !== undefined) {
        item.append(el("div", "tkr-small", "This command runs on this computer:"), el("pre", "tkr-pre", v(p.command)));
      }
      if (p.input) {
        item.append(
          el("div", "tkr-small", `This command reads input. A yes covers this exact input (${p.input.length.toLocaleString("en-US")} characters${p.input.more ? `, the first ${p.input.preview.length.toLocaleString("en-US")} shown; more not shown` : ""}):`),
          ...(p.inputBy?.length ? [el("div", "tkr-warn", `Input written by ${p.inputBy.map(v).join(", ")}: not your own words.`)] : []),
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
  panel.append(trustPart(s));
  if (s.log?.length) {
    panel.append(el("div", "tkr-h", "What ran here"));
    const by = (b: string) => (b === "trust" ? "without asking" : b === "always" ? "always-yes" : "yes");
    panel.append(el("pre", "tkr-pre", s.log.slice().reverse().map((e) => visibleText(`${e.at.slice(0, 16).replace("T", " ")} ${e.title} · ${e.line.slice(0, 60)} · ${by(e.by)}: ${e.status}`)).join("\n")));
  }
  root.append(panel);
}

/** The switches of trust: which Field (or all), commands too, how long; the honest line; the press is the yes. */
function trustControls(field: string | null, onDone?: () => void): HTMLElement {
  const box = el("div");
  const where = el("input");
  where.placeholder = state?.handle ? `${state.handle}/<thought id> or its link` : "its address";
  where.className = "tkr-small";
  if (field) where.value = field;
  const all = el("input");
  all.type = "checkbox";
  const sh = el("input");
  sh.type = "checkbox";
  const len = el("select");
  for (const [t, v] of [["until I take it back", ""], ["for 1 hour", "1"], ["for 8 hours", "8"], ["for 24 hours", "24"]]) {
    const o = el("option", "", t);
    o.value = v!;
    len.append(o);
  }
  const line = el("p", "tkr-warn", trustLine(false));
  sh.addEventListener("change", () => (line.textContent = trustLine(sh.checked)));
  const lab = (x: HTMLElement, t: string) => {
    const l = el("label", "tkr-row");
    l.append(el("span", "", t), x);
    return l;
  };
  if (!field) box.append(where, lab(all, "Every thought of mine"));
  box.append(lab(sh, "Commands (/sh) too"), lab(len, "How long"), line);
  const btns = el("div", "tkr-btns");
  const go = el("button", "y", "Run without asking");
  go.type = "button";
  go.addEventListener("click", () => {
    void call("/api/runner/trust", { ...(all.checked ? { all: true } : { field: where.value.trim() }), sh: sh.checked, hours: len.value ? Number(len.value) : null, said: "yes" });
    onDone?.();
  });
  btns.append(go);
  box.append(btns);
  return box;
}

/** A trust request from the website: shown, answered only here. */
function trustAsked(p: Pending): HTMLElement {
  const v = visibleText;
  const item = el("div", "tkr-item");
  item.append(el("div", "", `Trust asked for: ${v(p.title)} (${v(p.handle)}/${v(p.field)}). From the website, by its owner's session.`));
  item.append(trustControls(`${p.handle}/${p.field}`));
  const no = el("button", "", "No");
  no.type = "button";
  no.addEventListener("click", () => void call("/api/runner/answer", { id: p.signature, answer: "no" }));
  item.append(no);
  return item;
}

let trustOpen = false;
function trustPart(s: State): HTMLElement {
  const part = el("div");
  part.append(el("div", "tkr-h", "Run without asking"));
  for (const l of s.trustSaid ?? []) part.append(el("p", "tkr-small", visibleText(l)));
  const btns = el("div", "tkr-btns");
  const more = el("button", "", trustOpen ? "Close" : "Trust a thought…");
  more.type = "button";
  more.addEventListener("click", () => ((trustOpen = !trustOpen), draw()));
  btns.append(more);
  if (s.trust?.length) {
    const off = el("button", "", "Take it all back");
    off.type = "button";
    off.addEventListener("click", () => void call("/api/runner/trust", { off: true }));
    btns.append(off);
  }
  part.append(btns);
  if (trustOpen) part.append(trustControls(null, () => (trustOpen = false)));
  return part;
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
