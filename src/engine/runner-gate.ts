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
import { computeCardTrust, sha256 } from "./hash.js";
import { parseCard } from "./parser.js";
import { isStrangersCard, resolveScopeMode } from "./runtime.js";

/** The Tinks a runner runs: a command, an AI Tink, a chat. */
export type RunnerKind = "shell" | "agent" | "chat";

/** One yes, given on this computer. "once" is used up by the run it allowed. */
export interface RunnerGrant {
  kind: "once" | "always";
  at: string;
}

/** What this computer has said yes to. Kept in ~/.tinking/runner.json (mode 0600) and nowhere else. */
export interface RunnerYesList {
  /** Run signature -> the yes given for it. */
  yes: Record<string, RunnerGrant>;
  /** `handle/field` -> yes: every AI Tink of that Field may run (still only as the owner's). Never /sh. */
  fieldAi: Record<string, boolean>;
}

/** A request to run, as the service says it. Only the Tink's id is used to find what to check. */
export interface RunnerRequest {
  handle: string;
  field: string;
  tinkId: string;
  /** The service's short hash of the text as the owner saw it when Run was pressed (live-core baseOf). */
  signatureSeen?: string;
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
  /** Who wrote it, as the Field says: "you" for the owner's own words, else the author. */
  author: string;
  /** For /sh: the exact command that would run. */
  command?: string;
  signature: string;
}

export type RunnerDecision =
  | { verdict: "run"; signature: string; kind: RunnerKind; grant: "once" | "always" | "field" }
  | { verdict: "wait"; signature: string; kind: RunnerKind; reason: string; pending: RunnerPendingInfo }
  | { verdict: "refuse"; reason: string };

export const GATE_SAY = {
  notMine: "This Field is not this account's own, so this computer does not run it.",
  wrongField: "The request named another Field than the one it came on, so nothing ran.",
  noTink: "That Tink is not on the Field.",
  notRunnable: "That Tink does not run on a computer.",
  stranger: "That Tink came with a shared Field and was never adopted, so it does not run.",
  proposal: "That Tink was written by someone else and is not adopted, so it does not run.",
  changed: "That Tink changed after it was adopted, so it does not run until it is adopted again.",
  changedSinceAsked: "That Tink changed after Run was pressed, so it did not run.",
  waiting: "Waiting for a yes on this computer.",
} as const;

const KINDS: ReadonlySet<string> = new Set(["shell", "agent", "chat"]);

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

/**
 * The run signature: a hash of the Field, the Tink's id, its kind, its whole text (its first line holds
 * its options) and, for an AI Tink, what it sees. Any change to any of them needs a new yes.
 */
export function runSignature(handle: string, field: string, doc: FieldDocument, card: Card): string {
  const kind = parseCard(card.text).kind;
  return sha256(
    JSON.stringify({
      v: 1,
      field: `${handle}/${field}`,
      tink: card.id,
      kind,
      text: card.text,
      sees: kind === "shell" ? null : seesOf(doc, card),
    }),
  );
}

export const fieldKey = (handle: string, field: string) => `${handle}/${field}`;

/**
 * Decides, in this order:
 *   1. the Field is this account's own (the request's handle is the account's) and is the Field the
 *      request came on (the document's own name agrees);
 *   2. the Tink is there, and is a command, an AI Tink or a chat;
 *   3. it runs as the owner's: not a shared Field's stranger, and computeCardTrust on the Tink as read
 *      says owner or adopted (a member's or an AI's proposal, or one changed since adopted, never runs);
 *   4. it is what the owner asked for: when the request says the text it was asked on, the text agrees;
 *   5. this computer has a yes for its run signature (for an AI Tink or chat, a standing yes for that
 *      Field's AI Tinks also counts; never for /sh). Without one: wait for a yes here.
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
}): RunnerDecision {
  const { doc, handle, field, accountHandle, yes, request } = input;
  if (!accountHandle || handle !== accountHandle || request.handle !== accountHandle) return { verdict: "refuse", reason: GATE_SAY.notMine };
  if (request.field !== field || (typeof doc.name === "string" && doc.name !== field)) return { verdict: "refuse", reason: GATE_SAY.wrongField };
  const card = Array.isArray(doc.cards) ? doc.cards.find((c) => c && c.id === request.tinkId) : undefined;
  if (!card || typeof card.text !== "string") return { verdict: "refuse", reason: GATE_SAY.noTink };
  const parsed = parseCard(card.text);
  if (!KINDS.has(parsed.kind) || !parsed.isActionable) return { verdict: "refuse", reason: GATE_SAY.notRunnable };
  const kind = parsed.kind as RunnerKind;
  if (isStrangersCard(card)) return { verdict: "refuse", reason: GATE_SAY.stranger };
  // Only the Tink's own author and adoption hash count, read here; nothing else in the message or the Tink.
  const trust = computeCardTrust({ ...card, author: card.author, adoptedHash: typeof card.adoptedHash === "string" ? card.adoptedHash : null }, parsed);
  if (trust === "proposal") return { verdict: "refuse", reason: GATE_SAY.proposal };
  if (trust !== "owner" && trust !== "adopted") return { verdict: "refuse", reason: GATE_SAY.changed };
  if (typeof request.signatureSeen === "string" && request.signatureSeen !== textBase(card.text)) {
    return { verdict: "refuse", reason: GATE_SAY.changedSinceAsked };
  }
  const signature = runSignature(handle, field, doc, card);
  const grant = Object.prototype.hasOwnProperty.call(yes.yes, signature) ? yes.yes[signature] : undefined;
  if (grant && (grant.kind === "once" || grant.kind === "always")) return { verdict: "run", signature, kind, grant: grant.kind };
  if (kind !== "shell" && yes.fieldAi[fieldKey(handle, field)] === true) return { verdict: "run", signature, kind, grant: "field" };
  const firstLine = card.text.split("\n")[0] ?? "";
  return {
    verdict: "wait",
    signature,
    kind,
    reason: GATE_SAY.waiting,
    pending: {
      handle,
      field,
      title: typeof doc.title === "string" && doc.title ? doc.title : field,
      tinkId: card.id,
      kind,
      firstLine,
      text: card.text,
      author: card.author === "user" ? "you" : String(card.author),
      ...(kind === "shell" ? { command: parsed.body } : {}),
      signature,
    },
  };
}
