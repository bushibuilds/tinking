// The runner: this computer runs the /ai, /chat, /claude, /codex, /agy and /sh Tinks of the account's
// cloud Fields at tinking.app, and this computer, never the service, decides what runs.
//
// It connects outward only (no door is opened here): GET /api/runner/fields to learn which Fields have a
// run asked for, then one WebSocket per such Field (GET /api/live/:h/:id/runner, at most 20), with a
// runner token (tr_…) kept in runner.json. The service never sends a command: it says a Tink's id was
// asked to run; the runner reads the Field itself, decides with src/engine/runner-gate.ts (the account's
// own Field, the Tink runs as the owner's by the engine's own trust, and this computer said yes to its
// run signature), and only then runs it, in a fresh folder under <data>/runner/<field>/, with the
// engine's own shell and harness code. It sends back only the Tink's output and the new Tinks of an
// answer; the service stores those as an agent's (never the owner's own words).
//
// runner.json (mode 0600, in the data folder): { on, name, token, tokenId, yes, fieldAi, no, pending }.
// The yes list is never sent anywhere. Nothing on tinking.app can add to it: only this file, the CLI
// (`tinking runner yes <id>`) and the local page's doors (which answer only this computer's own page).
//
// Socket messages (JSON), runner -> object:
//   { t: "hi" }                                   first; answered { t: "hi", role: "runner", handle, field, rev }
//   { t: "get", id }                              the Field now: { t: "doc", id, rev, doc }
//   { t: "claim", tinkId, sig }                   take an asked run (sig: the text's base as read): { t: "claim", tinkId, ok, why? }
//   { t: "wait", tinkId }                         the Tink waits for a yes on this computer (pages say so)
//   { t: "beat", tinkId }                         every 15 s while it runs (a claim with no beat for 60 s fails)
//   { t: "done", tinkId, out, adds }              the output, and an answer's new Tinks: { t: "ok", tinkId } or { t: "no", tinkId, why }
//   { t: "fail", tinkId, why }                    did not run, or did not finish, in one plain line
// object -> runner: also { t: "runs", runs: [{ tinkId, sig, askedAt, s }] } whenever the asks change, and { t: "bye", why }.
import { randomBytes } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore } from "../engine/runtime.js";
import { execShellCommand } from "../engine/runtime.js";
import { DispatchSupervisor, collectFlowInputForCard } from "../engine/supervisor.js";
import { parseCard } from "../engine/parser.js";
import { sha256 } from "../engine/hash.js";
import { decideRun, fieldKey, textBase, type RunnerPendingInfo, type RunnerYesList } from "../engine/runner-gate.js";
import type { Card, FieldDocument } from "../types.js";
import { cloudJson, readCloud } from "./cloud.js";

export const RUNNER_LIMITS = {
  sockets: 20,
  runsAtOnce: 4,
  pollMs: 3000,
  beatMs: 15_000,
  outputChars: 60_000,
  adds: 60,
  messageBytes: 900_000,
};
export const RUNNER_SAY = {
  off: "The runner is off. Turn it on: tinking runner on",
  saidNo: (name: string) => `Not run: someone said no on ${name}.`,
  cut: (n: number) => `\n(cut: the output was longer than ${n.toLocaleString("en-US")} characters)`,
  ended: "This computer's runner token has ended (revoked, a new password, or Sign out everywhere). Turn the runner on again: tinking runner on",
  notSignedIn: "Sign in first: tinking login",
  busy: (pid: number) => `Another runner on this computer is running already (pid ${pid}).`,
  drawing: "(A drawing was here: drawings stay on the computer that ran this.)",
};

// ---------------------------------------------------------------------------------------------
// The file

export interface PendingEntry extends RunnerPendingInfo {
  /** Short id to answer it by: the first 8 characters of the signature. */
  id: string;
  at: string;
}
export interface RunnerFile extends RunnerYesList {
  on: boolean;
  /** This computer's name, as the account's page lists it. */
  name: string;
  token?: string;
  tokenId?: string;
  /** Signatures a person said no to: the next request with it fails, once. */
  no: Record<string, string>;
  pending: PendingEntry[];
}

export const runnerPath = (dataDir: string) => path.join(dataDir, "runner.json");

export function computerName(): string {
  const n = os.hostname().replace(/\.local$/i, "").replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  return (n || "this computer").slice(0, 60);
}

