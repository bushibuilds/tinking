// The runner: this computer runs the /ai, /claude and /sh Tinks of the account's cloud Fields at
// tinking.app (chat, Codex and Antigravity Tinks only in the local app for now), and this computer,
// never the service, decides what runs.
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
// runner.json (mode 0600, in the data folder): { on, name, token, tokenId, yes, no, pending }.
// Every yes is for one run signature (there is no standing yes). The yes list is never sent anywhere. Nothing on tinking.app can add to it: only this file, the CLI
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
import { execFile, execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as readline from "node:readline";
import { FieldStore, resolveScopeMode } from "../engine/runtime.js";
import { execShellCommand } from "../engine/runtime.js";
import { DispatchSupervisor } from "../engine/supervisor.js";
import { parseCard } from "../engine/parser.js";
import { computeCardTrust } from "../engine/hash.js";
import { isTriggerDue } from "../engine/trigger.js";
import { answerOps, safeDrawing, takeDrawings } from "../engine/answer.js";
import { analyzeBoardDna } from "../engine/board-dna.js";
import { estimateVisualCardSize } from "../engine/spatial.js";
import { sha256 } from "../engine/hash.js";
import { decideRun, FIELD_ID_RE, fieldKey, RUNNER_HARNESSES, shellInputOf, textBase, trustShown, type RunnerKind, type RunnerPendingInfo, type RunnerTrust, type RunnerYesList } from "../engine/runner-gate.js";
import { getHarnessAdapter, getHarnessCatalog, resolveSafeWorkspaceCwd, type HarnessToolEvent } from "../engine/harnesses.js";
import { extractOoxmlText, extractTextExcerpt, inferMimeType, originalFilename } from "../engine/media.js";
import { HIDDEN_LINE, hasHiddenChars, visibleText } from "../engine/visible.js";
import { buildVoicePrompt } from "../engine/voice-prompt.js";
import { captureBrowserScreenshot, type ShotViewport } from "../engine/browser-shot.js";
import type { AttachmentItem, Card, FieldDocument } from "../types.js";
import { cloudJson, loginWithPassword, readCloud } from "./cloud.js";
import { getSpeechManager, type ActiveVoiceState } from "./speech-process.js";
import { askLine, askSecret } from "./prompt.js";

export const RUNNER_LIMITS = {
  sockets: 20,
  runsAtOnce: 4,
  pollMs: 3000,
  beatMs: 15_000,
  outputChars: 60_000,
  adds: 60,
  moves: 500,
  wires: 250,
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
  tooOften: (name: string) => `Not run: an always-yes on ${name} runs a Tink at most once every 2 seconds and 120 times an hour.`,
  trustTooOften: (name: string) => `Not run: ${name} runs at most 600 Tinks an hour without asking. Wait, or give a yes there (tinking runner pending).`,
  badField: "That Field's id is not one this computer takes, so nothing ran.",
};

/** An always-yes (or trust) runs one signature at most once every 2 s and 120 times an hour. */
export const ALWAYS_CAP = { gapMs: 2000, perHour: 120 };
/** Runs by trust (without asking): at most 600 an hour on this computer, all Fields together. */
export const TRUST_CAP = { perHour: 600 };

/** A run by a yes runs fenced (everything else on the Field marked as another's); a run by trust does not. */
export function fencedFor(grant: "once" | "always" | "trust"): boolean {
  return grant !== "trust";
}

/** May one more run by trust go now, given the times runs by trust went on this computer (ms)? */
export function trustCapOk(times: number[], now: number): boolean {
  return times.filter((t) => t > now - 3_600_000).length < TRUST_CAP.perHour;
}

/** The one honest line a person reads before trusting (the CLI adds "Type yes to go on."). */
export function trustLine(sh: boolean): string {
  return `Anyone who gets into your tinking.app account will be able to run AI Tinks${sh ? " and commands" : ""} on this computer without asking.`;
}

/** May an always-yes run again now, given the times it ran (ms)? */
export function alwaysCapOk(times: number[], now: number): boolean {
  const hour = times.filter((t) => t > now - 3_600_000);
  if (hour.length >= ALWAYS_CAP.perHour) return false;
  return !hour.some((t) => t > now - ALWAYS_CAP.gapMs);
}

// ---------------------------------------------------------------------------------------------
// The file

export interface PendingEntry extends Omit<RunnerPendingInfo, "kind"> {
  /** "trust": the Field's owner asked from the website for this computer to trust the Field (answered only here). */
  kind: RunnerKind | "trust";
  /** The id shown to answer it by: the first 12 characters of the signature (any unique prefix of 8 or more is taken). */
  id: string;
  at: string;
}
export interface RunnerFile extends RunnerYesList {
  trust: RunnerTrust[];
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
    trust: cleanTrust(j.trust),
    no: obj(j.no),
    // An entry from before signatures were whole (or without who wrote it) is dropped: it is asked again.
    pending: Array.isArray(j.pending) ? (j.pending as PendingEntry[]).filter((p) => p && typeof p.signature === "string" && /^[0-9a-f]{64}$/.test(p.signature) && typeof p.writtenBy === "string") : [],
  };
}

/** A handle and Field as kept in trust: "<handle>/<id>". */
const HANDLE_PART = "[a-z0-9][a-z0-9-]{0,63}";
const TRUST_FIELD_RE = new RegExp(`^${HANDLE_PART}/[a-z0-9][a-z0-9-]{0,79}$`);

