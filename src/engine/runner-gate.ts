// The runner's one decision: may this computer run this Tink of a cloud Field now?
//
// The person's computer, never tinking.app, approves what runs on it. Everything the service sends is
// taken as a claim to check: which Field it is, whose it is, what the Tink says, who wrote it. The
// decision reads only the Field's own content (as the service gave it), the account this computer
// signed in as, and this computer's own yes list (a file here, never sent anywhere). Trust comes from
// the engine's own computeCardTrust on the Tink as read, never from a flag in a message.
//
// Pure: no files, no network, no clock. The runner (src/cli/runner.ts) calls it before every run.
import type { Card, FieldDocument } from "../types.js";
import { resolveAgentConfig } from "./harnesses.js";
import { computeCardTrust, sha256 } from "./hash.js";
import { parseCard } from "./parser.js";
import { isStrangersCard, resolveScopeMode } from "./runtime.js";
import { collectFlowInputForCard } from "./supervisor.js";

/** The Tinks a runner runs: a command, an AI Tink, or a chat. */
export type RunnerKind = "shell" | "agent" | "chat";

/** One yes, given on this computer, for one run signature. "once" is used up by the run it allowed. */
export interface RunnerGrant {
  kind: "once" | "always";
  at: string;
}

/**
 * Trust this computer gave, on this computer, about this computer: run without a yes per Tink. One Field
 * (`field`: "<handle>/<id>") or every Field of one account (`all` with `account`). `scope` "ai" covers AI
 * Tinks only; "all" covers /sh too. `until` (ms) ends it; null: until taken back. Never from the service.
 */
export interface RunnerTrust {
  field?: string;
  all?: true;
  account?: string;
  scope: "ai" | "all";
  until: number | null;
  at?: string;
}

/** What this computer has said yes to. Kept in ~/.tinking/runner.json (mode 0600) and nowhere else. */
export interface RunnerYesList {
  /** Run signature -> the yes given for it. Each signature has its own. */
  yes: Record<string, RunnerGrant>;
  /** Run without asking (see RunnerTrust). Absent or empty: every run asks. */
  trust?: RunnerTrust[];
}

/** The trust that covers a Tink of this kind on this Field now, or null. Expired trust is none. */
export function trustFor(trust: RunnerTrust[] | undefined, handle: string, field: string, kind: RunnerKind, now: number): RunnerTrust | null {
  if (!Array.isArray(trust) || !Number.isFinite(now)) return null;
  for (const t of trust) {
    if (!t || (t.scope !== "ai" && t.scope !== "all")) continue;
    if (t.until !== null && !(typeof t.until === "number" && t.until > now)) continue;
    const here = t.all === true ? typeof t.account === "string" && t.account === handle : t.field === fieldKey(handle, field);
    if (!here) continue;
    if (kind === "agent" || kind === "chat" || t.scope === "all") return t;
  }
  return null;
}

/** What a runner tells the service about one Field, for display only: { trust, until }. */
export type TrustShown = "none" | "field-ai" | "field-all" | "all-ai" | "all-all";
export function trustShown(trust: RunnerTrust[] | undefined, handle: string, field: string, now: number): { trust: TrustShown; until: number | null } {
  const sh = trustFor(trust, handle, field, "shell", now);
  const t = sh ?? trustFor(trust, handle, field, "agent", now);
  if (!t) return { trust: "none", until: null };
  return { trust: `${t.all ? "all" : "field"}-${sh ? "all" : "ai"}` as TrustShown, until: t.until };
}

/** A request to run, as the service says it. Only the Tink's id is used to find what to check. */
export interface RunnerRequest {
  handle: string;
  field: string;
  tinkId: string;
  /** The service's short hash of the text as the owner saw it when Run was pressed (live-core baseOf). */
  signatureSeen?: string;
}

/** The input a /sh Tink reads (its wired-in flow), as shown before a yes. */
export interface RunnerInputShown {
  /** The first INPUT_SHOWN characters. */
  preview: string;
  length: number;
  more: boolean;
}

/** What waits for a person's yes, shown on this computer's page and by `tinking runner pending`. */
export interface RunnerPendingInfo {
  handle: string;
  field: string;
  title: string;
  tinkId: string;
  kind: RunnerKind;
  firstLine: string;
  text: string;
  /** Who the Field says wrote it: "@<handle>" for the owner's own words, else the author as stored. Not proof. */
  writtenBy: string;
  /** For /sh: who the Field says wrote words that reach it through wires, when not the owner (othersUpstreamOf). */
  inputBy?: string[];
  /** For /sh: the exact command that would run. */
  command?: string;
  /** For /sh with wired-in input: that input (a yes covers exactly it). */
  input?: RunnerInputShown;
  /** For an AI Tink: the program, model and effort it would run with. */
  runsWith?: { harness: string; model: string; effort: string | null };
  signature: string;
}