export function readRunner(dataDir: string): RunnerFile {
  let j: Record<string, unknown> = {};
  try {
    const v = JSON.parse(fs.readFileSync(runnerPath(dataDir), "utf8"));
    if (v && typeof v === "object" && !Array.isArray(v)) j = v;
  } catch {
    // none yet
  }
  const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, never>) : {});
  return {
    on: j.on === true,
    name: typeof j.name === "string" && j.name ? j.name : computerName(),
    ...(typeof j.token === "string" && /^tr_[0-9a-f]{64}$/.test(j.token) ? { token: j.token } : {}),
    ...(typeof j.tokenId === "string" ? { tokenId: j.tokenId } : {}),
    yes: obj(j.yes),
    fieldAi: obj(j.fieldAi),
    no: obj(j.no),
    pending: Array.isArray(j.pending) ? (j.pending as PendingEntry[]).filter((p) => p && typeof p.id === "string" && typeof p.signature === "string") : [],
  };
}

export function writeRunner(dataDir: string, f: RunnerFile): void {
  const file = runnerPath(dataDir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(f, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, file);
  fs.chmodSync(file, 0o600);
}

/** Read, change, write: the one way the file changes. */
export function updateRunner(dataDir: string, fn: (f: RunnerFile) => void): RunnerFile {
  const f = readRunner(dataDir);
  fn(f);
  writeRunner(dataDir, f);
  return f;
}

export type RunnerAnswer = "once" | "always" | "field" | "no";

/** A person's answer to one waiting Tink (the CLI and the local page): true when there was one by that id. */
export function answerPending(dataDir: string, id: string, answer: RunnerAnswer): boolean {
  let found = false;
  updateRunner(dataDir, (f) => {
    const p = f.pending.find((x) => x.id === id);
    if (!p) return;
    found = true;
    const at = new Date().toISOString();
    if (answer === "no") f.no[p.signature] = at;
    else if (answer === "field") {
      // Every AI Tink of that Field, as the owner's only; never a command.
      if (p.kind === "shell") f.yes[p.signature] = { kind: "once", at };
      else f.fieldAi[fieldKey(p.handle, p.field)] = true;
    } else f.yes[p.signature] = { kind: answer, at };
    f.pending = f.pending.filter((x) => x.signature !== p.signature);
  });
  return found;
}

// ---------------------------------------------------------------------------------------------
// Switching on and off

/** On: a runner token for this computer (made once, kept here), and the switch. */
export async function runnerOn(dataDir: string): Promise<RunnerFile> {
  const cloud = readCloud(dataDir);
  if (!cloud) throw new Error(RUNNER_SAY.notSignedIn);
  let f = readRunner(dataDir);
  if (!f.token) {
    const { json } = await cloudJson(dataDir, "/api/runner/token", "POST", { name: f.name });
    if (typeof json.token !== "string" || !/^tr_[0-9a-f]{64}$/.test(json.token)) throw new Error("The service did not give this computer a runner token.");
    const token = json.token, tokenId = typeof json.id === "string" ? json.id : undefined;
    f = updateRunner(dataDir, (x) => {
      x.token = token;
      if (tokenId) x.tokenId = tokenId;
    });
  }
  return updateRunner(dataDir, (x) => {
    x.on = true;
  });
}

/** Off: the switch, and the token is ended at the service (best effort) and forgotten here. */
export async function runnerOff(dataDir: string): Promise<RunnerFile & { revoked: boolean }> {
  const f = readRunner(dataDir);
  let revoked = !f.token;
  if (f.tokenId && readCloud(dataDir)) {
    try {
      await cloudJson(dataDir, "/api/runner/tokens/revoke", "POST", { id: f.tokenId });
      revoked = true;
    } catch {
      // Forgotten here anyway: it can be removed on the account's page under Computers.
    }
  }
  const after = updateRunner(dataDir, (x) => {
    x.on = false;
    delete x.token;
    delete x.tokenId;
  });
  return { ...after, revoked };
}

// ---------------------------------------------------------------------------------------------
// Running

/** A socket as the runner uses it (Node's WebSocket, or a test's stand-in). */
export interface RunnerSocket {
  send(data: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
}
export interface RunnerDeps {
  connect: (url: string, headers: Record<string, string>) => RunnerSocket;
  getJson: (url: string, headers: Record<string, string>) => Promise<{ status: number; json: Record<string, unknown> | null }>;
}

const nodeDeps: RunnerDeps = {
  connect: (url, headers) => {
    const W = (globalThis as unknown as { WebSocket: new (u: string, o: unknown) => RunnerSocket }).WebSocket;
    return new W(url, { headers });
  },
  getJson: async (url, headers) => {
    const res = await fetch(url, { headers, redirect: "manual", signal: AbortSignal.timeout(20_000) });
    let json: Record<string, unknown> | null = null;
    try {
      json = (await res.json()) as Record<string, unknown>;
    } catch {
      json = null;
    }
    return { status: res.status, json };
  },
};

interface Ask {
  tinkId: string;
  sig?: string;
  askedAt?: number;
  s?: string;
}
interface FieldConn {
  field: string;
  ws: RunnerSocket;
  open: boolean;
  asks: Ask[];
  busy: Set<string>;
  waits: Map<string, (m: Record<string, unknown>) => void>;
  n: number;
  lastSeen: number;
}

export interface RunnerHandle {
  stop(): void;
  status(): { connected: boolean; fields: string[]; running: number; error: string | null };
  /** Look at every waiting ask again now (after a yes). */
  poke(): void;
}

export interface RunnerOptions {
  dataDir: string;
  log?: (line: string) => void;
  deps?: RunnerDeps;
  /** Tests: the poll interval. */
  pollMs?: number;
}

/** The output of a run, as the service may store it on the Tink: only these, cut to size. */
export interface RunOut {
  status: "ran" | "error";
  lastOutput: unknown;
  lastError: string | null;
  lastRunAt: string;
  meta: Record<string, unknown>;
}
export interface RunAdds {
  cards: Array<Record<string, unknown>>;
  boxes: Array<Record<string, unknown>>;
  wires: Array<Record<string, unknown>>;
}

const META_BACK = ["shell", "receipt", "outputOrigin", "notice", "answerOnField", "toolsNoticeShown", "lastInputSignature", "chatMessages"];

function cut(v: unknown): unknown {
  if (typeof v === "string" && v.length > RUNNER_LIMITS.outputChars) return v.slice(0, RUNNER_LIMITS.outputChars) + RUNNER_SAY.cut(RUNNER_LIMITS.outputChars);
  return v;
}

/** The Tink's output fields after a run, as sent back (sessions stay on this computer). */
export function outOf(card: Card): RunOut {
  const meta: Record<string, unknown> = {};
  for (const k of META_BACK) if (card.meta && (card.meta as Record<string, unknown>)[k] !== undefined) meta[k] = (card.meta as Record<string, unknown>)[k];
  if (meta.shell && typeof meta.shell === "object") {
    const sh = meta.shell as Record<string, unknown>;
    // Where it ran on this computer is not the Field's business.
    meta.shell = { ...sh, stdout: cut(sh.stdout), stderr: cut(sh.stderr), cwd: "." };
  }
  if (meta.receipt && typeof meta.receipt === "object") {
    const { sessionId: _s, ...r } = meta.receipt as Record<string, unknown>;
    meta.receipt = r;
  }
  let lastOutput = cut(card.lastOutput);
  if (typeof lastOutput !== "string" && lastOutput !== null && lastOutput !== undefined) {
    const s = JSON.stringify(lastOutput);
    if (s.length > RUNNER_LIMITS.outputChars) lastOutput = cut(s);
  }
  return {
    status: card.status === "ran" ? "ran" : "error",
    lastOutput: lastOutput ?? null,
    lastError: typeof card.lastError === "string" ? String(cut(card.lastError)) : null,
    lastRunAt: card.lastRunAt ?? new Date().toISOString(),
    meta,
  };
}

/** What a run added to the copy here (an answer's Tinks, boxes and wires): new ids only, plain fields only. */
export function addsOf(before: FieldDocument, after: FieldDocument): RunAdds {
  const had = new Set([...before.cards.map((c) => c.id), ...before.boxes.map((b) => b.id), ...before.wires.map((w) => w.id)]);
  const cards = after.cards.filter((c) => !had.has(c.id)).slice(0, RUNNER_LIMITS.adds).map((c) => ({
    id: c.id,
    // A drawing became a file here; files are not carried, so its Tink says so instead.
    text: String(cut(c.text.replace(/\[\[file:assets\/[^\]]*\]\]/g, RUNNER_SAY.drawing))),
    x: c.x, y: c.y, w: c.w, h: c.h, color: c.color, boxId: c.boxId,
  }));
  const boxes = after.boxes.filter((b) => !had.has(b.id)).slice(0, RUNNER_LIMITS.adds).map((b) => ({ id: b.id, title: b.title, x: b.x, y: b.y, w: b.w, h: b.h, color: b.color }));
  const wires = after.wires.filter((w) => !had.has(w.id)).slice(0, RUNNER_LIMITS.adds).map((w) => ({ id: w.id, fromId: w.fromId, toId: w.toId, kind: w.kind, label: w.label }));
  return { cards, boxes, wires };
}

/** A fresh folder for one run, under <data>/runner/<field>/. */
function runFolder(dataDir: string, field: string, tinkId: string): string {
  const safe = (s: string) => s.replace(/[^A-Za-z0-9_.-]/g, "_").slice(0, 80);
  const dir = path.join(dataDir, "runner", safe(field), `run-${Date.now()}-${safe(tinkId)}-${randomBytes(3).toString("hex")}`);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

/**
 * Runs one Tink of a copy of the cloud Field, here, with the engine's own code, and returns only what
 * goes back. /sh: the engine's shell runner (its time and output caps), its input from armed wires.
 * An AI Tink or chat: the engine's supervisor and harnesses, on a copy of the Field in its own data
 * folder (so its Field tools read that copy, never this computer's own Fields), paused, with the Tink's
 * outgoing wires taken off (nothing after it runs here).
 */
export async function runTink(dataDir: string, field: string, doc: FieldDocument, tinkId: string): Promise<{ out: RunOut; adds: RunAdds }> {
  const card = doc.cards.find((c) => c.id === tinkId)!;
  const parsed = parseCard(card.text);
  const cwd = runFolder(dataDir, field, tinkId);
  if (parsed.kind === "shell") {
    const flowInput = collectFlowInputForCard(doc, card.id);
    const input = flowInput === undefined ? "" : typeof flowInput === "string" ? flowInput : JSON.stringify(flowInput);
    const res = await execShellCommand(parsed.body, cwd, input);
    const now = new Date().toISOString();
    const ran: Card = {
      ...card,
      lastOutput: res.stdout.trim() || res.stderr.trim(),
      lastRunAt: now,
      status: res.exitCode === 0 ? "ran" : "error",
      lastError: res.exitCode === 0 ? null : res.stderr.trim() || `Command exited with code ${res.exitCode}`,
      meta: {
        ...(card.meta ?? {}),
        lastInputSignature: sha256(JSON.stringify({ cmd: parsed.body, input })),
        shell: { command: parsed.body, exitCode: res.exitCode, stdout: res.stdout, stderr: res.stderr, durationMs: res.durationMs, cwd },
        receipt: { actor: "engine", trigger: "manual", wave: (card.meta?.receipt?.wave ?? 0) + 1, durationMs: res.durationMs, finishedAt: now },
      } as Card["meta"],
    };
    return { out: outOf(ran), adds: { cards: [], boxes: [], wires: [] } };
  }
  // An AI Tink or chat: a copy of the Field in a data folder of its own.
  const storeDir = path.join(cwd, ".field");
  fs.mkdirSync(path.join(storeDir, "fields"), { recursive: true, mode: 0o700 });
  const copy: FieldDocument = {
    ...doc,
    name: field,
    autoDispatchPaused: true,
    wires: doc.wires.filter((w) => w.fromId !== tinkId),
  };
  // A session is this computer's own: a Tink that names one from elsewhere starts a new one.
  copy.cards = copy.cards.map((c) => (c.id === tinkId && c.meta ? { ...c, meta: { ...c.meta, sessionId: null, sessionTurnCount: 0, sessionHarness: undefined } } : c));
  fs.writeFileSync(path.join(storeDir, "fields", `${field}.field.json`), JSON.stringify(copy), { mode: 0o600 });
  const store = new FieldStore(storeDir);
  const before = store.load(field);
  const sup = new DispatchSupervisor(store, { defaultCwd: cwd });
  await sup.enqueue(field, tinkId, { origin: "manual", cwd });
  await sup.waitForIdle(field);
  const after = store.loadReadOnly(field);
  const done = after.cards.find((c) => c.id === tinkId) ?? card;
  return { out: outOf(done), adds: addsOf(before, after) };
}

/** Starts the runner (the local daemon while the switch is on, or `tinking runner on` in a shell). */
export function startRunner(opts: RunnerOptions): RunnerHandle {
  const { dataDir } = opts;
  const deps = opts.deps ?? nodeDeps;
  const log = opts.log ?? (() => {});
  const pollMs = opts.pollMs ?? RUNNER_LIMITS.pollMs;
  const conns = new Map<string, FieldConn>();
  let stopped = false;
  let running = 0;
  let error: string | null = null;
  let timer: NodeJS.Timeout | null = null;
  let lastFields = new Map<string, number>();
  const queue: Array<() => Promise<void>> = [];

  const cloud = () => readCloud(dataDir);
  const auth = (f: RunnerFile) => ({ authorization: `Bearer ${f.token}` });

  const pump = () => {
    while (running < RUNNER_LIMITS.runsAtOnce && queue.length) {
      const job = queue.shift()!;
      running++;
      void job().finally(() => {
        running--;
        pump();
      });
    }
  };

  const send = (c: FieldConn, m: Record<string, unknown>) => {
    if (!c.open) return;
    try {
      c.ws.send(JSON.stringify(m));
    } catch {
      // the socket went
    }
  };
  /** A request and its answer (by kind and Tink id, or by id). */
  const ask = (c: FieldConn, m: Record<string, unknown>, key: string, ms = 30_000) =>
    new Promise<Record<string, unknown> | null>((resolve) => {
      const t = setTimeout(() => {
        c.waits.delete(key);
        resolve(null);
      }, ms);
      c.waits.set(key, (r) => {
        clearTimeout(t);
        resolve(r);
      });
      send(c, m);
    });

  async function consider(c: FieldConn, a: Ask): Promise<void> {
    const f = readRunner(dataDir);
    const cl = cloud();
    if (!f.on || !f.token || !cl) return;
    const id = `g${++c.n}`;
    const got = await ask(c, { t: "get", id }, `doc:${id}`);
    if (!got || !got.doc || typeof got.doc !== "object") return;
    const doc = got.doc as FieldDocument;
    const decision = decideRun({ doc, handle: cl.handle, field: c.field, accountHandle: cl.handle, yes: f, request: { handle: cl.handle, field: c.field, tinkId: a.tinkId, ...(typeof a.sig === "string" ? { signatureSeen: a.sig } : {}) } });
    if (decision.verdict === "refuse") {
      log(`${c.field}/${a.tinkId}: not run: ${decision.reason}`);
      send(c, { t: "fail", tinkId: a.tinkId, why: decision.reason });
      return;
    }
    if (Object.prototype.hasOwnProperty.call(f.no, decision.signature)) {
      updateRunner(dataDir, (x) => {
        delete x.no[decision.signature];
        x.pending = x.pending.filter((p) => p.signature !== decision.signature);
      });
      send(c, { t: "fail", tinkId: a.tinkId, why: RUNNER_SAY.saidNo(f.name) });
      return;
    }
    if (decision.verdict === "wait") {
      const p = decision.pending;
      if (!f.pending.some((x) => x.signature === p.signature && x.tinkId === p.tinkId)) {
        updateRunner(dataDir, (x) => {
          x.pending = x.pending.filter((y) => !(y.handle === p.handle && y.field === p.field && y.tinkId === p.tinkId));
          x.pending.push({ ...p, id: p.signature.slice(0, 8), at: new Date().toISOString() });
          x.pending = x.pending.slice(-100);
        });
        log(`${c.field}/${a.tinkId}: waiting for your yes (tinking runner pending)`);
      }
      if (a.s !== "waiting") send(c, { t: "wait", tinkId: a.tinkId });
      return;
    }
    // Run: take the request first (one runner of the account runs it), then use up a "once".
    const card = doc.cards.find((x) => x.id === a.tinkId)!;
    const claim = await ask(c, { t: "claim", tinkId: a.tinkId, sig: textBase(card.text) }, `claim:${a.tinkId}`);
    if (!claim || claim.ok !== true) return;
    if (decision.grant === "once") updateRunner(dataDir, (x) => void delete x.yes[decision.signature]);
    updateRunner(dataDir, (x) => {
      x.pending = x.pending.filter((p) => p.signature !== decision.signature);
    });
    log(`${c.field}/${a.tinkId}: running`);
    const beat = setInterval(() => send(c, { t: "beat", tinkId: a.tinkId }), RUNNER_LIMITS.beatMs);
    try {
      const { out, adds } = await runTink(dataDir, c.field, doc, a.tinkId);
      let msg = JSON.stringify({ t: "done", tinkId: a.tinkId, out, adds });
      if (Buffer.byteLength(msg) > RUNNER_LIMITS.messageBytes) {
        // Too big for one message: the output is cut further and the answer's Tinks are left out.
        out.lastOutput = typeof out.lastOutput === "string" ? out.lastOutput.slice(0, 20_000) + RUNNER_SAY.cut(20_000) : null;
        out.meta = { receipt: out.meta.receipt, outputOrigin: out.meta.outputOrigin };
        msg = JSON.stringify({ t: "done", tinkId: a.tinkId, out, adds: { cards: [], boxes: [], wires: [] } });
      }
      const r = await ask(c, JSON.parse(msg), `done:${a.tinkId}`);
      log(`${c.field}/${a.tinkId}: ${out.status}${r && r.t === "no" ? ` (not kept: ${String(r.why)})` : ""}`);
    } catch (e) {
      const why = `The run did not finish on ${f.name}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300);
      send(c, { t: "fail", tinkId: a.tinkId, why });
    } finally {
      clearInterval(beat);
    }
  }

  function review(c: FieldConn): void {
    for (const a of c.asks) {
      if (a.s === "running" || c.busy.has(a.tinkId)) continue;
      c.busy.add(a.tinkId);
      queue.push(() => consider(c, a).catch((e) => log(`runner: ${e instanceof Error ? e.message : String(e)}`)).finally(() => c.busy.delete(a.tinkId)));
    }
    pump();
  }

  function join(field: string): void {
    const f = readRunner(dataDir);
    const cl = cloud();
    if (!f.token || !cl) return;
    const url = `${cl.api.replace(/^http/, "ws")}/api/live/${encodeURIComponent(cl.handle)}/${encodeURIComponent(field)}/runner`;
    let ws: RunnerSocket;
    try {
      ws = deps.connect(url, auth(f));
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
      return;
    }
    const c: FieldConn = { field, ws, open: false, asks: [], busy: new Set(), waits: new Map(), n: 0, lastSeen: Date.now() };
    conns.set(field, c);
    ws.onopen = () => {
      c.open = true;
      send(c, { t: "hi" });
    };
    ws.onmessage = (ev) => {
      let m: Record<string, unknown>;
      try {
        m = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (!m || typeof m !== "object") return;
      const key = m.t === "doc" ? `doc:${String(m.id)}` : m.t === "claim" ? `claim:${String(m.tinkId)}` : m.t === "ok" || m.t === "no" ? `done:${String(m.tinkId)}` : null;
      if (key && c.waits.has(key)) {
        const w = c.waits.get(key)!;
        c.waits.delete(key);
        w(m);
        return;
      }
      if (m.t === "runs" && Array.isArray(m.runs)) {
        c.asks = (m.runs as Ask[]).filter((a) => a && typeof a.tinkId === "string");
        review(c);
      } else if (m.t === "bye") {
        log(`${field}: ${String(m.why ?? "closed")}`);
      }
    };
    const gone = () => {
      if (conns.get(field) === c) conns.delete(field);
      c.open = false;
    };
    ws.onclose = gone;
    ws.onerror = gone;
  }

  async function poll(): Promise<void> {
    if (stopped) return;
    const f = readRunner(dataDir);
    const cl = cloud();
    if (!f.on || !f.token || !cl) {
      error = !cl ? RUNNER_SAY.notSignedIn : !f.on ? RUNNER_SAY.off : RUNNER_SAY.ended;
      for (const c of conns.values()) c.ws.close();
      conns.clear();
      return;
    }
    let r: Awaited<ReturnType<RunnerDeps["getJson"]>>;
    try {
      r = await deps.getJson(`${cl.api}/api/runner/fields`, auth(f));
    } catch {
      error = `Could not reach ${new URL(cl.api).host}.`;
      return;
    }
    if (r.status === 401) {
      error = RUNNER_SAY.ended;
      // Forgotten here, so `tinking runner on` asks for a new one (the switch stays as it is).
      updateRunner(dataDir, (x) => {
        if (x.token === f.token) {
          delete x.token;
          delete x.tokenId;
        }
      });
      for (const c of conns.values()) c.ws.close();
      conns.clear();
      return;
    }
    if (r.status !== 200 || !r.json || !Array.isArray(r.json.fields)) {
      error = `The service answered ${r.status}.`;
      return;
    }
    error = null;
    const want = new Set<string>();
    const fields = new Map<string, number>();
    const mine = new Set(f.pending.filter((p) => p.handle === cl.handle).map((p) => p.field));
    for (const x of r.json.fields as Array<Record<string, unknown>>) {
      if (typeof x.field !== "string") continue;
      fields.set(x.field, Number(x.revision) || 0);
      if (Number(x.runs) > 0 || mine.has(x.field)) want.add(x.field);
    }
    lastFields = fields;
    for (const [field, c] of conns) {
      if (!want.has(field) && c.busy.size === 0) {
        c.ws.close();
        conns.delete(field);
      }
    }
    for (const field of want) {
      if (conns.size >= RUNNER_LIMITS.sockets) break;
      if (!conns.has(field)) join(field);
    }
  }

  const tick = async () => {
    try {
      await poll();
    } finally {
      if (!stopped) timer = setTimeout(tick, pollMs);
    }
  };
  void tick();

  return {
    stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      for (const c of conns.values()) c.ws.close();
      conns.clear();
    },
    status() {
      return { connected: error === null && !stopped, fields: [...conns.keys()], running, error, known: lastFields.size } as ReturnType<RunnerHandle["status"]>;
    },
    poke() {
      for (const c of conns.values()) review(c);
    },
  };
}

// ---------------------------------------------------------------------------------------------
// One runner per computer

const lockPath = (dataDir: string) => path.join(dataDir, "runner.lock");

/** The pid of a runner already running on this computer, or null. */
export function runnerElsewhere(dataDir: string): number | null {
  try {
    const pid = Number(fs.readFileSync(lockPath(dataDir), "utf8").trim());
    if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) return null;
    process.kill(pid, 0);
    return pid;
  } catch {
    return null;
  }
}

/**
 * Keeps one runner going in this process while the switch is on (the local daemon, and `tinking
 * runner on`): it starts and stops as runner.json says, and looks again when a yes is given.
 */
export function keepRunner(dataDir: string, log?: (line: string) => void): { stop(): void; current(): RunnerHandle | null; elsewhere(): number | null } {
  let handle: RunnerHandle | null = null;
  let other: number | null = null;
  let lastYes = "";
  const check = () => {
    const f = readRunner(dataDir);
    const want = f.on && Boolean(f.token);
    other = runnerElsewhere(dataDir);
    if (want && !handle && other === null) {
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(lockPath(dataDir), `${process.pid}\n`, { mode: 0o600 });
      handle = startRunner({ dataDir, ...(log ? { log } : {}) });
    } else if (!want && handle) {
      handle.stop();
      handle = null;
      try {
        if (Number(fs.readFileSync(lockPath(dataDir), "utf8").trim()) === process.pid) fs.rmSync(lockPath(dataDir), { force: true });
      } catch {
        // gone already
      }
    }
    const yes = JSON.stringify([f.yes, f.fieldAi, f.no]);
    if (handle && yes !== lastYes) handle.poke();
    lastYes = yes;
  };
  check();
  const timer = setInterval(check, 1000);
  timer.unref?.();
  return {
    stop() {
      clearInterval(timer);
      handle?.stop();
      handle = null;
      try {
        if (Number(fs.readFileSync(lockPath(dataDir), "utf8").trim()) === process.pid) fs.rmSync(lockPath(dataDir), { force: true });
      } catch {
        // gone already
      }
    },
    current: () => handle,
    elsewhere: () => other,
  };
}

/** What the local page and `tinking runner status` show. */
export function runnerState(dataDir: string, kept: ReturnType<typeof keepRunner> | null) {
  const f = readRunner(dataDir);
  const cl = readCloud(dataDir);
  const st = kept?.current()?.status() ?? null;
  return {
    signedIn: Boolean(cl),
    handle: cl?.handle ?? null,
    on: f.on,
    name: f.name,
    connected: Boolean(st && st.connected),
    error: st?.error ?? null,
    elsewhere: kept?.elsewhere() ?? null,
    running: st?.running ?? 0,
    fieldAi: Object.keys(f.fieldAi).filter((k) => f.fieldAi[k]),
    pending: f.pending,
  };
}

// ---------------------------------------------------------------------------------------------
// The command line

export const RUNNER_USAGE = "Usage: tinking runner on | off | status | pending | yes <id> [--always | --field] | no <id>";

function pendingLines(f: RunnerFile): string[] {
  if (!f.pending.length) return ["Nothing is waiting for your yes."];
  const out: string[] = [];
  for (const p of f.pending) {
    out.push(`${p.id}  ${p.title} (${p.handle}/${p.field}), Tink ${p.tinkId}, written by ${p.author}`);
    if (p.command !== undefined) out.push(`    Command: ${p.command}`);
    for (const l of p.text.split("\n")) out.push(`    | ${l}`);
    out.push(`    tinking runner yes ${p.id}   (once)   --always: always for this Tink as written${p.kind === "shell" ? "" : "   --field: every AI Tink of this Field"}   tinking runner no ${p.id}`);
  }
  return out;
}

/**
 * `tinking runner …`. `on` switches on and then runs here until stopped (Ctrl-C), unless a runner on this
 * computer is running already (the local app with its switch on): then it only switches on.
 */
export async function runnerCommand(dataDir: string, words: string[], flags: Record<string, string | boolean>): Promise<void> {
  const [verb, id] = words;
  switch (verb) {
    case "on": {
      const f = await runnerOn(dataDir);
      const other = runnerElsewhere(dataDir);
      if (other !== null) {
        console.log(`On. The runner already runs on this computer (pid ${other}).`);
        return;
      }
      console.log(`On: ${f.name} runs your cloud Fields' Tinks that you say yes to. Ctrl-C stops it here (the switch stays on; tinking runner off turns it off).`);
      const kept = keepRunner(dataDir, (line) => console.log(line));
      let shown = "";
      const say = setInterval(() => {
        const s = runnerState(dataDir, kept);
        const line = s.connected ? `Connected to tinking.app as ${s.handle}.` : s.error ?? "Connecting…";
        if (line !== shown) console.log((shown = line));
        if (!s.on) {
          clearInterval(say);
          kept.stop();
        }
      }, 1000);
      await new Promise<void>((resolve) => {
        const end = () => {
          clearInterval(say);
          kept.stop();
          resolve();
        };
        process.once("SIGINT", end);
        process.once("SIGTERM", end);
        const wait = setInterval(() => {
          if (!readRunner(dataDir).on) {
            clearInterval(wait);
            end();
          }
        }, 1000);
      });
      return;
    }
    case "off":
      console.log((await runnerOff(dataDir)).revoked
        ? "Off. This computer runs nothing of your cloud Fields, and its runner token is ended."
        : "Off. This computer runs nothing of your cloud Fields. Its token could not be ended at the service now: remove this computer under Computers on your page there.");
      return;
    case "status": {
      const s = runnerState(dataDir, null);
      const other = runnerElsewhere(dataDir);
      console.log(`${s.on ? "On" : "Off"}: ${s.name}${s.handle ? `, for ${s.handle}` : ", not signed in (tinking login)"}.`);
      console.log(other !== null ? `Running (pid ${other}).` : s.on ? "Not running in any process now: tinking runner on (or tinking web) runs it." : "Not running.");
      if (s.fieldAi.length) console.log(`Every AI Tink runs (as yours) on: ${s.fieldAi.join(", ")}`);
      console.log(`${s.pending.length} waiting for your yes${s.pending.length ? ": tinking runner pending" : "."}`);
      return;
    }
    case "pending":
      for (const l of pendingLines(readRunner(dataDir))) console.log(l);
      return;
    case "yes":
    case "no": {
      if (!id) throw new Error(RUNNER_USAGE);
      const answer: RunnerAnswer = verb === "no" ? "no" : flags.always ? "always" : flags.field ? "field" : "once";
      if (!answerPending(dataDir, id, answer)) throw new Error(`Nothing waiting has the id ${id}: tinking runner pending`);
      console.log(verb === "no" ? "No: it will not run." : answer === "always" ? "Yes, always for this Tink as written." : answer === "field" ? "Yes, for every AI Tink of this Field (as yours)." : "Yes, once.");
      return;
    }
    default:
      throw new Error(RUNNER_USAGE);
  }
}