/** Trust as written in runner.json, kept only in its own forms (anything else is dropped: none). */
export function cleanTrust(v: unknown): RunnerTrust[] {
  if (!Array.isArray(v)) return [];
  const out: RunnerTrust[] = [];
  for (const x of v.slice(0, 200) as Array<Record<string, unknown>>) {
    if (!x || typeof x !== "object") continue;
    const scope = x.scope === "all" ? "all" : x.scope === "ai" ? "ai" : null;
    const until = x.until === null || x.until === undefined ? null : typeof x.until === "number" && Number.isFinite(x.until) ? x.until : NaN;
    if (!scope || Number.isNaN(until)) continue;
    const at = typeof x.at === "string" ? { at: x.at.slice(0, 40) } : {};
    if (x.all === true && typeof x.account === "string" && new RegExp(`^${HANDLE_PART}$`).test(x.account)) out.push({ all: true, account: x.account, scope, until, ...at });
    else if (x.all === undefined && typeof x.field === "string" && TRUST_FIELD_RE.test(x.field)) out.push({ field: x.field, scope, until, ...at });
  }
  return out;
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

export type RunnerAnswer = "once" | "always" | "no";
export type AnswerResult = "ok" | "none" | "ambiguous" | "trust";

/**
 * A person's answer to one waiting Tink. `id` is the whole signature (the local page sends that), or from
 * the CLI a prefix of it of at least 8 characters that only one waiting Tink has. Never "the first match".
 */
export function answerPending(dataDir: string, id: string, answer: RunnerAnswer, { whole = false } = {}): AnswerResult {
  let result: AnswerResult = "none";
  const key = String(id).trim().toLowerCase();
  if (!/^[0-9a-f]{8,64}$/.test(key) || (whole && key.length !== 64)) return "none";
  updateRunner(dataDir, (f) => {
    const sigs = [...new Set(f.pending.map((x) => x.signature).filter((sig) => (key.length === 64 ? sig === key : sig.startsWith(key))))];
    if (sigs.length > 1) return void (result = "ambiguous");
    const sig = sigs[0];
    if (!sig) return;
    // A trust request is granted only by `tinking runner trust` (or the local page's trust door), never by a yes.
    if (answer !== "no" && f.pending.some((x) => x.signature === sig && x.kind === "trust")) return void (result = "trust");
    result = "ok";
    const at = new Date().toISOString();
    if (answer === "no") f.no[sig] = at;
    else f.yes[sig] = { kind: answer, at };
    f.pending = f.pending.filter((x) => x.signature !== sig);
  });
  return result;
}

// ---------------------------------------------------------------------------------------------
// Trust: run without asking. Given and taken back only here (the CLI, or the local page's own door).

/** "pia/f-abc", "@pia/f-abc" or a link to it (https://tinking.app/@pia/f-abc): the handle and Field, or null. */
export function parseFieldAddress(s: string): { handle: string; field: string } | null {
  let t = String(s ?? "").trim();
  if (/^https?:\/\//i.test(t)) {
    try {
      t = decodeURIComponent(new URL(t).pathname);
    } catch {
      return null;
    }
  }
  const m = /^\/?@?([a-z0-9][a-z0-9-]{0,63})\/([a-z0-9][a-z0-9-]{0,79})\/?$/.exec(t);
  return m ? { handle: m[1]!, field: m[2]! } : null;
}

/** "8h", "30m", "2d" (at most 30 days) in ms, or null when it is not one. */
export function parseDuration(s: string): number | null {
  const m = /^(\d{1,4})\s*(m|min|h|d)$/i.exec(String(s ?? "").trim());
  if (!m) return null;
  const n = Number(m[1]);
  const ms = n * ({ m: 60_000, min: 60_000, h: 3_600_000, d: 86_400_000 } as Record<string, number>)[m[2]!.toLowerCase()]!;
  return ms > 0 && ms <= 30 * 86_400_000 ? ms : null;
}

export interface TrustAsk {
  /** A Field ("<handle>/<id>"), or every Field of the account signed in here. */
  field?: string;
  all?: boolean;
  sh: boolean;
  /** How long, in ms; absent: until taken back. */
  forMs?: number | null;
}

/**
 * Trust, written here. A Field must be the signed-in account's own. It replaces the trust that was there
 * for the same Field (or for every Field), and answers any trust request for it waiting here.
 */
export function grantTrust(dataDir: string, ask: TrustAsk, now = Date.now()): RunnerTrust {
  const cl = readCloud(dataDir);
  if (!cl) throw new Error(RUNNER_SAY.notSignedIn);
  const scope: RunnerTrust["scope"] = ask.sh ? "all" : "ai";
  const until = ask.forMs ? now + ask.forMs : null;
  let entry: RunnerTrust;
  if (ask.all) entry = { all: true, account: cl.handle, scope, until, at: new Date(now).toISOString() };
  else {
    const a = parseFieldAddress(ask.field ?? "");
    if (!a) throw new Error(`Not a Field's address: give it as ${cl.handle}/<field id> or its link.`);
    if (a.handle !== cl.handle) throw new Error(`This computer runs only your own Fields, and ${a.handle}/${a.field} is not one of ${cl.handle}'s.`);
    entry = { field: fieldKey(a.handle, a.field), scope, until, at: new Date(now).toISOString() };
  }
  updateRunner(dataDir, (f) => {
    f.trust = f.trust.filter((t) => (entry.all ? !(t.all && t.account === entry.account) : t.field !== entry.field));
    f.trust.push(entry);
    f.pending = f.pending.filter((p) => !(p.kind === "trust" && p.handle === cl.handle && (entry.all || fieldKey(p.handle, p.field) === entry.field)));
  });
  return entry;
}

/** Takes trust back: for one Field, or (none named) all of it. How many were taken back. */
export function takeTrustBack(dataDir: string, field?: string): number {
  let n = 0;
  const a = field ? parseFieldAddress(field) : null;
  if (field && !a) throw new Error(`Not a Field's address: ${field}`);
  updateRunner(dataDir, (f) => {
    const keep = a ? f.trust.filter((t) => t.field !== fieldKey(a.handle, a.field)) : [];
    n = f.trust.length - keep.length;
    f.trust = keep;
  });
  return n;
}

const whenText = (ms: number) => new Date(ms).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

/** `tinking runner trust`: what this computer runs without asking, and until when. */
export function trustLines(f: RunnerFile, now = Date.now()): string[] {
  const live = f.trust.filter((t) => t.until === null || t.until > now);
  if (!live.length) return ["Nothing runs without asking: every Tink waits for your yes here."];
  return live.map((t) => {
    const what = t.scope === "all" ? "AI Tinks and commands (/sh)" : "AI Tinks (each /sh still asks)";
    const where = t.all ? `every Field of ${visibleText(t.account ?? "")}` : visibleText(t.field ?? "");
    return `${where}: ${what} run without asking, ${t.until === null ? "until you take it back" : `until ${whenText(t.until)}`}.`;
  });
}

// ---------------------------------------------------------------------------------------------
// The log: what ran here, when, which Field and Tink, by a yes or by trust (a file here, 0600, capped).

export interface RunLogEntry {
  at: string;
  field: string;
  title: string;
  tink: string;
  kind: RunnerKind;
  line: string;
  by: "once" | "always" | "trust";
  status: string;
}
export const runLogPath = (dataDir: string) => path.join(dataDir, "runner-log.jsonl");
export const RUN_LOG = { maxBytes: 256 * 1024, keep: 600 };

export function appendRunLog(dataDir: string, e: RunLogEntry): void {
  const file = runLogPath(dataDir);
  fs.mkdirSync(dataDir, { recursive: true });
  fs.appendFileSync(file, `${JSON.stringify(e)}\n`, { encoding: "utf8", mode: 0o600 });
  fs.chmodSync(file, 0o600);
  if (fs.statSync(file).size > RUN_LOG.maxBytes) {
    const lines = fs.readFileSync(file, "utf8").split("\n").filter(Boolean).slice(-RUN_LOG.keep);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${lines.join("\n")}\n`, { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tmp, file);
  }
}

export function readRunLog(dataDir: string, n = 50): RunLogEntry[] {
  let text = "";
  try {
    text = fs.readFileSync(runLogPath(dataDir), "utf8");
  } catch {
    return [];
  }
  const out: RunLogEntry[] = [];
  for (const l of text.split("\n").filter(Boolean).slice(-Math.max(1, Math.min(n, RUN_LOG.keep)))) {
    try {
      const e = JSON.parse(l) as RunLogEntry;
      if (e && typeof e.at === "string" && typeof e.field === "string") out.push(e);
    } catch {
      // a torn line
    }
  }
  return out;
}

/** `tinking runner log`: one line a run, every character visible. */
export function logLines(entries: RunLogEntry[]): string[] {
  if (!entries.length) return ["Nothing has run here yet."];
  const v = visibleText;
  const by = (b: RunLogEntry["by"]) => (b === "trust" ? "without asking (trust)" : b === "always" ? "by an always-yes" : "by a yes");
  return entries.map((e) => `${e.at.slice(0, 16).replace("T", " ")}  ${v(e.field)}  ${v(e.title)}, Tink ${v(e.tink)}  ${v(e.line.slice(0, 80))}  ${by(e.by)}: ${v(e.status)}`);
}

// ---------------------------------------------------------------------------------------------
// Switching on and off

/** On: a runner token for this computer (made once, kept here), and the switch. */
export async function runnerOn(dataDir: string): Promise<RunnerFile> {
  if (!("WebSocket" in globalThis)) throw new Error(`The runner needs Node 22 or newer; this is ${process.version}.`);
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
  handle: string;
  field: string;
  key: string;
  ws: RunnerSocket;
  open: boolean;
  asks: Ask[];
  busy: Set<string>;
  aborts: Map<string, AbortController>;
  waits: Map<string, (m: Record<string, unknown>) => void>;
  n: number;
  lastSeen: number;
  /** What this runner last told the Field about its trust (display only, there). */
  shown: string;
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
export interface RunUploadAsset {
  assetId: string;
  filePath: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
}
export interface RunAdds {
  cards: Array<Record<string, unknown>>;
  boxes: Array<Record<string, unknown>>;
  wires: Array<Record<string, unknown>>;
  moves?: Array<Record<string, unknown>>;
  selfMove?: { x: number; y: number; boxId: string | null };
  boxMoves?: Array<Record<string, unknown>>;
  deleteCardIds?: string[];
  deleteBoxIds?: string[];
  deleteWireIds?: string[];
  uploadAssets?: RunUploadAsset[];
}

const META_BACK = ["shell", "receipt", "outputOrigin", "notice", "answerOnField", "conjure", "dissolved", "chatAiMode", "toolsNoticeShown", "lastInputSignature", "chatMessages"];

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

function cardRichMeta(c: Card): Record<string, unknown> | undefined {
  const m = c.meta;
  if (!m) return undefined;
  const out: Record<string, unknown> = {};
  if (typeof m.sourceStepId === "string" && m.sourceStepId) out.sourceStepId = m.sourceStepId;
  if (typeof m.sourceTurn === "number" && Number.isFinite(m.sourceTurn)) out.sourceTurn = m.sourceTurn;
  if (typeof m.sourceModel === "string" && m.sourceModel) out.sourceModel = m.sourceModel;
  if (typeof m.sourcePrompt === "string" && m.sourcePrompt) out.sourcePrompt = m.sourcePrompt;
  if (m.role === "hero") out.role = "hero";
  if (m.imageCardMode === "frameless" || m.imageCardMode === "card") out.imageCardMode = m.imageCardMode;
  if (m.userResized === true) out.userResized = true;
  if (m.userResizedH === true) out.userResizedH = true;
  if (m.pinned === true) out.pinned = true;
  if (m.textStyle && typeof m.textStyle === "object" && Object.keys(m.textStyle).length > 0) {
    out.textStyle = m.textStyle;
  }
  if (Array.isArray(m.attachments) && m.attachments.length > 0) {
    out.attachments = m.attachments.slice(0, 12).map((a) => ({
      assetId: a.assetId,
      name: a.name,
      ...(a.originalName ? { originalName: a.originalName } : {}),
      mimeType: a.mimeType,
      sizeBytes: a.sizeBytes,
      kind: a.kind,
      ...(a.textExcerpt ? { textExcerpt: a.textExcerpt.slice(0, 2000) } : {}),
      createdAt: a.createdAt,
    }));
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** What a run added (and on trusted owner runs, moved/re-boxed/edited/deleted/attached) on the copy here. */
export function addsOf(before: FieldDocument, after: FieldDocument, storeDir?: string, allowMutations = false, skipCardId?: string): RunAdds {
  const had = new Set([...before.cards.map((c) => c.id), ...before.boxes.map((b) => b.id), ...before.wires.map((w) => w.id)]);
  const existingAssetIds = new Set<string>();
  for (const bc of before.cards) {
    for (const att of bc.meta?.attachments ?? []) existingAssetIds.add(att.assetId);
  }
  const uploadAssets: RunUploadAsset[] = [];
  const seenUploads = new Set<string>();
  const maybeQueueUpload = (assetId: string): boolean => {
    if (!allowMutations || !storeDir || !/^[A-Za-z0-9_.-]+$/.test(assetId) || assetId.includes("..")) return false;
    if (existingAssetIds.has(assetId)) return true;
    if (seenUploads.has(assetId)) return true;
    if (uploadAssets.length >= 20) return false;
    try {
      const filePath = path.join(storeDir, "assets", assetId);
      if (!fs.existsSync(filePath)) return false;
      const st = fs.statSync(filePath);
      if (!st.isFile() || st.size <= 0 || st.size > 20 * 1024 * 1024) return false;
      const buf = fs.readFileSync(filePath);
      const hash = createHash("sha256").update(buf).digest("hex");
      if (!assetId.startsWith(`${hash.slice(0, 10)}-`)) return false;
      seenUploads.add(assetId);
      uploadAssets.push({
        assetId,
        filePath,
        mimeType: inferMimeType(assetId),
        sizeBytes: buf.byteLength,
        sha256: hash,
      });
      return true;
    } catch {
      return false;
    }
  };
  const cards = after.cards.filter((c) => !had.has(c.id)).slice(0, RUNNER_LIMITS.adds).map((c) => {
    const uploadedSet = new Set<string>();
    for (const att of c.meta?.attachments ?? []) {
      if (maybeQueueUpload(att.assetId)) uploadedSet.add(att.assetId);
    }
    const text = String(cut(c.text.replace(/\[\[file:assets\/([^\]]*)\]\]/g, (_m, assetId: string) => {
      if (maybeQueueUpload(assetId)) {
        uploadedSet.add(assetId);
        return `[[file:assets/${assetId}]]`;
      }
      if (storeDir && /^[A-Za-z0-9_.-]+$/.test(assetId)) {
        try {
          const p = path.join(storeDir, "assets", assetId);
          if (fs.existsSync(p)) {
            const raw = fs.readFileSync(p, "utf8").trim();
            if (/^<svg\b/i.test(raw) && raw.length <= 10_500) {
              const clean = safeDrawing(raw);
              if (clean && c.text.length + clean.length <= 11_500) return clean;
            }
          }
        } catch {}
      }
      return RUNNER_SAY.drawing;
    })));
    const rich = cardRichMeta(c);
    if (rich && Array.isArray(rich.attachments)) {
      rich.attachments = (rich.attachments as Array<{ assetId: string }>).filter((a) => uploadedSet.has(a.assetId) || existingAssetIds.has(a.assetId));
      if ((rich.attachments as unknown[]).length === 0) delete rich.attachments;
    }
    return {
      id: c.id,
      text,
      x: c.x, y: c.y, w: c.w, h: c.h, color: c.color, boxId: c.boxId,
      ...(c.meta?.role === "hero" ? { role: "hero" as const } : {}),
      ...(rich && Object.keys(rich).length > 0 ? { meta: rich } : {}),
    };
  });
  const boxes = after.boxes.filter((b) => !had.has(b.id)).slice(0, RUNNER_LIMITS.adds).map((b) => ({ id: b.id, title: b.title, x: b.x, y: b.y, w: b.w, h: b.h, color: b.color, ...(b.border ? { border: b.border } : {}) }));
  const wires = after.wires.filter((w) => !had.has(w.id)).slice(0, RUNNER_LIMITS.wires).map((w) => ({ id: w.id, fromId: w.fromId, toId: w.toId, kind: w.kind, label: w.label }));
  if (!allowMutations) return { cards, boxes, wires };
  const afterCards = new Map(after.cards.map((c) => [c.id, c]));
  const afterBoxes = new Map(after.boxes.map((b) => [b.id, b]));
  const afterWires = new Set(after.wires.map((w) => w.id));
  const moves: Array<Record<string, unknown>> = [];
  const deleteCardIds: string[] = [];
  let selfMove: { x: number; y: number; boxId: string | null } | undefined;
  for (const prev of before.cards) {
    if (prev.locked) continue;
    if (prev.id === skipCardId) {
      const curSelf = afterCards.get(prev.id);
      if (
        curSelf &&
        (curSelf.x !== prev.x || curSelf.y !== prev.y || (curSelf.boxId ?? null) !== (prev.boxId ?? null))
      ) {
        selfMove = { x: curSelf.x, y: curSelf.y, boxId: curSelf.boxId ?? null };
      }
      continue;
    }
    const cur = afterCards.get(prev.id);
    if (!cur) { deleteCardIds.push(prev.id); continue; }
    const prevMeta = cardRichMeta(prev);
    const curMeta = cardRichMeta(cur);
    const metaChanged = JSON.stringify(prevMeta ?? null) !== JSON.stringify(curMeta ?? null);
    const textChanged = cur.text !== prev.text;
    if (
      cur.x !== prev.x ||
      cur.y !== prev.y ||
      cur.w !== prev.w ||
      cur.h !== prev.h ||
      (cur.boxId ?? null) !== (prev.boxId ?? null) ||
      cur.color !== prev.color ||
      textChanged ||
      metaChanged
    ) {
      for (const att of cur.meta?.attachments ?? []) maybeQueueUpload(att.assetId);
      moves.push({
        id: cur.id,
        x: cur.x,
        y: cur.y,
        w: cur.w,
        h: cur.h,
        boxId: cur.boxId ?? null,
        ...(cur.color ? { color: cur.color } : {}),
        ...(textChanged ? { text: String(cut(cur.text)) } : {}),
        ...(metaChanged && curMeta ? { meta: curMeta } : {}),
      });
    }
  }
  const boxMoves: Array<Record<string, unknown>> = [];
  const deleteBoxIds: string[] = [];
  for (const prev of before.boxes) {
    if (prev.locked) continue;
    const cur = afterBoxes.get(prev.id);
    if (!cur) { deleteBoxIds.push(prev.id); continue; }
    if (cur.x !== prev.x || cur.y !== prev.y || cur.w !== prev.w || cur.h !== prev.h || cur.title !== prev.title || cur.color !== prev.color) {
      boxMoves.push({ id: cur.id, title: cur.title, x: cur.x, y: cur.y, w: cur.w, h: cur.h, ...(cur.color ? { color: cur.color } : {}) });
    }
  }
  const deleteWireIds = before.wires.filter((w) => !afterWires.has(w.id)).map((w) => w.id).slice(0, RUNNER_LIMITS.wires);
  return {
    cards,
    boxes,
    wires,
    ...(moves.length ? { moves: moves.slice(0, RUNNER_LIMITS.moves) } : {}),
    ...(selfMove ? { selfMove } : {}),
    ...(boxMoves.length ? { boxMoves: boxMoves.slice(0, RUNNER_LIMITS.moves) } : {}),
    ...(deleteCardIds.length ? { deleteCardIds: deleteCardIds.slice(0, RUNNER_LIMITS.moves) } : {}),
    ...(deleteBoxIds.length ? { deleteBoxIds: deleteBoxIds.slice(0, RUNNER_LIMITS.moves) } : {}),
    ...(deleteWireIds.length ? { deleteWireIds } : {}),
    ...(uploadAssets.length ? { uploadAssets } : {}),
  };
}

/** A fresh folder for one run, under <data>/runner/<field>/. */
function runFolder(dataDir: string, field: string, tinkId: string): string {
  if (!FIELD_ID_RE.test(field)) throw new Error(RUNNER_SAY.badField);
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
 * outgoing wires taken off (nothing after it runs here). `fenced` (a run by a yes): everything else on the
 * copy is marked as another's (runnerCopy). Unfenced (a run by trust): the Field as it is, with its real
 * authors, so the AI Tink runs as it would in the local app (the engine's own rules on untrusted text).
 */
export async function runTink(
  dataDir: string,
  field: string,
  doc: FieldDocument,
  tinkId: string,
  shellInput?: string,
  {
    fenced = true,
    allowExplicitMode,
    onStream,
    onToolEvent,
    fetchImage,
    fetchLinkedField,
    fetchLinkedImage,
    ownerHandle,
    signal,
    getVoiceState,
  }: {
    fenced?: boolean;
    allowExplicitMode?: boolean;
    onStream?: (partialText: string) => void;
    onToolEvent?: (ev: HarnessToolEvent) => void;
    fetchImage?: (assetId: string) => Promise<Buffer | null>;
    fetchLinkedField?: (targetHandle: string, targetField: string) => Promise<{
      title: string;
      cardCount: number;
      boxCount: number;
      wireCount?: number;
      boxTitles: string[];
      images?: string[];
      subPortals?: string[];
      markdown: string;
    } | null>;
    fetchLinkedImage?: (targetHandle: string, targetField: string, assetId: string) => Promise<Buffer | null>;
    ownerHandle?: string;
    signal?: AbortSignal;
    getVoiceState?: (fieldName: string, cardId: string) => ActiveVoiceState | null;
  } = {},
): Promise<{ out: RunOut; adds: RunAdds }> {
  const card = doc.cards.find((c) => c.id === tinkId)!;
  const parsed = parseCard(card.text);
  const cwd = runFolder(dataDir, field, tinkId);
  if (parsed.kind === "shell") {
    // The very bytes the yes was given for (the gate's), never read again from the Field.
    const input = shellInput ?? shellInputOf(doc, card);
    const res = await execShellCommand(parsed.body, cwd, input, shellEnv(cwd));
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
  // An AI Tink: a copy of the Field in a data folder of its own.
  const storeDir = path.join(cwd, ".field");
  fs.mkdirSync(path.join(storeDir, "fields"), { recursive: true, mode: 0o700 });
  const copy = fenced ? runnerCopy(doc, field, tinkId) : trustedCopy(doc, field, tinkId);
  const SAFE_ASSET_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,160}$/;
  const IMG_EXT_RE = /\.(?:png|jpe?g|webp|gif|avif)$/i;
  const OOXML_EXT_RE = /\.(?:docx|pptx|xlsx)$/i;
  const PDF_EXT_RE = /\.pdf$/i;
  const TEXT_EXT_RE = /\.(?:svg|md|markdown|txt|csv|tsv|json|ya?ml|xml|html?|py|tsx?|jsx?|mjs|cjs|rs|go|sql|sh|toml|css)$/i;
  if (fetchImage) {
    const assetsDir = path.join(storeDir, "assets");
    // Prioritize cards by graph topology: (0) target, (1) direct & transitively wired ancestors
    // (expanding wired boxes), (2) same box, (3) remaining cards by Euclidean distance.
    const wiredCardIds = new Set<string>();
    const visitedNodes = new Set<string>([tinkId]);
    const bfs: string[] = [tinkId];
    while (bfs.length > 0) {
      const cur = bfs.shift()!;
      for (const w of copy.wires) {
        if (w.toId !== cur) continue;
        if (w.kind !== "context" && w.kind !== "flow" && w.kind !== "watch") continue;
        if (visitedNodes.has(w.fromId)) continue;
        visitedNodes.add(w.fromId);
        bfs.push(w.fromId);
        wiredCardIds.add(w.fromId);
        for (const bc of copy.cards) {
          if (bc.boxId === w.fromId && !visitedNodes.has(bc.id)) {
            visitedNodes.add(bc.id);
            bfs.push(bc.id);
            wiredCardIds.add(bc.id);
          }
        }
      }
    }
    const cx = card.x + (card.w || 250) / 2;
    const cy = card.y + (card.h || 120) / 2;
    const tierOf = (c: Card): number => {
      if (c.id === tinkId) return 0;
      if (wiredCardIds.has(c.id)) return 1;
      if (card.boxId && c.boxId === card.boxId) return 2;
      return 3;
    };
    const ordered = [...copy.cards].sort((a, b) => {
      const ta = tierOf(a);
      const tb = tierOf(b);
      if (ta !== tb) return ta - tb;
      const da = (a.x - cx) ** 2 + (a.y - cy) ** 2;
      const db = (b.x - cx) ** 2 + (b.y - cy) ** 2;
      return da - db;
    });
    const textNeedsHydration = (aid: string): boolean => {
      let sawAtt = false;
      for (const c of copy.cards) {
        const atts = Array.isArray(c.meta?.attachments) ? c.meta.attachments : [];
        for (const att of atts) {
          if (att?.assetId !== aid) continue;
          sawAtt = true;
          const len = att.textExcerpt?.length ?? 0;
          // Cloud published docs cap textExcerpt at 2,000 chars; re-fetch when missing or truncated.
          if (len === 0 || len >= 1950) return true;
        }
      }
      return !sawAtt;
    };
    const seen = new Set<string>();
    const toFetch: string[] = [];
    let imgCount = 0;
    let docCount = 0;
    const tryQueue = (aid: string): void => {
      if (toFetch.length >= 12 || !aid || seen.has(aid) || !SAFE_ASSET_ID_RE.test(aid) || aid.includes("..")) return;
      const isImg = IMG_EXT_RE.test(aid);
      const isOoxml = OOXML_EXT_RE.test(aid);
      const isPdf = PDF_EXT_RE.test(aid);
      const isText = TEXT_EXT_RE.test(aid);
      if (!isImg && !isOoxml && !isPdf && !isText) return;
      if (isImg) {
        if (imgCount >= 8) return;
        imgCount++;
      } else {
        if (docCount >= 6) return;
        if (isText && !isOoxml && !isPdf && !textNeedsHydration(aid)) return;
        docCount++;
      }
      seen.add(aid);
      toFetch.push(aid);
    };
    for (const c of ordered) {
      if (toFetch.length >= 12) break;
      const atts = Array.isArray(c.meta?.attachments) ? c.meta.attachments : [];
      for (const att of atts) {
        if (att?.assetId) tryQueue(att.assetId);
      }
      for (const m of c.text.matchAll(/\[\[file:assets\/([^\]]+)\]\]/g)) {
        tryQueue(m[1] || "");
      }
    }
    if (toFetch.length > 0) {
      fs.mkdirSync(assetsDir, { recursive: true, mode: 0o700 });
      const extractedByAsset = new Map<string, { text: string; sizeBytes: number }>();
      await Promise.all(
        toFetch.map(async (aid) => {
          try {
            const buf = await fetchImage(aid);
            const maxBytes = IMG_EXT_RE.test(aid) ? 5 * 1024 * 1024 : 25 * 1024 * 1024;
            if (!buf || buf.length === 0 || buf.length > maxBytes) return;
            fs.writeFileSync(path.join(assetsDir, aid), buf, { mode: 0o600 });
            if (OOXML_EXT_RE.test(aid) || TEXT_EXT_RE.test(aid)) {
              const fullText = OOXML_EXT_RE.test(aid)
                ? extractOoxmlText(aid, buf, 120_000)
                : extractTextExcerpt(aid, inferMimeType(aid), buf);
              if (fullText) {
                fs.writeFileSync(path.join(assetsDir, `${aid}.txt`), fullText, { mode: 0o600 });
                extractedByAsset.set(aid, { text: fullText, sizeBytes: buf.length });
              }
            }
          } catch {}
        }),
      );
      if (extractedByAsset.size > 0) {
        copy.cards = copy.cards.map((c) => {
          if (c.id === tinkId) return c;
          const prevAtts = Array.isArray(c.meta?.attachments) ? c.meta.attachments : [];
          let changed = false;
          const nextAtts: AttachmentItem[] = prevAtts.map((att) => {
            const got = att?.assetId ? extractedByAsset.get(att.assetId) : undefined;
            if (!got) return att;
            changed = true;
            return { ...att, textExcerpt: got.text };
          });
          const present = new Set(nextAtts.map((a) => a.assetId));
          for (const m of c.text.matchAll(/\[\[file:assets\/([^\]]+)\]\]/g)) {
            const aid = m[1] || "";
            const got = extractedByAsset.get(aid);
            if (!got || present.has(aid)) continue;
            present.add(aid);
            changed = true;
            nextAtts.push({
              assetId: aid,
              name: originalFilename(aid),
              mimeType: inferMimeType(aid),
              sizeBytes: got.sizeBytes,
              kind: "document",
              textExcerpt: got.text,
              createdAt: c.createdAt,
            });
          }
          if (!changed) return c;
          return { ...c, meta: { ...(c.meta ?? {}), attachments: nextAtts } };
        });
      }
    }
  }
  const allowMode = allowExplicitMode ?? !fenced;
  const workCwd = allowMode && parsed.agentSpec?.cwd ? resolveSafeWorkspaceCwd(parsed.agentSpec.cwd) ?? cwd : cwd;
  // Pre-fetch any linked Tinking Thoughts referenced in the prompt/chat or via portal cards on this Field
  // (using the user's authenticated runner token so private shared Thoughts are readable by any harness).
  const linkedSections: string[] = [];
  if (fetchLinkedField) {
    const refs = new Map<string, { h: string; f: string }>();
    const addRef = (rawH: string, rawF: string) => {
      const h = rawH.replace(/^@/, "").toLowerCase();
      const fSlug = rawF.replace(/[),.;:!?]+$/, "");
      if (!/^[a-z0-9][a-z0-9-]{0,30}$/.test(h) || !/^[a-z0-9][a-z0-9_-]{1,79}$/.test(fSlug)) return;
      if (ownerHandle && h === ownerHandle && fSlug === field) return;
      const key = `${h}/${fSlug}`;
      if (!refs.has(key) && refs.size < 5) refs.set(key, { h, f: fSlug });
    };
    const scanText = (txt: string) => {
      for (const m of txt.matchAll(/https?:\/\/tinking\.app\/@([a-z0-9][a-z0-9-]{0,30})\/([a-z0-9][a-z0-9_-]{1,79})/gi)) {
        addRef(m[1]!, m[2]!);
      }
      for (const m of txt.matchAll(/\[\[field:@?([a-z0-9][a-z0-9-]{0,30})\/([a-z0-9][a-z0-9_-]{1,79})\]\]/gi)) {
        addRef(m[1]!, m[2]!);
      }
      if (ownerHandle) {
        for (const m of txt.matchAll(/\[\[field:([a-z0-9][a-z0-9_-]{1,79})\]\]/gi)) {
          addRef(ownerHandle, m[1]!);
        }
      }
      for (const m of txt.matchAll(/(?:^|[\s(])@([a-z0-9][a-z0-9-]{0,30})\/(f-[a-z0-9_-]{2,64})\b/gi)) {
        addRef(m[1]!, m[2]!);
      }
    };
    scanText(card.text);
    for (const msg of (card.meta?.chatMessages ?? []).slice(-12)) {
      if (typeof msg?.text === "string") scanText(msg.text);
    }
    // Tier 3: respect sees scope for portal cards on the Field (wired vs box vs field vs none).
    const hasContextWire = copy.wires.some((w) => w.toId === tinkId && (w.kind === "context" || w.kind === "flow" || w.kind === "watch"));
    const scopeMode = resolveScopeMode(card, parsed, hasContextWire);
    if (scopeMode !== "none") {
      const wiredSourceIds = new Set(
        copy.wires
          .filter((w) => w.toId === tinkId && (w.kind === "context" || w.kind === "flow" || w.kind === "watch"))
          .map((w) => w.fromId),
      );
      for (const other of copy.cards) {
        if (other.id === tinkId || typeof other.text !== "string") continue;
        if (!other.text.includes("tinking.app/@") && !other.text.includes("[[field:")) continue;
        const inScope =
          scopeMode === "field" ||
          wiredSourceIds.has(other.id) ||
          (other.boxId && wiredSourceIds.has(other.boxId)) ||
          (scopeMode === "box" && Boolean(card.boxId && other.boxId === card.boxId));
        if (inScope) scanText(other.text);
      }
    }
    if (refs.size > 0) {
      const fetched = await Promise.all(
        [...refs.values()].map(async ({ h, f: fSlug }) => {
          try {
            const info = await fetchLinkedField(h, fSlug);
            return info ? { h, f: fSlug, ...info } : null;
          } catch {
            return null;
          }
        }),
      );
      let idx = 0;
      let totalLinkedImgs = 0;
      for (const item of fetched) {
        if (!item) continue;
        idx += 1;
        const fileName = `linked-${item.h}-${item.f}.md`;
        try {
          fs.writeFileSync(path.join(cwd, fileName), item.markdown, { mode: 0o600 });
          if (workCwd !== cwd) fs.writeFileSync(path.join(workCwd, fileName), item.markdown, { mode: 0o600 });
        } catch {}
        // Tier 2: download up to 8 prioritized images per linked Thought (12 max per run) into .field/linked-assets/
        const savedImgs: string[] = [];
        if (fetchLinkedImage && Array.isArray(item.images) && item.images.length > 0 && totalLinkedImgs < 12) {
          const imgBatch = item.images.slice(0, Math.min(8, 12 - totalLinkedImgs));
          const relDir = `.field/linked-assets/${item.h}-${item.f}`;
          const dirs = [path.join(cwd, relDir), ...(workCwd !== cwd ? [path.join(workCwd, relDir)] : [])];
          await Promise.all(
            imgBatch.map(async (aid) => {
              try {
                const buf = await fetchLinkedImage(item.h, item.f, aid);
                if (!buf || buf.length === 0 || buf.length > 4 * 1024 * 1024) return;
                for (const d of dirs) {
                  fs.mkdirSync(d, { recursive: true, mode: 0o700 });
                  fs.writeFileSync(path.join(d, aid), buf, { mode: 0o600 });
                }
                savedImgs.push(`${relDir}/${aid}`);
                totalLinkedImgs += 1;
              } catch {}
            }),
          );
        }
        linkedSections.push(item.markdown);
        const inlineBody =
          item.markdown.length <= 8000
            ? item.markdown
            : [
                `# Linked Thought: ${item.title} (https://tinking.app/@${item.h}/${item.f})`,
                `Status: Authenticated & fetched live (${item.cardCount} Tinks, ${item.boxCount} Boxes, ${item.wireCount ?? 0} Wires${savedImgs.length ? `, ${savedImgs.length} Images downloaded` : ""}).`,
                `Includes: full card text, live outputs, /chat transcripts, wires, authorship/provenance, voice/PDF/link metadata, recent History, and 2nd-hop portal links.`,
                `IMPORTANT: Do NOT curl or web-fetch this URL — its complete live content is already saved in \`${fileName}\` in your working directory (and appended to \`field-context.md\`). Read or search \`${fileName}\` directly.`,
                item.boxTitles.length ? `Boxes (${item.boxTitles.length}): ${item.boxTitles.join(" · ")}` : "",
                savedImgs.length ? `Downloaded images (inspect directly): ${savedImgs.join(", ")}` : "",
                item.subPortals?.length ? `2nd-hop linked Thoughts: ${item.subPortals.slice(0, 8).join(", ")}` : "",
                "",
                "--- Preview (first 3,500 chars) ---",
                item.markdown.slice(0, 3500),
              ]
                .filter(Boolean)
                .join("\n");
        const synId = `card_linked_${idx}_${item.f.slice(0, 12)}`;
        copy.cards.push({
          id: synId,
          text: inlineBody,
          x: -9000,
          y: -9000 - idx * 100,
          w: 360,
          h: 200,
          boxId: null,
          color: "paper",
          status: "idle",
          lastOutput: null,
          lastError: null,
          author: SERVICE_AUTHOR as Card["author"],
          adoptedHash: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          meta: { textOrigin: "model" },
        });
        copy.wires.push({
          id: `wire_linked_${idx}_${item.f.slice(0, 12)}`,
          fromId: synId,
          toId: tinkId,
          kind: "context",
          label: `Linked: ${item.title}`,
          author: SERVICE_AUTHOR as Card["author"],
          armedHash: null,
        });
      }
    }
  }
  fs.writeFileSync(path.join(storeDir, "fields", `${field}.field.json`), JSON.stringify(copy), { mode: 0o600 });
  // Write a clean, full-Field Markdown reference in cwd so agents with file tools (e.g. agy/claude)
  // can read or grep every card (plus coordinates, styles, attachments, and wires) on large Fields.
  try {
    const boxMap = new Map(copy.boxes.map((b) => [b.id, b.title || b.id]));
    const grouped = new Map<string, Card[]>();
    for (const c of copy.cards) {
      if (c.id === tinkId || c.id.startsWith("card_linked_")) continue;
      if (c.meta?.sourceStepId === tinkId && c.author !== "user") continue;
      const key = c.boxId && boxMap.has(c.boxId) ? `${boxMap.get(c.boxId)!} [${c.boxId}]` : "(Ungrouped)";
      const list = grouped.get(key) ?? [];
      list.push(c);
      grouped.set(key, list);
    }
    const md: string[] = [`# Field Context: ${copy.title || field} (${copy.cards.length} cards, ${copy.boxes.length} boxes, ${copy.wires.length} wires)\n`];
    const dna = analyzeBoardDna(copy, tinkId);
    if (dna) md.push(dna, "");
    for (const [group, list] of grouped) {
      md.push(`## ${group} (${list.length} cards)\n`);
      for (const c of list) {
        const cleanText = c.text.replace(/\[\[file:assets\/([^\]]+)\]\]/g, (_m, aid: string) =>
          IMG_EXT_RE.test(aid) ? `[Image: .field/assets/${aid}]` : `[Attachment: .field/assets/${aid}]`,
        );
        const vis = estimateVisualCardSize(c);
        const metaBits: string[] = [
          `pos=(${Math.round(c.x)}, ${Math.round(c.y)})`,
          `size=${Math.round(vis.w)}x${Math.round(vis.h)}`,
          `author=${c.author}`,
        ];
        if (c.boxId) metaBits.push(`box=${c.boxId}`);
        if (c.color && c.color !== "paper") metaBits.push(`color=${c.color}`);
        if (c.meta?.textStyle) metaBits.push(`textStyle=${JSON.stringify(c.meta.textStyle)}`);
        if (c.meta?.imageCardMode) metaBits.push(`frame=${c.meta.imageCardMode}`);
        if (c.meta?.attachments?.length) {
          metaBits.push(`files=[${c.meta.attachments.map((a) => `${a.originalName || a.name} (${a.kind})`).join(", ")}]`);
        }
        const attParts: string[] = [];
        for (const att of c.meta?.attachments ?? []) {
          if (att.textExcerpt) {
            attParts.push(`\n#### Attachment: ${att.name}\n${att.textExcerpt.slice(0, 60_000)}`);
          }
        }
        md.push(`### ${c.id} · ${metaBits.join(" · ")}\n${cleanText.trim()}${attParts.join("")}\n`);
      }
    }
    if (copy.wires.length > 0) {
      md.push(`## Wires (${copy.wires.length})\n`);
      for (const w of copy.wires.slice(0, 300)) {
        const lbl = w.label ? `${w.kind}: ${w.label}` : w.kind;
        md.push(`- ${w.id}: ${w.fromId} --[${lbl}]--> ${w.toId}`);
      }
      md.push("");
    }
    if (linkedSections.length > 0) {
      md.push("\n---\n# Linked Thoughts (Authenticated Live Context)\n", ...linkedSections);
    }
    fs.writeFileSync(path.join(cwd, "field-context.md"), md.join("\n"), { mode: 0o600 });
    if (workCwd !== cwd) fs.writeFileSync(path.join(workCwd, "field-context.md"), md.join("\n"), { mode: 0o600 });
  } catch {
    // non-fatal
  }
  const store = new FieldStore(storeDir);
  const before = store.load(field);
  const sup = new DispatchSupervisor(store, {
    defaultCwd: workCwd,
    deferExternalFields: true,
    allowExplicitMode: allowMode,
    ...(getVoiceState ? { getVoiceState } : {}),
    ...(onStream ? { onStream: (_f, _id, partial) => onStream(partial) } : {}),
    ...(onToolEvent ? { onToolEvent: (_f, _id, ev) => onToolEvent(ev) } : {}),
  });
  const onAbort = () => {
    try { sup.cancelCard(field, tinkId); } catch {}
  };
  if (signal?.aborted) {
    onAbort();
  } else {
    signal?.addEventListener("abort", onAbort, { once: true });
  }
  try {
    await sup.enqueue(field, tinkId, { origin: "manual", cwd: workCwd });
    await sup.waitForIdle(field);
  } finally {
    signal?.removeEventListener("abort", onAbort);
  }
  const after = store.loadReadOnly(field);
  const done = after.cards.find((c) => c.id === tinkId) ?? sup.lastFinished.get(`${field}:${tinkId}`) ?? card;
  return { out: outOf(done), adds: addsOf(before, after, storeDir, !fenced, tinkId) };
}