export type RunnerDecision =
  | { verdict: "run"; signature: string; kind: RunnerKind; grant: "once" | "always" | "trust"; input: string }
  | { verdict: "wait"; signature: string; kind: RunnerKind; reason: string; pending: RunnerPendingInfo; input: string }
  | { verdict: "refuse"; reason: string };

export const GATE_SAY = {
  notMine: "This thought is not this account's own, so this computer does not run it.",
  badField: "That thought's id is not one this computer takes, so nothing ran.",
  wrongField: "The request named another thought than the one it came on, so nothing ran.",
  noTink: "That Tink is not on the thought.",
  notRunnable: "That Tink does not run on a computer.",
  chat: "Chat Tinks run only in the local app for now.",
  stranger: "That Tink came with a shared thought and was never adopted, so it does not run.",
  proposal: "That Tink was written by someone else and is not adopted, so it does not run.",
  changed: "That Tink changed after it was adopted, so it does not run until it is adopted again.",
  changedSinceAsked: "That Tink changed after Run was pressed, so it did not run.",
  session: "A Tink with a session option runs only in the local app: take the session option off to run it here.",
  harness: (name: string) => `${name} Tinks run only in the local app for now.`,
  waiting: "Waiting for a yes on this computer.",
} as const;

/** The AI programs a runner runs (by harness id): only ones whose tools are known when run unattended. */
export const RUNNER_HARNESSES: Set<string> = new Set(["claude", "agy", "ollama", "gemini"]);
const HARNESS_NAMES: Record<string, string> = { codex: "Codex", agy: "Antigravity", cursor: "Cursor", gemini: "Gemini CLI", "gemini-cli": "Gemini CLI", opencode: "OpenCode" };
/** A Field id as the service makes them (and the only kind used in a folder's name here). */
export const FIELD_ID_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;
/** How much of a /sh Tink's input is shown before a yes. */
export const INPUT_SHOWN = 2000;

/** FNV-1a over UTF-16 units, 32 bits, hex: the service's baseOf (live-core.js), to compare signatureSeen. */
export function textBase(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16);
}

/** What an AI Tink reads (its `sees` scope as the engine resolves it): part of what a yes is given to. */
export function seesOf(doc: FieldDocument, card: Card): string {
  const parsed = parseCard(card.text);
  const hasContext = doc.wires.some((w) => w.toId === card.id && w.kind === "context");
  const mode = resolveScopeMode(card, parsed, hasContext);
  return mode === "box" ? `box:${card.boxId ?? ""}` : mode;
}

/** An author as a waiting entry shows it: "@<handle>" for the owner's own words; else who the Field says, marked not the owner's. */
export function authorShown(author: unknown, handle: string): string {
  if (author === "user") return `@${handle}`;
  if (author === "imported") return "someone else (imported with a file, a link or a shared thought)";
  const a = String(author ?? "unknown");
  return `${a.startsWith("agent:") ? a.slice(6) : a} (not you: a member or an AI)`;
}

/**
 * Who wrote words that reach this Tink through wires, at any distance (red fix 19): every Tink upstream of it, by any
 * wire, through any number of Tinks and boxes, that is neither the owner's own nor adopted by them as it reads now.
 * So a member's note that feeds the owner's /compute that feeds the owner's /sh is still the member's words.
 * Empty: everything that flows in is the owner's.
 */
export function othersUpstreamOf(doc: FieldDocument, card: Card, handle: string, ownAuthor = "user"): string[] {
  const byId = new Map(doc.cards.map((c) => [c.id, c]));
  const into = new Map<string, string[]>();
  for (const w of doc.wires) {
    const list = into.get(w.toId);
    if (list) list.push(w.fromId);
    else into.set(w.toId, [w.fromId]);
  }
  const out = new Set<string>(), seen = new Set<string>([card.id]), queue = [card.id];
  while (queue.length) {
    const at = queue.pop()!;
    // A box as a source: the Tinks in it.
    const from = [...(into.get(at) ?? []), ...doc.cards.filter((c) => c.boxId === at).map((c) => c.id)];
    for (const id of from) {
      if (seen.has(id)) continue;
      seen.add(id);
      queue.push(id);
      const c = byId.get(id);
      if (!c) continue;
      const own =
        c.author === ownAuthor ||
        (ownAuthor === "user" && parseCard(c.text).isActionable && typeof c.adoptedHash === "string" && c.adoptedHash === sha256(c.text));
      if (!own) out.add(authorShown(c.author, handle));
    }
  }
  return [...out];
}