/** Who everything but the approved Tink is written by on the runner's copy: not the owner, so untrusted. */
export const SERVICE_AUTHOR = "agent:tinking-service";

/**
 * The copy of a cloud Field an AI Tink runs on here. Everything on it but the approved Tink came from the
 * service, so none of it is the owner's: every other Tink, box and wire is marked as another's (the engine
 * then gives it to the AI as untrusted notes and withholds the tools that could send content out). The
 * approved Tink keeps its text and author and nothing else of what the service stored on it (no session,
 * no chat, no attachments). Paused, with its outgoing wires taken off: nothing after it runs here.
 */
/** Only the target Tink's safe conversational state (chat turns or follow-up marker), never sessions or attachments. */
function targetMeta(c: Card): Card["meta"] {
  const m: NonNullable<Card["meta"]> = {};
  if (parseCard(c.text).kind === "chat" && Array.isArray(c.meta?.chatMessages)) {
    m.chatMessages = c.meta.chatMessages
      .filter((msg) => msg && (msg.role === "user" || msg.role === "assistant") && typeof msg.text === "string")
      .slice(-60)
      .map((msg) => ({
        id: typeof msg.id === "string" ? msg.id.slice(0, 64) : "",
        role: msg.role,
        text: msg.text.slice(0, 12_000),
        ...(typeof msg.author === "string" && /^[a-z0-9][a-z0-9-]{1,30}$/.test(msg.author) ? { author: msg.author } : {}),
        createdAt: typeof msg.createdAt === "string" ? msg.createdAt.slice(0, 40) : "",
      }));
  }
  if (c.meta?.conjure === true) m.conjure = true;
  if (c.meta?.chatAiMode === "auto" || c.meta?.chatAiMode === "mention") m.chatAiMode = c.meta.chatAiMode;
  if (typeof c.meta?.ownFollowUp === "string" && c.meta.ownFollowUp.length <= 128) {
    m.ownFollowUp = c.meta.ownFollowUp;
  }
  return m;
}