/** The exact bytes a /sh Tink gets on stdin and in $FIELD_INPUT (as the engine serializes its flow input). */
export function shellInputOf(doc: FieldDocument, card: Card): string {
  const v = collectFlowInputForCard(doc, card.id);
  return v === undefined ? "" : typeof v === "string" ? v : JSON.stringify(v);
}

/** An AI Tink's program, model and effort as the engine would resolve them, Field defaults included; or why not. */
export function runsWithOf(doc: FieldDocument, card: Card): { ok: true; harness: string; model: string; effort: string | null } | { ok: false; error: string } {
  const r = resolveAgentConfig(doc, card, parseCard(card.text));
  return r.ok ? { ok: true, harness: r.harnessId, model: r.model, effort: r.effort } : { ok: false, error: r.error };
}

/** A session option on the Tink's first line (`[session=…]`, `[sessionmode=…]`): never resumed from elsewhere. */
export function namesSession(text: string): boolean {
  const first = text.split("\n")[0] ?? "";
  return /\[[^\]]*\bsession(?:mode)?\s*=/i.test(first);
}

/**
 * The run signature: a hash of the Field, the Tink's id, its kind and whole text (its first line holds
 * its options); for /sh, the hash of the exact input it would read; for an AI Tink, what it sees and the
 * program, model and effort it would run with (Field defaults resolved). Any change to any of them needs
 * a new yes.
 */
export function runSignature(handle: string, field: string, doc: FieldDocument, card: Card): string {
  const kind = parseCard(card.text).kind;
  const shell = kind === "shell";
  const w = shell ? null : runsWithOf(doc, card);
  return sha256(
    JSON.stringify({
      v: 2,
      field: `${handle}/${field}`,
      tink: card.id,
      kind,
      text: card.text,
      ...(kind === "chat" ? { chat: sha256(JSON.stringify(card.meta?.chatMessages ?? [])) } : {}),
      input: shell ? sha256(shellInputOf(doc, card)) : null,
      sees: shell ? null : seesOf(doc, card),
      runsWith: w && w.ok ? [w.harness, w.model, w.effort] : null,
    }),
  );
}

export const fieldKey = (handle: string, field: string) => `${handle}/${field}`;

/**
 * Decides, in this order:
 *   1. the Field is this account's own (the request's handle is the account's), its id is a Field id,
 *      and it is the Field the request came on (the document's own name agrees);
 *   2. the Tink is there, and is a command or an AI Tink (a chat runs only in the local app);
 *   3. it runs as the owner's: not a shared Field's stranger, and computeCardTrust on the Tink as read
 *      says owner or adopted (a member's or an AI's proposal, or one changed since adopted, never runs);
 *   4. it is what the owner asked for: when the request says the text it was asked on, the text agrees;
 *   5. it names no session, and an AI Tink resolves to a program the runner runs (Claude Code);
 *   6. this computer trusts this Field (or every Field of the account) for this kind of Tink, until a time
 *      not yet past (runner.json `trust`, given only on this computer), or it has a yes for the run
 *      signature. Without either: wait for a yes here. Trust skips only this step.
 * The /sh input returned is the one the signature was made from: the run uses those bytes.
 */