export function runnerCopy(doc: FieldDocument, field: string, tinkId: string): FieldDocument {
  const other = <T extends { author?: unknown }>(x: T): T => ({ ...x, author: SERVICE_AUTHOR });
  return {
    ...doc,
    name: field,
    autoDispatchPaused: true,
    cards: doc.cards.map((c) =>
      c.id === tinkId
        ? { ...c, author: "user" as Card["author"], meta: targetMeta(c), status: "idle" as Card["status"], lastOutput: null, lastError: null }
        : { ...other(c), adoptedHash: null, meta: { ...(c.meta ?? {}), textOrigin: "model" } as Card["meta"] },
    ),
    boxes: doc.boxes.map((b) => ({ ...other(b), titleOrigin: "model" }) as typeof b),
    wires: doc.wires.filter((w) => w.fromId !== tinkId).map((w) => ({ ...other(w), armedHash: null }) as typeof w),
  };
}

/**
 * The copy a run by trust uses: the Field as the service gave it, authors and all (decision: full AI tools in
 * trusted mode). Still paused, downstream runnable outgoing wires off, and nothing of what was stored on the Tink.
 * Passive pointing wires (from this Tink to a Box or non-actionable note/media/data card) are preserved so the
 * engine can resolve what the owner pointed the prompt at.
 */
export function trustedCopy(doc: FieldDocument, field: string, tinkId: string): FieldDocument {
  const boxIds = new Set(doc.boxes.map((b) => b.id));
  const cardById = new Map(doc.cards.map((c) => [c.id, c]));
  const keepWire = (w: FieldDocument["wires"][number]): boolean => {
    if (w.fromId !== tinkId) return true;
    if (boxIds.has(w.toId)) return true;
    const target = cardById.get(w.toId);
    if (!target) return false;
    const k = parseCard(target.text).kind;
    return k === "idea" || k === "data" || k === "result";
  };
  return {
    ...doc,
    name: field,
    autoDispatchPaused: true,
    cards: doc.cards.map((c) => (c.id === tinkId ? { ...c, author: "user" as Card["author"], meta: targetMeta(c), status: "idle" as Card["status"], lastOutput: null, lastError: null } : c)),
    wires: doc.wires.filter(keepWire),
  };
}

/** A /sh run's environment: only these, never the runner's own (its tokens, keys and paths). */
export function shellEnv(cwd: string): Record<string, string> {
  return {
    PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
    HOME: cwd,
    LANG: process.env.LANG || "en_US.UTF-8",
    TERM: "dumb",
  };
}

/**
 * What this computer tells the service about its trust, for the account's Computers list and the Field pages
 * to show (display only): every Field ("none" | "ai" | "all") and until when, and the Fields trusted one by one.
 */
export function computerShows(trust: RunnerTrust[], handle: string, now: number): { all: "none" | "ai" | "all"; until: number | null; fields: Record<string, { scope: "ai" | "all"; until: number | null }> } {
  const live = trust.filter((t) => t.until === null || t.until > now);
  const all = live.filter((t) => t.all && t.account === handle).sort((a, b) => (a.scope === "all" ? -1 : 1) - (b.scope === "all" ? -1 : 1))[0];
  const fields: Record<string, { scope: "ai" | "all"; until: number | null }> = {};
  for (const t of live) {
    if (!t.field || !t.field.startsWith(`${handle}/`) || Object.keys(fields).length >= 50) continue;
    fields[t.field.slice(handle.length + 1)] = { scope: t.scope, until: t.until };
  }
  return { all: all ? all.scope : "none", until: all ? all.until : null, fields };
}

/** Compact summary of AI harnesses available on this computer (for the cloud composer). */
function runnerAiSummary(): Array<{ id: string; name: string; defaultModel: string; models: Array<{ id: string; label: string; efforts?: string[] }>; efforts: string[]; defaultEffort: string | null }> {
  return getHarnessCatalog()
    .filter((h) => h.available && RUNNER_HARNESSES.has(h.id))
    .map((h) => ({
      id: h.id,
      name: h.name,
      defaultModel: h.defaultModel,
      models: h.models.slice(0, 20).map((m) => ({ id: m.id, label: m.label, ...(m.efforts ? { efforts: m.efforts } : {}) })),
      efforts: h.efforts,
      defaultEffort: h.defaultEffort ?? null,
    }));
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
  /** When each signature ran by an always-yes or by trust (this process's memory): its pace. */
  const ran = new Map<string, number[]>();
  /** When runs by trust went on this computer in the last hour (from the log, then as they go). */
  const t0 = Date.now();
  const trusted: number[] = readRunLog(dataDir, RUN_LOG.keep).filter((e) => e.by === "trust").map((e) => Date.parse(e.at)).filter((t) => t > t0 - 3_600_000);
  /** Field titles from the last list (for a trust request's line). */
  const titles = new Map<string, string>();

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
    const now = Date.now();
    const decision = decideRun({ doc, handle: c.handle, field: c.field, accountHandle: cl.handle, yes: f, now, request: { handle: c.handle, field: c.field, tinkId: a.tinkId, ...(typeof a.sig === "string" ? { signatureSeen: a.sig } : {}) } });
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
          x.pending.push({ ...p, id: p.signature.slice(0, 12), at: new Date().toISOString() });
          x.pending = x.pending.slice(-100);
        });
        log(`${c.field}/${a.tinkId}: waiting for your yes (tinking runner pending)`);
      }
      if (a.s !== "waiting") send(c, { t: "wait", tinkId: a.tinkId });
      return;
    }
    // An always-yes and trust are held to a pace here: a service cannot make a Tink run again and again.
    if (decision.grant !== "once" && !alwaysCapOk(ran.get(decision.signature) ?? [], now)) {
      log(`${c.field}/${a.tinkId}: not run: too often`);
      send(c, { t: "fail", tinkId: a.tinkId, why: RUNNER_SAY.tooOften(f.name) });
      return;
    }
    if (decision.grant === "trust" && !trustCapOk(trusted, now)) {
      log(`${c.field}/${a.tinkId}: not run: 600 an hour without asking`);
      send(c, { t: "fail", tinkId: a.tinkId, why: RUNNER_SAY.trustTooOften(f.name) });
      return;
    }
    // Run: take the request first (one runner of the account runs it), then use up a "once".
    const card = doc.cards.find((x) => x.id === a.tinkId)!;
    const claim = await ask(c, { t: "claim", tinkId: a.tinkId, sig: textBase(card.text) }, `claim:${a.tinkId}`);
    if (!claim || claim.ok !== true) return;
    if (decision.grant === "once") updateRunner(dataDir, (x) => void delete x.yes[decision.signature]);
    const t = Date.now();
    ran.set(decision.signature, [...(ran.get(decision.signature) ?? []).filter((x) => x > t - 3_600_000), t]);
    if (decision.grant === "trust") {
      trusted.push(t);
      while (trusted.length && trusted[0]! <= t - 3_600_000) trusted.shift();
    }
    const logged = (status: string) => {
      try {
        appendRunLog(dataDir, { at: new Date(t).toISOString(), field: fieldKey(cl.handle, c.field), title: typeof doc.title === "string" ? doc.title.slice(0, 120) : c.field, tink: a.tinkId, kind: decision.kind, line: (card.text.split("\n")[0] ?? "").slice(0, 200), by: decision.grant, status });
      } catch {
        // the log is a record, never a reason not to finish
      }
    };
    updateRunner(dataDir, (x) => {
      x.pending = x.pending.filter((p) => p.signature !== decision.signature);
    });
    log(`${c.field}/${a.tinkId}: running${decision.grant === "trust" ? " (without asking: trusted)" : ""}`);
    const beat = setInterval(() => send(c, { t: "beat", tinkId: a.tinkId }), RUNNER_LIMITS.beatMs);
    let lastStreamAt = 0;
    // Find any /sh cards wired to this card (or sharing its Box) so agent shell commands mirror live into them.
    const wiredShIds = c.handle === cl.handle
      ? doc.cards
          .filter((sc) => {
            if (sc.id === a.tinkId || parseCard(sc.text).kind !== "shell") return false;
            const wired = doc.wires.some((w) => (w.fromId === a.tinkId && w.toId === sc.id) || (w.fromId === sc.id && w.toId === a.tinkId));
            const sameBox = Boolean(card.boxId && sc.boxId && card.boxId === sc.boxId);
            return wired || sameBox;
          })
          .map((sc) => sc.id)
      : [];
    let shMirrorBuf = "";
    let shMirrorCmd = "";
    const runCtrl = new AbortController();
    c.aborts.set(a.tinkId, runCtrl);
    try {
      const lastChatMsg = Array.isArray(card.meta?.chatMessages) && card.meta.chatMessages.length
        ? card.meta.chatMessages[card.meta.chatMessages.length - 1]
        : null;
      const isSharedOwnTink =
        c.handle !== cl.handle &&
        (card.author === `agent:${cl.handle}` ||
          (parseCard(card.text).kind === "chat" && lastChatMsg?.role === "user" && lastChatMsg.author === cl.handle));
      const { out, adds } = await runTink(dataDir, c.field, doc, a.tinkId, decision.input, {
        fenced: c.handle !== cl.handle ? true : fencedFor(decision.grant),
        allowExplicitMode: c.handle === cl.handle ? !fencedFor(decision.grant) : isSharedOwnTink,
        ownerHandle: c.handle,
        signal: runCtrl.signal,
        getVoiceState: (fName, cid) => speech.getVoiceState(`chat:${c.handle}/${fName}:${cid}`) ?? speech.getVoiceState(`chat:${fName}:${cid}`),
        fetchLinkedField: async (targetHandle, targetField) => {
          const url = `${cl.api}/api/runner/read-field?handle=${encodeURIComponent(targetHandle)}&field=${encodeURIComponent(targetField)}`;
          const r = await fetch(url, {
            headers: { authorization: `Bearer ${f.token}` },
            signal: AbortSignal.timeout(15_000),
          });
          if (!r.ok) return null;
          const j = (await r.json().catch(() => null)) as {
            ok?: boolean;
            title?: string;
            cardCount?: number;
            boxCount?: number;
            wireCount?: number;
            boxTitles?: string[];
            images?: string[];
            subPortals?: string[];
            markdown?: string;
          } | null;
          if (!j?.ok || typeof j.markdown !== "string") return null;
          return {
            title: j.title || targetField,
            cardCount: j.cardCount ?? 0,
            boxCount: j.boxCount ?? 0,
            wireCount: j.wireCount ?? 0,
            boxTitles: Array.isArray(j.boxTitles) ? j.boxTitles : [],
            images: Array.isArray(j.images) ? j.images : [],
            subPortals: Array.isArray(j.subPortals) ? j.subPortals : [],
            markdown: j.markdown,
          };
        },
        fetchLinkedImage: async (targetHandle, targetField, assetId) => {
          const url = `${cl.api}/api/live/${encodeURIComponent(targetHandle)}/${encodeURIComponent(targetField)}/runner/file/${encodeURIComponent(assetId)}`;
          const r = await fetch(url, {
            headers: { authorization: `Bearer ${f.token}` },
            signal: AbortSignal.timeout(10_000),
          });
          if (!r.ok) return null;
          const ab = await r.arrayBuffer();
          return Buffer.from(ab);
        },
        fetchImage: async (assetId) => {
          const url = `${cl.api}/api/live/${encodeURIComponent(c.handle)}/${encodeURIComponent(c.field)}/runner/file/${encodeURIComponent(assetId)}`;
          const r = await fetch(url, {
            headers: { authorization: `Bearer ${f.token}` },
            signal: AbortSignal.timeout(25_000),
          });
          if (!r.ok) return null;
          const ab = await r.arrayBuffer();
          return Buffer.from(ab);
        },
        onStream: (partial) => {
          const nowMs = Date.now();
          if (nowMs - lastStreamAt < 180) return;
          lastStreamAt = nowMs;
          send(c, { t: "stream", tinkId: a.tinkId, text: partial.slice(0, 2000) });
        },
        ...(wiredShIds.length > 0
          ? {
              onToolEvent: (ev: HarnessToolEvent) => {
                if (ev.command) {
                  shMirrorCmd = ev.command;
                  if (ev.state === "running") {
                    shMirrorBuf = `${shMirrorBuf ? `${shMirrorBuf}\n\n` : ""}$ ${ev.command}\n…`;
                  }
                }
                if (ev.state !== "running") {
                  const chunk = ev.error ? `Error: ${ev.error}` : (ev.output || "(done)");
                  if (shMirrorBuf.endsWith("\n…")) shMirrorBuf = shMirrorBuf.slice(0, -2) + `\n${chunk}`;
                  else shMirrorBuf = `${shMirrorBuf ? `${shMirrorBuf}\n` : ""}${chunk}`;
                }
                const trimmed = shMirrorBuf.slice(-16_000);
                const status = ev.state === "running" ? "running" : ev.state === "error" ? "error" : "ran";
                for (const shId of wiredShIds) {
                  send(c, { t: "sh_mirror", tinkId: shId, sourceId: a.tinkId, command: shMirrorCmd.slice(0, 300), output: trimmed, status });
                }
              },
            }
          : {}),
      });
      logged(out.status);
      // Execute any <new-field> or <to-field> blocks emitted by /chat against tinking.app.
      if (out.status === "ran" && typeof out.lastOutput === "string" && /<(?:new-field|to-field)\b/i.test(out.lastOutput)) {
        const processed = await applyExternalFieldBlocks(out.lastOutput, cl, f, "agent:chat");
        out.lastOutput = processed;
        const cm = out.meta?.chatMessages;
        if (Array.isArray(cm) && cm.length > 0) {
          const last = cm[cm.length - 1] as { role?: string; text?: string };
          if (last && last.role === "assistant") last.text = processed;
        }
      }
      // Upload any real local assets (images, PDFs, 3D STLs, SVGs) attached by a trusted run before sending `{ t: "done" }`.
      const { uploadAssets, ...wireAdds } = adds;
      if (Array.isArray(uploadAssets) && uploadAssets.length > 0 && c.handle === cl.handle && typeof fetch === "function") {
        for (const asset of uploadAssets) {
          try {
            const bytes = fs.readFileSync(asset.filePath);
            const upUrl = `${cl.api}/api/live/${encodeURIComponent(c.handle)}/${encodeURIComponent(c.field)}/runner/file/${encodeURIComponent(asset.assetId)}`;
            const upRes = await fetch(upUrl, {
              method: "PUT",
              headers: {
                authorization: `Bearer ${f.token}`,
                "content-type": asset.mimeType,
                "x-sha256": asset.sha256,
              },
              body: new Uint8Array(bytes),
              signal: AbortSignal.timeout(30_000),
            });
            if (!upRes.ok) {
              log(`${c.field}/${a.tinkId}: asset upload ${asset.assetId} returned ${upRes.status}`);
            }
          } catch (upErr) {
            log(`${c.field}/${a.tinkId}: asset upload ${asset.assetId} failed: ${upErr instanceof Error ? upErr.message : String(upErr)}`);
          }
        }
      }
      let msg = JSON.stringify({ t: "done", tinkId: a.tinkId, out, adds: wireAdds });
      if (Buffer.byteLength(msg) > RUNNER_LIMITS.messageBytes) {
        // Too big for one message: the output is cut further and the answer's Tinks are left out.
        out.lastOutput = typeof out.lastOutput === "string" ? out.lastOutput.slice(0, 20_000) + RUNNER_SAY.cut(20_000) : null;
        out.meta = { receipt: out.meta.receipt, outputOrigin: out.meta.outputOrigin };
        msg = JSON.stringify({ t: "done", tinkId: a.tinkId, out, adds: { cards: [], boxes: [], wires: [] } });
      }
      const r = await ask(c, JSON.parse(msg), `done:${a.tinkId}`);
      log(`${c.field}/${a.tinkId}: ${out.status}${r && r.t === "no" ? ` (not kept: ${String(r.why)})` : ""}`);
      // Immediately trigger background /browser screenshot capture if the run added or edited any /browser cards.
      const touchedBrowser = [...(wireAdds.cards ?? []), ...(wireAdds.moves ?? [])].some(
        (x) => typeof x.text === "string" && /^\s*\/(?:browser|web)\s+https?:\/\//i.test(x.text),
      );
      if (touchedBrowser && r && r.t !== "no") {
        shotScannedRevs.delete(`${c.handle}/${c.field}`);
        void syncBrowserShots([{ handle: c.handle, field: c.field, rev: Date.now() }], cl, f);
      }
    } catch (e) {
      const why = `The run did not finish on ${f.name}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300);
      logged("did not finish");
      send(c, { t: "fail", tinkId: a.tinkId, why });
    } finally {
      c.aborts.delete(a.tinkId);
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

  /**
   * The Field's owner asked from the website for this computer to trust the Field: it waits here as a request.
   * Nothing in it is used but the Field it came on (the socket's own); what and how long are chosen here.
   */
  function trustAsked(c: FieldConn, at: number): void {
    const cl = cloud();
    if (!cl || !Number.isFinite(at)) return;
    const signature = sha256(JSON.stringify({ trustAsk: fieldKey(cl.handle, c.field), at }));
    const f = readRunner(dataDir);
    if (!Object.prototype.hasOwnProperty.call(f.no, signature) && !f.pending.some((p) => p.signature === signature)) {
      updateRunner(dataDir, (x) => {
        x.pending = x.pending.filter((p) => !(p.kind === "trust" && p.handle === cl.handle && p.field === c.field));
        x.pending.push({ id: signature.slice(0, 12), signature, at: new Date().toISOString(), handle: cl.handle, field: c.field, title: titles.get(c.field) ?? c.field, tinkId: "", kind: "trust", firstLine: "", text: "", writtenBy: "the website" });
        x.pending = x.pending.slice(-100);
      });
      log(`${c.field}: trust asked from the website (tinking runner pending)`);
    }
    send(c, { t: "trust_seen" });
  }

  function join(handle: string, field: string): void {
    const f = readRunner(dataDir);
    const cl = cloud();
    if (!f.token || !cl) return;
    const connKey = `${handle}/${field}`;
    const url = `${cl.api.replace(/^http/, "ws")}/api/live/${encodeURIComponent(handle)}/${encodeURIComponent(field)}/runner`;
    let ws: RunnerSocket;
    try {
      ws = deps.connect(url, auth(f));
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
      return;
    }
    const c: FieldConn = { handle, field, key: connKey, ws, open: false, asks: [], busy: new Set(), aborts: new Map(), waits: new Map(), n: 0, lastSeen: Date.now(), shown: "" };
    conns.set(connKey, c);
    ws.onopen = () => {
      c.open = true;
      // The trust here, for the Field's pages to show (the service only shows it: it never decides by it).
      const sh = { ...trustShown(readRunner(dataDir).trust, cl.handle, field, Date.now()), ai: runnerAiSummary() };
      c.shown = JSON.stringify(sh);
      send(c, { t: "hi", ...sh });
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
        const activeIds = new Set(c.asks.map((a) => a.tinkId));
        for (const [tid, ctrl] of c.aborts) {
          if (!activeIds.has(tid)) ctrl.abort();
        }
        if (m.trust && typeof m.trust === "object" && typeof (m.trust as { at?: unknown }).at === "number") trustAsked(c, (m.trust as { at: number }).at);
        review(c);
      } else if (m.t === "bye") {
        log(`${field}: ${String(m.why ?? "closed")}`);
      }
    };
    const gone = () => {
      if (conns.get(connKey) === c) conns.delete(connKey);
      c.open = false;
    };
    ws.onclose = gone;
    ws.onerror = gone;
  }

  function parseExternalBlocks(body: string, author: string): {
    boxes: Array<{ id?: string; title: string; color?: string; border?: unknown; x?: number; y?: number; w?: number; h?: number }>;
    cards: Array<{ id?: string; text: string; boxId?: string | null; boxTitle?: string; color?: string; role?: "hero"; x?: number; y?: number; w?: number }>;
    wires: Array<{ fromId: string; toId: string; kind: string; label?: string }>;
    anchor?: string;
    backdrop?: string;
    autoLayout: boolean;
  } {
    let backdrop: string | undefined;
    const cleanedBody = body.replace(/^\s*\[backdrop\s*[=:]\s*([^\]]+)\]\s*$/gim, (_m, v: string) => {
      if (!backdrop) backdrop = v.trim().slice(0, 40);
      return "";
    });
    const safeBody = takeDrawings(cleanedBody, (svg) => (svg.length <= 10_500 ? safeDrawing(svg) : null));
    const nowIso = new Date().toISOString();
    const virtualAsker: Card = {
      id: "card_virtual_asker",
      text: "/chat",
      x: 80,
      y: 80,
      w: 0,
      h: 0,
      boxId: null,
      author: "user",
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const virtualDoc: FieldDocument = {
      name: "_new",
      version: 1,
      cards: [virtualAsker],
      boxes: [],
      wires: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const ops = answerOps(virtualDoc, virtualAsker, safeBody, author as Card["author"], undefined, [], {}, { dissolve: true });
    if (ops && ((ops.cards?.length ?? 0) > 0 || (ops.boxes?.length ?? 0) > 0)) {
      const boxes = (ops.boxes ?? []).map((b) => ({
        id: b.id,
        title: b.title ?? "Box",
        ...(b.color ? { color: b.color } : {}),
        ...(b.border ? { border: b.border } : {}),
        ...(typeof b.x === "number" ? { x: b.x } : {}),
        ...(typeof b.y === "number" ? { y: b.y } : {}),
        ...(typeof b.w === "number" ? { w: b.w } : {}),
        ...(typeof b.h === "number" ? { h: b.h } : {}),
      }));
      const cards = (ops.cards ?? []).map((c) => ({
        id: c.id,
        text: c.text ?? "",
        ...(c.boxId ? { boxId: c.boxId } : {}),
        ...(c.color ? { color: c.color } : {}),
        ...(c.meta?.role === "hero" ? { role: "hero" as const } : {}),
        ...(typeof c.x === "number" ? { x: c.x } : {}),
        ...(typeof c.y === "number" ? { y: c.y } : {}),
        ...(typeof c.w === "number" ? { w: c.w } : {}),
      }));
      const wires = (ops.wires ?? [])
        .filter((w) => w.fromId !== virtualAsker.id && w.toId !== virtualAsker.id)
        .map((w) => ({
          fromId: w.fromId,
          toId: w.toId,
          kind: w.kind || "context",
          ...(w.label ? { label: w.label } : {}),
        }));
      const hero = cards.find((c) => c.role === "hero") ?? cards[0];
      return { boxes, cards, wires, ...(hero?.id ? { anchor: hero.id } : {}), ...(backdrop ? { backdrop } : {}), autoLayout: false };
    }
    return { boxes: [], cards: [], wires: [], ...(backdrop ? { backdrop } : {}), autoLayout: true };
  }

  async function applyExternalFieldBlocks(
    reply: string,
    cl: { api: string; handle: string },
    f: ReturnType<typeof readRunner>,
    author: string,
  ): Promise<string> {
    const notes: string[] = [];
    const nfRe = /<new-field\b([^>]*)>([\s\S]*?)<\/new-field>/gi;
    for (const m of reply.matchAll(nfRe)) {
      const attrs = m[1] || "";
      const titleMatch = attrs.match(/title=["']([^"']{1,120})["']/i);
      const backdropAttr = attrs.match(/backdrop=["']([^"']{1,40})["']/i)?.[1]?.trim();
      const title = (titleMatch?.[1] || "Untitled").trim();
      const { boxes, cards, wires, anchor, backdrop, autoLayout } = parseExternalBlocks(m[2] || "", author);
      const effBackdrop = backdropAttr || backdrop;
      try {
        const res = await fetch(`${cl.api}/api/runner/create-field`, {
          method: "POST",
          headers: { ...auth(f), "content-type": "application/json" },
          body: JSON.stringify({
            title,
            boxes,
            cards,
            wires,
            autoLayout,
            ...(anchor ? { anchor } : {}),
            ...(effBackdrop ? { backdrop: effBackdrop } : {}),
            author,
          }),
          signal: AbortSignal.timeout(15_000),
        });
        const data = (await res.json().catch(() => null)) as { ok?: boolean; title?: string; url?: string; addedCount?: number; error?: string } | null;
        if (res.ok && data?.ok && data.url) {
          notes.push(`Created new Thought **[${data.title || title}](${data.url})** (${data.addedCount ?? cards.length} Tinks).`);
        } else {
          notes.push(`Could not create new Thought "${title}": ${data?.error || `HTTP ${res.status}`}.`);
        }
      } catch (e) {
        notes.push(`Could not create new Thought "${title}": ${e instanceof Error ? e.message : String(e)}.`);
      }
    }
    const tfRe = /<to-field\b([^>]*)>([\s\S]*?)<\/to-field>/gi;
    for (const m of reply.matchAll(tfRe)) {
      const attrs = m[1] || "";
      const fieldMatch = attrs.match(/field=["']([a-z0-9_-]{2,64})["']/i);
      const handleMatch = attrs.match(/handle=["']@?([a-z0-9_-]{1,40})["']/i);
      const fieldId = fieldMatch?.[1] || "";
      if (!fieldId) continue;
      const { boxes, cards, wires } = parseExternalBlocks(m[2] || "", author);
      if (cards.length === 0 && boxes.length === 0) continue;
      try {
        const res = await fetch(`${cl.api}/api/runner/add-to-field`, {
          method: "POST",
          headers: { ...auth(f), "content-type": "application/json" },
          body: JSON.stringify({ handle: handleMatch?.[1] || undefined, field: fieldId, boxes, cards, wires, author }),
          signal: AbortSignal.timeout(15_000),
        });
        const data = (await res.json().catch(() => null)) as { ok?: boolean; title?: string; url?: string; addedCount?: number; error?: string } | null;
        if (res.ok && data?.ok && data.url) {
          notes.push(`Added ${data.addedCount ?? cards.length} Tinks to **[${data.title || fieldId}](${data.url})**.`);
        } else {
          notes.push(`Could not add Tinks to ${fieldId}: ${data?.error || `HTTP ${res.status}`}.`);
        }
      } catch (e) {
        notes.push(`Could not add Tinks to ${fieldId}: ${e instanceof Error ? e.message : String(e)}.`);
      }
    }
    const cleaned = reply
      .replace(/<new-field\b[^>]*>[\s\S]*?<\/new-field>/gi, "")
      .replace(/<to-field\b[^>]*>[\s\S]*?<\/to-field>/gi, "")
      .trim();
    return [cleaned, ...notes].filter(Boolean).join("\n\n");
  }

  const speech = getSpeechManager(dataDir, log);
  const sideBusy = new Set<string>();
  const sideAborts = new Map<string, AbortController>();
  function runSideChat(
    sr: { id: string; title?: string; prompt: string; harness?: string; model?: string; voice?: boolean; voiceLang?: string; conv?: string },
    cl: { api: string; handle: string },
    f: ReturnType<typeof readRunner>,
  ): void {
    if (!sr.id || sideBusy.has(sr.id)) return;
    sideBusy.add(sr.id);
    const ctrl = new AbortController();
    sideAborts.set(sr.id, ctrl);
    void (async () => {
      const doneUrl = `${cl.api}/api/runner/side-done`;
      const streamUrl = `${cl.api}/api/runner/side-stream`;
      const postDone = async (payload: Record<string, unknown>) => {
        await fetch(doneUrl, {
          method: "POST",
          headers: { ...auth(f), "content-type": "application/json" },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(10_000),
        }).catch(() => {});
      };
      try {
        const catalog = getHarnessCatalog(true);
        const pickEntry =
          (sr.harness ? catalog.find((h) => h.id === sr.harness && h.available && RUNNER_HARNESSES.has(h.id)) : null) ||
          catalog.find((h) => h.available && RUNNER_HARNESSES.has(h.id));
        const adapter = pickEntry ? getHarnessAdapter(pickEntry.id) : undefined;
        if (!adapter || !adapter.available) {
          await postDone({ id: sr.id, error: "No AI agent is available on your computer." });
          return;
        }
        const model = sr.model && (adapter.id === "ollama" || adapter.models.some((m) => m.id === sr.model)) ? sr.model : adapter.defaultModel;
        const cwd = path.join(dataDir, "runner", "_sidechat");
        fs.mkdirSync(cwd, { recursive: true });
        log(`side-chat/${sr.id}: running (${adapter.id}, ${model})`);
        const voiceSt = sr.conv ? speech.getVoiceState(sr.conv) : null;
        const voiceActive = Boolean(sr.voice || voiceSt?.active);
        const voiceNote = voiceActive ? `\n\n[Voice Mode Active]\n${buildVoicePrompt(sr.voiceLang || voiceSt?.language)}` : "";
        const sidePrompt =
          `${sr.prompt}${voiceNote}\n\n` +
          `[Creating New Thoughts & Tinks]\n` +
          `- If the user asks you to create a new Thought (Field) with Tinks on their profile, include <new-field title="Thought Title">...</new-field> at the end of your reply (put --- on its own line between separate Tinks, optionally headed by === Box Title).\n` +
          `- If the user asks you to add Tinks to an existing Thought by id (e.g. f-abc12), include <to-field field="f-abc12">...</to-field> (optional handle="@name").`;
        let lastStreamMs = 0;
        const res = await adapter.run({
          cardId: sr.id,
          fieldName: "_sidechat",
          prompt: sidePrompt,
          model,
          effort: adapter.defaultEffort ?? null,
          sessionId: null,
          resumed: false,
          turn: 1,
          cwd,
          signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(180_000)]),
          withholdTools: ["write", "network"],
          onStream: (partial) => {
            if (ctrl.signal.aborted) return;
            const nowMs = Date.now();
            if (nowMs - lastStreamMs < 180) return;
            lastStreamMs = nowMs;
            void fetch(streamUrl, {
              method: "POST",
              headers: { ...auth(f), "content-type": "application/json" },
              body: JSON.stringify({ id: sr.id, partial: partial.slice(0, 24_000) }),
              signal: AbortSignal.timeout(5_000),
            })
              .then((r) => (r.ok ? r.json().catch(() => null) : null))
              .then((j: { cancel?: boolean } | null) => {
                if (j?.cancel) ctrl.abort();
              })
              .catch(() => {});
          },
        });
        if (ctrl.signal.aborted) {
          log(`side-chat/${sr.id}: cancelled`);
          return;
        }
        const finalReply = /<(?:new-field|to-field)\b/i.test(res.output)
          ? await applyExternalFieldBlocks(res.output, cl, f, `agent:${adapter.id}`)
          : res.output;
        log(`side-chat/${sr.id}: ran`);
        await postDone({ id: sr.id, reply: finalReply, model, harness: adapter.id });
      } catch (e) {
        if (ctrl.signal.aborted) {
          log(`side-chat/${sr.id}: cancelled`);
        } else {
          log(`side-chat/${sr.id}: error`);
          await postDone({ id: sr.id, error: e instanceof Error ? e.message : String(e) });
        }
      } finally {
        sideAborts.delete(sr.id);
        sideBusy.delete(sr.id);
      }
    })();
  }

  // Persistent outbound Voice Hub socket to tinking.app so MacBook & iPhone browsers can setup/control
  // pi-speech and open sub-20ms full-duplex voice rooms through the user's computer without port forwarding.
  let voiceHubWs: (RunnerSocket & { binaryType?: string; send(d: string | Uint8Array): void }) | null = null;
  let voiceHubOpen = false;
  let voiceHubRetry: NodeJS.Timeout | null = null;
  const activeVoiceBridges = new Set<() => void>();
  const sendVoiceStatus = () => {
    if (!voiceHubOpen || !voiceHubWs) return;
    const f = readRunner(dataDir);
    try {
      voiceHubWs.send(JSON.stringify({ t: "status", runnerName: f.name, ...speech.status() }));
    } catch {}
  };
  const offSpeechStatus = speech.onStatus(() => sendVoiceStatus());

  function bridgeVoiceRoom(roomId: string, conv: string, user: string, cl: { api: string; handle: string }, f: RunnerFile): void {
    const W = (globalThis as unknown as { WebSocket: new (u: string, o?: unknown) => RunnerSocket & { binaryType?: string; send(d: string | Uint8Array): void } }).WebSocket;
    let relay: (RunnerSocket & { binaryType?: string; send(d: string | Uint8Array): void }) | null = null;
    let upstream: ReturnType<typeof speech.openRoomUpstream> | null = null;
    let closed = false;
    const cleanup = () => {
      if (closed) return;
      closed = true;
      activeVoiceBridges.delete(cleanup);
      try { upstream?.close(1000, ""); } catch {}
      try { relay?.close(); } catch {}
    };
    activeVoiceBridges.add(cleanup);
    try {
      const url = `${cl.api.replace(/^http/, "ws")}/api/voice/runner?room=${encodeURIComponent(roomId)}&conv=${encodeURIComponent(conv)}`;
      relay = new W(url, { headers: auth(f) });
      relay.binaryType = "arraybuffer";
      const earlyOut: Array<string | Uint8Array> = [];
      let relayOpen = false;
      const toRelay = (data: string | Uint8Array) => {
        if (closed || !relay) return;
        if (relayOpen) {
          try { relay.send(data); } catch {}
        } else if (earlyOut.length < 64) {
          earlyOut.push(data);
        }
      };
      upstream = speech.openRoomUpstream({
        roomId,
        conv,
        userId: user || cl.handle,
        userName: user || cl.handle,
        onText: (json) => toRelay(json),
        onBinary: (buf) => toRelay(buf),
        onClose: () => cleanup(),
      });
      relay.onopen = () => {
        relayOpen = true;
        for (const item of earlyOut.splice(0)) {
          try { relay!.send(item); } catch {}
        }
      };
      relay.onmessage = (ev: { data: unknown }) => {
        if (closed || !upstream) return;
        if (typeof ev.data === "string") {
          upstream.sendText(ev.data);
        } else if (ev.data instanceof ArrayBuffer) {
          upstream.sendBinary(new Uint8Array(ev.data));
        } else if (ArrayBuffer.isView(ev.data)) {
          upstream.sendBinary(new Uint8Array(ev.data.buffer, ev.data.byteOffset, ev.data.byteLength));
        }
      };
      relay.onclose = cleanup;
      relay.onerror = cleanup;
    } catch (e) {
      log(`voice/room: ${e instanceof Error ? e.message : String(e)}`);
      cleanup();
    }
  }

  function ensureVoiceHub(): void {
    if (stopped || deps !== nodeDeps || voiceHubWs || voiceHubRetry) return;
    const f = readRunner(dataDir);
    const cl = cloud();
    if (!f.on || !f.token || !cl) return;
    const url = `${cl.api.replace(/^http/, "ws")}/api/voice/hub`;
    try {
      const ws = deps.connect(url, auth(f)) as RunnerSocket & { binaryType?: string; send(d: string | Uint8Array): void };
      voiceHubWs = ws;
      ws.onopen = () => {
        if (voiceHubWs !== ws) return;
        voiceHubOpen = true;
        sendVoiceStatus();
      };
      ws.onmessage = (ev: { data: unknown }) => {
        if (typeof ev.data !== "string") return;
        let m: Record<string, unknown>;
        try { m = JSON.parse(ev.data); } catch { return; }
        if (m.t === "side_cancel" && typeof m.id === "string") {
          sideAborts.get(m.id)?.abort();
          return;
        }
        if (m.t === "join_room" && typeof m.roomId === "string") {
          const curF = readRunner(dataDir);
          const curCl = cloud();
          if (curF.token && curCl) {
            bridgeVoiceRoom(m.roomId, typeof m.conv === "string" ? m.conv : m.roomId, typeof m.user === "string" ? m.user : curCl.handle, curCl, curF);
          }
          return;
        }
        if (m.t === "control" && typeof m.reqId === "string" && typeof m.action === "string") {
          const reqId = m.reqId;
          const action = m.action;
          void (async () => {
            try {
              if (action === "accept") {
                const st = await speech.accept();
                ws.send(JSON.stringify({ t: "control_res", reqId, ok: true, status: { ...st, runnerName: readRunner(dataDir).name } }));
              } else if (action === "remove") {
                const st = await speech.removeModels();
                ws.send(JSON.stringify({ t: "control_res", reqId, ok: true, status: { ...st, runnerName: readRunner(dataDir).name } }));
              } else if (action === "sample") {
                const wav = await speech.synthesizeSample({
                  voice: typeof m.voice === "string" ? m.voice : undefined,
                  language: typeof m.language === "string" ? m.language : undefined,
                  speed: typeof m.speed === "number" ? m.speed : undefined,
                });
                ws.send(JSON.stringify({ t: "control_res", reqId, ok: true, wavBase64: wav.toString("base64") }));
              } else {
                ws.send(JSON.stringify({ t: "control_res", reqId, ok: false, error: "Unknown voice action." }));
              }
            } catch (e) {
              ws.send(JSON.stringify({ t: "control_res", reqId, ok: false, error: e instanceof Error ? e.message : String(e) }));
            }
          })();
        }
      };
      const gone = () => {
        if (voiceHubWs === ws) {
          voiceHubWs = null;
          voiceHubOpen = false;
        }
        if (!stopped && !voiceHubRetry) {
          voiceHubRetry = setTimeout(() => {
            voiceHubRetry = null;
            ensureVoiceHub();
          }, 3_000);
          voiceHubRetry.unref();
        }
      };
      ws.onclose = gone;
      ws.onerror = gone;
    } catch {
      voiceHubWs = null;
      voiceHubOpen = false;
    }
  }

  let lastTriggerScan = 0;
  async function scanTriggers(): Promise<void> {
    const nowMs = Date.now();
    if (nowMs - lastTriggerScan < 30_000) return;
    lastTriggerScan = nowMs;
    const cl = cloud();
    const f = readRunner(dataDir);
    if (!cl || !f.on || !f.token) return;
    for (const c of conns.values()) {
      if (!c.open || c.handle !== cl.handle) continue;
      // Only fire cloud `/every` triggers on Fields this computer explicitly trusts.
      const tr = trustShown(f.trust, cl.handle, c.field, nowMs);
      if (tr.trust === "none") continue;
      try {
        const got = await ask(c, { t: "get", id: String(++c.n) }, `doc:${c.n}`);
        if (!got || !got.doc || typeof got.doc !== "object") continue;
        const doc = got.doc as FieldDocument;
        for (const card of doc.cards ?? []) {
          if (!/^\/(?:every|trigger|cron)(?:\s|$)/i.test(card.text.trimStart())) continue;
          const p = parseCard(card.text);
          if (p.kind !== "trigger" || !p.triggerSpec) continue;
          const trust = computeCardTrust(card, p);
          if (trust !== "owner" && trust !== "adopted") continue;
          if (!isTriggerDue(p.triggerSpec, card.meta?.trigger?.lastFiredAt, card.createdAt, nowMs)) continue;
          log(`${c.field}/${card.id}: firing scheduled trigger (${p.triggerSpec.label})`);
          send(c, { t: "trigger", tinkId: card.id });
        }
      } catch {
        // non-fatal
      }
    }
  }

  const shotScannedRevs = new Map<string, number>();
  let shotSyncBusy = false;

  async function syncBrowserShots(
    candidates: Array<{ handle: string; field: string; rev: number }>,
    cl: { api: string; handle: string },
    f: RunnerFile,
  ): Promise<void> {
    if (shotSyncBusy || !candidates.length || !f.token || typeof fetch !== "function") return;
    shotSyncBusy = true;
    try {
      const batch = candidates.slice(0, 15);
      const res = await fetch(`${cl.api}/api/runner/browser-shots/needed`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${f.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ fields: batch.map(({ handle, field }) => ({ handle, field })) }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return;
      const body = (await res.json().catch(() => null)) as {
        needed?: Array<{ keyHash: string; url: string; vp: ShotViewport }>;
      } | null;
      const needed = Array.isArray(body?.needed) ? body.needed : [];
      for (const item of needed) {
        if (stopped) break;
        if (!item?.keyHash || !item?.url) continue;
        const vp: ShotViewport = item.vp === "mobile" || item.vp === "tablet" ? item.vp : "desktop";
        const jpg = await captureBrowserScreenshot(item.url, vp, { allowLocal: false }).catch(() => null);
        if (!jpg || jpg.byteLength < 512) continue;
        await fetch(`${cl.api}/api/runner/browser-shot/${encodeURIComponent(item.keyHash)}`, {
          method: "PUT",
          headers: {
            authorization: `Bearer ${f.token}`,
            "content-type": "image/jpeg",
            "x-shot-url": item.url,
            "x-shot-vp": vp,
          },
          body: new Uint8Array(jpg),
          signal: AbortSignal.timeout(15_000),
        }).catch(() => {});
      }
      for (const c of batch) {
        shotScannedRevs.set(`${c.handle}/${c.field}`, c.rev);
      }
    } catch {
      // non-fatal
    } finally {
      shotSyncBusy = false;
    }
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
      r = await deps.getJson(`${cl.api}/api/runner/fields?shows=${encodeURIComponent(JSON.stringify({ ...computerShows(f.trust, cl.handle, Date.now()), ai: runnerAiSummary() }))}`, auth(f));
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
    const want = new Map<string, { handle: string; field: string }>();
    const fields = new Map<string, number>();
    const mine = new Set(f.pending.map((p) => `${p.handle}/${p.field}`));
    for (const x of r.json.fields as Array<Record<string, unknown>>) {
      if (typeof x.field !== "string" || !FIELD_ID_RE.test(x.field)) continue;
      const h = typeof x.handle === "string" && x.handle ? x.handle : cl.handle;
      const k = `${h}/${x.field}`;
      fields.set(x.field, Number(x.revision) || 0);
      if (typeof x.title === "string") titles.set(x.field, x.title.slice(0, 120));
      if (Number(x.runs) > 0 || mine.has(k)) want.set(k, { handle: h, field: x.field });
    }
    lastFields = fields;
    for (const [k, c] of conns) {
      if (!want.has(k) && c.busy.size === 0) {
        c.ws.close();
        conns.delete(k);
      }
    }
    for (const [k, target] of want) {
      if (conns.size >= RUNNER_LIMITS.sockets) break;
      if (!conns.has(k)) join(target.handle, target.field);
    }
    if (Array.isArray(r.json.sideRuns)) {
      for (const sr of r.json.sideRuns as Array<{ id: string; title?: string; prompt: string; harness?: string; model?: string }>) {
        if (sr && typeof sr.id === "string" && typeof sr.prompt === "string") runSideChat(sr, cl, f);
      }
    }
    tellShows(f.trust, cl.handle);
    ensureVoiceHub();
    void scanTriggers();
    if (!shotSyncBusy) {
      const dirtyShots: Array<{ handle: string; field: string; rev: number }> = [];
      for (const x of r.json.fields as Array<Record<string, unknown>>) {
        if (typeof x.field !== "string" || !FIELD_ID_RE.test(x.field)) continue;
        const h = typeof x.handle === "string" && x.handle ? x.handle : cl.handle;
        const rev = Number(x.revision) || 0;
        const k = `${h}/${x.field}`;
        if (shotScannedRevs.get(k) !== rev) {
          dirtyShots.push({ handle: h, field: x.field, rev });
        }
      }
      if (dirtyShots.length) void syncBrowserShots(dirtyShots, cl, f);
    }
  }

  /** Trust given or taken back here since: the Fields joined hear it (for their pages to show, nothing more). */
  function tellShows(trust: RunnerTrust[], handle: string): void {
    for (const c of conns.values()) {
      const sh = { ...trustShown(trust, handle, c.field, Date.now()), ai: runnerAiSummary() };
      if (c.open && JSON.stringify(sh) !== c.shown) {
        c.shown = JSON.stringify(sh);
        send(c, { t: "shows", ...sh });
      }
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
      offSpeechStatus();
      if (timer) clearTimeout(timer);
      if (voiceHubRetry) { clearTimeout(voiceHubRetry); voiceHubRetry = null; }
      try { voiceHubWs?.close(); } catch {}
      voiceHubWs = null;
      voiceHubOpen = false;
      for (const end of [...activeVoiceBridges]) end();
      for (const ctrl of sideAborts.values()) ctrl.abort();
      sideAborts.clear();
      for (const c of conns.values()) {
        for (const ctrl of c.aborts.values()) ctrl.abort();
        c.ws.close();
      }
      conns.clear();
    },
    status() {
      return { connected: error === null && !stopped, fields: [...conns.keys()], running, error, known: lastFields.size } as ReturnType<RunnerHandle["status"]>;
    },
    poke() {
      const cl = cloud();
      if (cl) tellShows(readRunner(dataDir).trust, cl.handle);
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
    const yes = JSON.stringify([f.yes, f.no, f.trust]);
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
    pending: f.pending,
    trust: f.trust.filter((t) => t.until === null || t.until > Date.now()),
    trustSaid: trustLines(f),
    log: readRunLog(dataDir, 20),
  };
}

// ---------------------------------------------------------------------------------------------
// The command line

export const RUNNER_USAGE = "Usage: tinking runner on | off | install | uninstall | status | pending | yes <id> [--always] | no <id> | trust [<field> | --all] [--sh] [--for 8h] [--yes] | trust --off [<field>] | log [-n 50]";
/** How a trust request from the website is shown: what asked, and that only this computer answers it. */
export const TRUST_ASKED = (title: string, where: string) => `Trust asked for: ${title} (${where}). From the website, by the Field's owner session.`;
export const READS_INPUT = "This command reads input. A yes covers this exact input.";

/** `tinking runner pending`: every waiting Tink, every character of it visible (controls and hidden marks escaped). */
export function pendingLines(f: RunnerFile): string[] {
  if (!f.pending.length) return ["Nothing is waiting for your yes."];
  const v = visibleText;
  const out: string[] = [];
  for (const p of f.pending) {
    const id = p.signature.slice(0, 12);
    if (p.kind === "trust") {
      out.push(`${id}  ${TRUST_ASKED(v(p.title), `${v(p.handle)}/${v(p.field)}`)}`);
      out.push(`    ${trustLine(false)} With --sh, commands too.`);
      out.push(`    tinking runner trust ${v(p.handle)}/${v(p.field)} [--sh] [--for 8h]   or   tinking runner no ${id}`);
      continue;
    }
    out.push(`${id}  ${v(p.title)} (${v(p.handle)}/${v(p.field)}), Tink ${v(p.tinkId)}. The Field says it was written by ${v(p.writtenBy)}.`);
    const hidden = [p.text, p.command ?? "", p.input?.preview ?? "", p.title].some(hasHiddenChars);
    if (hidden) out.push(`    ${HIDDEN_LINE}`);
    if (p.command !== undefined) for (const [i, l] of p.command.split("\n").entries()) out.push(`    ${i ? "        " : "Command:"} ${v(l)}`);
    if (p.input) {
      out.push(`    ${READS_INPUT}`);
      if (p.inputBy?.length) out.push(`    Input written by ${p.inputBy.map(v).join(", ")}: not your own words.`);
      out.push(`    Input (${p.input.length.toLocaleString("en-US")} characters${p.input.more ? `, the first ${p.input.preview.length.toLocaleString("en-US")} shown; more not shown` : ""}):`);
      for (const l of p.input.preview.split("\n")) out.push(`    > ${v(l)}`);
    }
    if (p.runsWith) out.push(`    Runs with: ${[p.runsWith.harness, p.runsWith.model, p.runsWith.effort ?? "default effort"].map(v).join(", ")}`);
    for (const l of p.text.split("\n")) out.push(`    | ${v(l)}`);
    out.push(`    tinking runner yes ${id}   (once)   --always: always for this Tink as written${p.input ? " and this exact input" : ""}   tinking runner no ${id}`);
  }
  return out;
}

/** Shows a native macOS approval dialog with real buttons (argv-safe, never opens Script Editor). */
function promptMacApproval(
  dataDir: string,
  p: PendingEntry,
  onDone: () => void,
): void {
  if (process.platform !== "darwin") return;
  const isTrust = p.kind === "trust";
  const title = isTrust ? "Tinking: Trust thought?" : "Tinking: Approve run?";
  const detail = isTrust
    ? `Trust "${visibleText(p.title)}" (${p.handle}/${p.field}) so its AI Tinks run on this computer without asking?`
    : [
        `${visibleText(p.title)} (${p.tinkId})`,
        p.runsWith ? `Runs with: ${p.runsWith.harness}, ${p.runsWith.model}` : p.command ? `Command: ${visibleText(p.command).slice(0, 120)}` : "",
        "",
        visibleText(p.text).slice(0, 220),
      ].filter(Boolean).join("\n");
  const isAiKind = p.kind === "agent" || p.kind === "chat";
  const midBtn = isAiKind ? "Trust Thought" : "Always";
  const script = isTrust
    ? `on run argv
  set r to display dialog (item 2 of argv) with title (item 1 of argv) buttons {"No", "Trust"} default button "Trust" giving up after 120
  if gave up of r then return "timeout"
  return button returned of r
end run`
    : `on run argv
  set r to display dialog (item 2 of argv) with title (item 1 of argv) buttons {"No", "${midBtn}", "Yes"} default button "Yes" giving up after 120
  if gave up of r then return "timeout"
  return button returned of r
end run`;
  try {
    execFile("osascript", ["-e", script, title, detail], (err, stdout) => {
      try {
        if (err) return;
        const btn = String(stdout || "").trim();
        if (btn === "No") {
          answerPending(dataDir, p.signature, "no");
        } else if (btn === "Trust") {
          grantTrust(dataDir, { field: `${p.handle}/${p.field}`, sh: false, forMs: null });
          answerPending(dataDir, p.signature, "no");
        } else if (btn === "Trust Thought") {
          grantTrust(dataDir, { field: `${p.handle}/${p.field}`, sh: false, forMs: null });
          answerPending(dataDir, p.signature, "once");
        } else if (btn === "Always") {
          answerPending(dataDir, p.signature, "always");
        } else if (btn === "Yes") {
          answerPending(dataDir, p.signature, "once");
        }
      } finally {
        onDone();
      }
    });
  } catch {
    onDone();
  }
}

/** Auto-prompts for tinking.app login when running interactively and not signed in yet. */
async function ensureSignedIn(dataDir: string): Promise<void> {
  if (readCloud(dataDir) || !process.stdin.isTTY) return;
  console.log("Sign in to tinking.app first:");
  const name = (await askLine("Name or e-mail: ")).trim();
  if (!name) throw new Error("Cancelled: no name or e-mail entered.");
  const password = await askSecret("Password: ");
  if (!password) throw new Error("Cancelled: no password entered.");
  const res = await loginWithPassword(dataDir, { name, password });
  console.log(res);
}

function xmlEsc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Installs or removes the macOS LaunchAgent so the runner stays connected silently on login. */
async function installBackgroundRunner(dataDir: string): Promise<void> {
  if (process.platform !== "darwin") {
    console.log("Automatic background install is for macOS. On Linux, run:\n  nohup npx -y https://tinking.app/tinking.tgz runner on > ~/.tinking/runner.log 2>&1 &");
    return;
  }
  await ensureSignedIn(dataDir);
  await runnerOn(dataDir);
  const home = os.homedir();
  const agentsDir = path.join(home, "Library", "LaunchAgents");
  const logsDir = path.join(dataDir, "logs");
  fs.mkdirSync(agentsDir, { recursive: true });
  fs.mkdirSync(logsDir, { recursive: true });
  const plistPath = path.join(agentsDir, "app.tinking.runner.plist");
  const entry = process.argv[1] || "";
  const isEphemeralNpx = !entry || entry.includes("_npx") || entry.includes("/tmp/");
  const npxBin = path.join(path.dirname(process.execPath), "npx");
  const programArgs = isEphemeralNpx && fs.existsSync(npxBin)
    ? [npxBin, "-y", "https://tinking.app/tinking.tgz", "runner", "on"]
    : [process.execPath, entry, "runner", "on"];
  const pathEnv = `${path.dirname(process.execPath)}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin`;
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>app.tinking.runner</string>
  <key>ProgramArguments</key>
  <array>
${programArgs.map((a) => `    <string>${xmlEsc(a)}</string>`).join("\n")}
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>${xmlEsc(pathEnv)}</string>
    <key>HOME</key>
    <string>${xmlEsc(home)}</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>ThrottleInterval</key>
  <integer>10</integer>
  <key>StandardOutPath</key>
  <string>${xmlEsc(path.join(logsDir, "runner.log"))}</string>
  <key>StandardErrorPath</key>
  <string>${xmlEsc(path.join(logsDir, "runner.err.log"))}</string>
</dict>
</plist>
`;
  fs.writeFileSync(plistPath, plist, "utf8");
  const uid = process.getuid ? process.getuid() : 501;
  try { execFileSync("launchctl", ["bootout", `gui/${uid}/app.tinking.runner`], { stdio: "ignore" }); } catch {}
  execFileSync("launchctl", ["bootstrap", `gui/${uid}`, plistPath], { stdio: "inherit" });
  console.log(`Installed background runner (${plistPath}).`);
  console.log("It stays connected silently on login and notifies you when a Tink waits. Remove anytime with: tinking runner uninstall");
}

async function uninstallBackgroundRunner(dataDir: string): Promise<void> {
  if (process.platform === "darwin") {
    const plistPath = path.join(os.homedir(), "Library", "LaunchAgents", "app.tinking.runner.plist");
    const uid = process.getuid ? process.getuid() : 501;
    try { execFileSync("launchctl", ["bootout", `gui/${uid}/app.tinking.runner`], { stdio: "ignore" }); } catch {}
    try { fs.unlinkSync(plistPath); } catch {}
  }
  await runnerOff(dataDir);
  console.log("Removed background runner and turned the runner off.");
}

/**
 * `tinking runner …`. `on` switches on and then runs here until stopped (Ctrl-C), unless a runner on this
 * computer is running already (the local app with its switch on): then it only switches on.
 */
export async function runnerCommand(dataDir: string, words: string[], flags: Record<string, string | boolean>): Promise<void> {
  const [verb, id] = words;
  switch (verb) {
    case "install":
      await installBackgroundRunner(dataDir);
      return;
    case "uninstall":
      await uninstallBackgroundRunner(dataDir);
      return;
    case "on": {
      await ensureSignedIn(dataDir);
      const f = await runnerOn(dataDir);
      const other = runnerElsewhere(dataDir);
      if (other !== null) {
        console.log(`On. The runner already runs on this computer (pid ${other}).`);
        return;
      }
      const interactive = Boolean(process.stdin.isTTY);
      console.log(`On: ${f.name} runs your cloud Fields' Tinks that you say yes to. Ctrl-C stops it here (the switch stays on; tinking runner off turns it off).`);
      if (interactive) console.log("When a Tink waits, type y (yes once), a (always), t (trust thought), or n (no) + Enter right here.");
      const kept = keepRunner(dataDir, (line) => console.log(line));
      const seenPending = new Set<string>();
      let macPromptOpen = false;
      const checkPending = () => {
        const cur = readRunner(dataDir);
        for (const p of cur.pending) {
          if (seenPending.has(p.signature)) continue;
          if (interactive) {
            seenPending.add(p.signature);
            console.log("");
            for (const l of pendingLines({ ...cur, pending: [p] })) console.log(l);
            console.log(p.kind === "trust"
              ? "  -> Type y/t (trust this thought) or n (no) + Enter:"
              : "  -> Type y (yes once), a (always), t (trust thought), or n (no) + Enter:");
          } else if (!macPromptOpen) {
            seenPending.add(p.signature);
            macPromptOpen = true;
            promptMacApproval(dataDir, p, () => { macPromptOpen = false; });
            break;
          }
        }
      };
      let shown = "";
      const say = setInterval(() => {
        const s = runnerState(dataDir, kept);
        const line = s.connected ? `Connected to tinking.app as ${s.handle}.` : s.error ?? "Connecting…";
        if (line !== shown) console.log((shown = line));
        checkPending();
        if (!s.on) {
          clearInterval(say);
          kept.stop();
        }
      }, 1000);
      let rl: readline.Interface | null = null;
      if (interactive) {
        rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        rl.on("line", (raw) => {
          const cmd = raw.trim().toLowerCase();
          if (!cmd) return;
          const cur = readRunner(dataDir);
          if (cmd === "p" || cmd === "pending") {
            for (const l of pendingLines(cur)) console.log(l);
            return;
          }
          const latest = cur.pending[cur.pending.length - 1];
          if (!latest) {
            console.log("Nothing is waiting for your yes.");
            return;
          }
          if (cmd === "n" || cmd === "no") {
            answerPending(dataDir, latest.signature, "no");
            console.log("No: declined.");
          } else if (cmd === "t" || cmd === "trust" || (latest.kind === "trust" && (cmd === "y" || cmd === "yes"))) {
            const addr = `${latest.handle}/${latest.field}`;
            grantTrust(dataDir, { field: addr, sh: false, forMs: null });
            if (latest.kind === "trust") answerPending(dataDir, latest.signature, "no");
            console.log(`Trusted: ${latest.title} (${addr}) — AI Tinks run without asking.`);
          } else if (cmd === "a" || cmd === "always") {
            if (latest.kind === "trust") {
              console.log("That is a trust request: type t (trust) or n (no).");
              return;
            }
            answerPending(dataDir, latest.signature, "always");
            console.log("Yes, always for this Tink as written. Running…");
          } else if (cmd === "y" || cmd === "yes") {
            answerPending(dataDir, latest.signature, "once");
            console.log("Yes, once. Running…");
          } else {
            console.log("Type y (yes once), a (always), t (trust thought), n (no), or p (pending).");
          }
        });
      }
      await new Promise<void>((resolve) => {
        const end = () => {
          clearInterval(say);
          rl?.close();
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
      console.log(`${s.pending.length} waiting for your yes${s.pending.length ? ": tinking runner pending" : "."}`);
      return;
    }
    case "pending":
      for (const l of pendingLines(readRunner(dataDir))) console.log(l);
      return;
    case "trust":
      await trustCommand(dataDir, words.slice(1), flags);
      return;
    case "log": {
      const i = words.indexOf("-n");
      const n = Number(i >= 0 ? words[i + 1] : typeof flags.n === "string" ? flags.n : 50);
      for (const l of logLines(readRunLog(dataDir, Number.isInteger(n) && n > 0 ? n : 50))) console.log(l);
      return;
    }
    case "yes":
    case "no": {
      if (!id) throw new Error(RUNNER_USAGE);
      const answer: RunnerAnswer = verb === "no" ? "no" : flags.always ? "always" : "once";
      const r = answerPending(dataDir, id, answer);
      if (r === "trust") throw new Error("That is a trust request: answer it with tinking runner trust <field> [--sh] [--for 8h], or tinking runner no <id>.");
      if (r === "ambiguous") throw new Error(`More than one waiting Tink has an id starting ${id}: give more of it (tinking runner pending shows 12 characters).`);
      if (r !== "ok") throw new Error(`Nothing waiting has the id ${id} (give at least 8 characters of it): tinking runner pending`);
      console.log(verb === "no" ? "No: it will not run." : answer === "always" ? "Yes, always for this Tink as written." : "Yes, once.");
      return;
    }
    default:
      throw new Error(RUNNER_USAGE);
  }
}

/**
 * `tinking runner trust …`: lists, gives or takes back trust. Giving it prints the honest line and asks for
 * "yes" typed here (--yes skips the question, for scripts and servers).
 */
export async function trustCommand(dataDir: string, words: string[], flags: Record<string, string | boolean>, ask: (q: string) => Promise<string> = (q) => askLine(q)): Promise<void> {
  // A flag the parser read with a value after it ("--sh pia/f-x"): that value is the Field.
  const named = [...words];
  for (const k of ["sh", "all", "yes", "off"]) {
    const v = flags[k];
    if (typeof v === "string") {
      named.push(v);
      flags[k] = true;
    }
  }
  const field = named[0];
  if (flags.off) {
    const n = takeTrustBack(dataDir, field);
    const f = readRunner(dataDir);
    console.log(n ? (field ? `Taken back for ${field}: its Tinks ask for your yes again.` : "Taken back: every Tink asks for your yes again.") : "Nothing to take back.");
    if (field && f.trust.some((t) => t.all)) console.log("Every Field is still trusted: tinking runner trust --off takes that back.");
    return;
  }
  if (!field && !flags.all) {
    for (const l of trustLines(readRunner(dataDir))) console.log(l);
    return;
  }
  if (field && flags.all) throw new Error("Give a Field or --all, not both.");
  let forMs: number | null = null;
  if (flags.for !== undefined) {
    forMs = typeof flags.for === "string" ? parseDuration(flags.for) : null;
    if (forMs === null) throw new Error("--for takes a time like 30m, 8h or 2d (at most 30 days).");
  }
  const sh = flags.sh === true;
  const cl = readCloud(dataDir);
  if (!cl) throw new Error(RUNNER_SAY.notSignedIn);
  if (field) {
    const a = parseFieldAddress(field);
    if (!a) throw new Error(`Not a Field's address: give it as ${cl.handle}/<field id> or its link.`);
    if (a.handle !== cl.handle) throw new Error(`This computer runs only your own Fields, and ${a.handle}/${a.field} is not one of ${cl.handle}'s.`);
  }
  if (flags.yes !== true) {
    const said = (await ask(`${trustLine(sh)} Type yes to go on: `)).trim().toLowerCase();
    if (said !== "yes") {
      console.log("Nothing changed.");
      return;
    }
  }
  const t = grantTrust(dataDir, { ...(flags.all ? { all: true } : { field }), sh, forMs });
  for (const l of trustLines({ ...readRunner(dataDir), trust: [t] })) console.log(`Trusted: ${l}`);
}