export function decideRun(input: {
  doc: FieldDocument;
  /** The handle and Field this computer joined (the socket's own address), not what a message says. */
  handle: string;
  field: string;
  /** The account this computer signed in as. */
  accountHandle: string;
  yes: RunnerYesList;
  request: RunnerRequest;
  /** Now (ms), to tell whether trust has ended. Without it, trust is not used. */
  now?: number;
}): RunnerDecision {
  const { doc, handle, field, accountHandle, yes, request } = input;
  const isOwnField = Boolean(accountHandle && handle === accountHandle && request.handle === accountHandle);
  const isSharedField = Boolean(accountHandle && handle && handle !== accountHandle && request.handle === handle);
  if (!isOwnField && !isSharedField) return { verdict: "refuse", reason: GATE_SAY.notMine };
  if (!FIELD_ID_RE.test(field)) return { verdict: "refuse", reason: GATE_SAY.badField };
  if (request.field !== field || (typeof doc.name === "string" && doc.name !== field)) return { verdict: "refuse", reason: GATE_SAY.wrongField };
  const card = Array.isArray(doc.cards) ? doc.cards.find((c) => c && c.id === request.tinkId) : undefined;
  if (!card || typeof card.text !== "string") return { verdict: "refuse", reason: GATE_SAY.noTink };
  const parsed = parseCard(card.text);
  // On someone else's shared Field, this computer ONLY ever runs Tinks authored by this account
  // (or a /chat card whose latest user message was sent by this account).
  const lastChatMsg = Array.isArray(card.meta?.chatMessages) && card.meta.chatMessages.length
    ? card.meta.chatMessages[card.meta.chatMessages.length - 1]
    : null;
  const isMemberOwnTink =
    isSharedField &&
    (card.author === `agent:${accountHandle}` ||
      (parsed.kind === "chat" && lastChatMsg?.role === "user" && lastChatMsg.author === accountHandle));
  if (isSharedField && !isMemberOwnTink) return { verdict: "refuse", reason: GATE_SAY.notMine };
  if (parsed.kind === "chat") {
    const msgs = card.meta?.chatMessages;
    if (!Array.isArray(msgs) || msgs.length === 0 || msgs[msgs.length - 1]?.role !== "user") {
      return { verdict: "refuse", reason: GATE_SAY.chat };
    }
  }
  if ((parsed.kind !== "shell" && parsed.kind !== "agent" && parsed.kind !== "chat") || !parsed.isActionable) return { verdict: "refuse", reason: GATE_SAY.notRunnable };
  const kind = parsed.kind as RunnerKind;
  if (isStrangersCard(card)) return { verdict: "refuse", reason: GATE_SAY.stranger };
  // Only the Tink's own author and adoption hash count, read here; nothing else in the message or the Tink.
  if (!isMemberOwnTink) {
    const trust = computeCardTrust({ ...card, author: card.author, adoptedHash: typeof card.adoptedHash === "string" ? card.adoptedHash : null }, parsed);
    if (trust === "proposal") return { verdict: "refuse", reason: GATE_SAY.proposal };
    if (trust !== "owner" && trust !== "adopted") return { verdict: "refuse", reason: GATE_SAY.changed };
  }
  if (typeof request.signatureSeen === "string" && request.signatureSeen !== textBase(card.text)) {
    return { verdict: "refuse", reason: GATE_SAY.changedSinceAsked };
  }
  if (namesSession(card.text)) return { verdict: "refuse", reason: GATE_SAY.session };
  let runsWith: RunnerPendingInfo["runsWith"];
  if (kind === "agent" || kind === "chat") {
    const w = runsWithOf(doc, card);
    if (!w.ok) return { verdict: "refuse", reason: w.error };
    if (!RUNNER_HARNESSES.has(w.harness)) return { verdict: "refuse", reason: GATE_SAY.harness(HARNESS_NAMES[w.harness] ?? w.harness) };
    runsWith = { harness: w.harness, model: w.model, effort: w.effort };
  }
  const shellInput = kind === "shell" ? shellInputOf(doc, card) : "";
  const signature = runSignature(handle, field, doc, card);
  // Standing trust covers the owner's own words only: input someone else wrote waits for a yes for exactly it.
  const chatOthers = kind === "chat"
    ? [...new Set((card.meta?.chatMessages ?? []).map((m) => m.author).filter((a): a is string => Boolean(a && a !== accountHandle)))].map((a) => `${a} (not you: a chat participant)`)
    : [];
  const inputBy = kind === "shell" ? othersUpstreamOf(doc, card, handle, isSharedField ? `agent:${accountHandle}` : "user") : chatOthers;
  if (typeof input.now === "number" && !inputBy.length && trustFor(yes.trust, accountHandle, field, kind, input.now)) return { verdict: "run", signature, kind, grant: "trust", input: shellInput };
  const grant = Object.prototype.hasOwnProperty.call(yes.yes, signature) ? yes.yes[signature] : undefined;
  if (grant && (grant.kind === "once" || grant.kind === "always")) return { verdict: "run", signature, kind, grant: grant.kind, input: shellInput };
  const firstLine = card.text.split("\n")[0] ?? "";
  return {
    verdict: "wait",
    signature,
    kind,
    reason: GATE_SAY.waiting,
    input: shellInput,
    pending: {
      handle,
      field,
      title: typeof doc.title === "string" && doc.title ? doc.title : field,
      tinkId: card.id,
      kind,
      firstLine,
      text: kind === "chat" && Array.isArray(card.meta?.chatMessages)
        ? `${card.text}\n${card.meta.chatMessages.slice(-4).map((m) => `${m.author ? `@${m.author}` : m.role}: ${m.text}`).join("\n")}`
        : card.text,
      writtenBy: authorShown(card.author, handle),
      ...(inputBy.length ? { inputBy } : {}),
      ...(kind === "shell" ? { command: parsed.body } : {}),
      ...(kind === "shell" && shellInput ? { input: { preview: shellInput.slice(0, INPUT_SHOWN), length: shellInput.length, more: shellInput.length > INPUT_SHOWN } } : {}),
      ...(runsWith ? { runsWith } : {}),
      signature,
    },
  };
}
