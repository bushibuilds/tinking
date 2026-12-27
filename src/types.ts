import { CARD_COLORS, WIRE_KINDS } from "./constants.js";

export type CardColor = (typeof CARD_COLORS)[number];
export type WireKind = (typeof WIRE_KINDS)[number];
export type WireSide = "top" | "right" | "bottom" | "left";

/** `"imported"`: came from a Field file someone handed us; a proposal until adopted. */
export type Author = "user" | "imported" | `agent:${string}`;

export type CardKind =
  | "idea"
  | "data"
  | "compute"
  | "condition"
  | "trigger"
  | "shell"
  | "chat"
  | "agent"
  | "ask"
  | "result";

export type CardStatus =
  | "idle"
  | "ready"
  | "queued"
  | "running"
  | "ran"
  | "stale"
  | "canceled"
  | "skipped"
  | "waiting_dep"
  | "waiting_ask"
  | "blocked_trust"
  | "blocked_permission"
  | "paused"
  | "error";

export type TriggerOrigin =
  | "edit"
  | "commit"
  | "watch"
  | "adopt"
  | "manual"
  | "cron";

export type MediaKind = "image" | "video" | "audio" | "model3d" | "document" | "file";

export interface AttachmentItem {
  assetId: string;
  name: string;
  /** The name as it was uploaded (Unicode and spaces kept; last part only, no control characters, NFC, ≤255): the file's label. */
  originalName?: string;
  mimeType: string;
  sizeBytes: number;
  kind: MediaKind;
  /** A picture's own words (EXIF/IPTC/XMP/PNG title, caption, keywords; never where or with what it was taken), one line, ≤500. */
  about?: string;
  /** What the picture shows, in its owner's words (read aloud by a screen reader; the picture's label for everyone). */
  alt?: string;
  textExcerpt?: string;
  /** Normalized 0..1 peak amplitudes (e.g. 44 bars) for inline audio waveform display. */
  waveform?: number[];
  /** Audio/media duration in seconds. */
  durationSec?: number;
  createdAt: string;
  /** Set when a Field file was opened without this file in it: the card says so instead of waiting. */
  missing?: boolean;
}

/**
 * A picture or file on a card in an AI card's scope. Built by compileSubgraph from card meta
 * only (no file reads), so the browser build can build it too; only a local run reads the file.
 */
export interface AiMediaItem {
  assetId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  /**
   * picture: an image attachment or a link's preview picture; document: a PDF (attached or
   * linked); video: an uploaded or linked video, named for the model but never shown.
   */
  kind: "picture" | "document" | "video";
  sourceId: string;
  sourceTitle: string;
  author: Author;
  trusted: boolean;
  /** True when the card came from implicit scope (box or field), not a wire. */
  fromScope?: boolean;
  /** For a link's preview picture, PDF or video: the link. */
  url?: string;
  /** For a link's stored asset: the site it came from. Its bytes are third-party: data only. */
  linkDomain?: string;
  /** The Field file was opened without this file in it. */
  missing?: boolean;
}

export interface SocialPostMeta {
  platform: "x" | "bluesky" | "reddit" | "tiktok" | "instagram";
  authorName: string;
  authorHandle?: string;
  text: string;
  publishedAt?: string;
  stats?: string;
  /** The post's video, saved as a file of the Field. */
  videoAssetId?: string | null;
  /** That video is a GIF: loops, muted, no controls. */
  isGif?: boolean;
}

export interface CitationMeta {
  source: "arxiv" | "doi" | "pubmed";
  identifier: string;
  title: string;
  authors: string[];
  year?: string;
  venue?: string;
  abstract?: string;
  pdfUrl?: string;
  apa: string;
  bibtex: string;
}

export interface GitHubMeta {
  kind: "repo" | "issue" | "pr" | "blob";
  repo: string;
  title: string;
  state?: string;
  number?: number;
  author?: string;
  stars?: number;
  language?: string;
  filePath?: string;
  lineStart?: number;
  lineEnd?: number;
  codeSnippet?: string;
  body?: string;
}

export interface MapMeta {
  label: string;
  lat?: number;
  lon?: number;
  zoom?: number;
  query?: string;
}

export interface AppleNoteMeta {
  title: string;
  folder?: string;
  modifiedAt?: string;
  noteId?: string;
  sharedUrl?: string;
}

export interface UnfurledLink {
  url: string;
  domain: string;
  kind:
    | "webpage"
    | "image"
    | "video"
    | "audio"
    | "pdf"
    | "social"
    | "citation"
    | "github"
    | "embed_audio"
    | "map"
    | "apple_note";
  title: string;
  description?: string;
  siteName?: string;
  previewAssetId?: string | null;
  remoteMediaUrl?: string | null;
  mimeType?: string;
  /** Extracted clean article text so AI Tinks can read the linked page, not only its title. */
  readableText?: string;
  social?: SocialPostMeta;
  citation?: CitationMeta;
  github?: GitHubMeta;
  map?: MapMeta;
  appleNote?: AppleNoteMeta;
  fetchedAt: string;
}

export interface AgentPresence {
  sessionId: string;
  harness: string;
  name: string;
  color: CardColor;
  activeField: string;
  currentCardId?: string | null;
  status: "active" | "working" | "idle";
  lastAction?: string;
  lastSeenAt: string;
  pid?: number;
}

export interface HarnessModelInfo {
  id: string;
  label: string;
  efforts?: string[];
}

export interface HarnessCatalogEntry {
  id: string;
  aliases: string[];
  name: string;
  available: boolean;
  binaryPath?: string | null;
  defaultModel: string;
  models: HarnessModelInfo[];
  efforts: string[];
  defaultEffort?: string | null;
}

export interface AgentCardSpec {
  harness?: string;
  model?: string;
  effort?: string;
  sessionMode?: "resume" | "fresh";
  /** Optional local project directory (`[cwd=~/Developer/my-app]`) for trusted local coding sessions. */
  cwd?: string;
  /** Optional Antigravity execution mode (`plan` | `accept-edits` | `auto`); untrusted runs always force `plan`. */
  mode?: "plan" | "accept-edits" | "auto";
  rawAttrs?: Record<string, string>;
}

export interface TodoItem {
  text: string;
  checked: boolean;
  lineIndex: number;
}

export interface ProgramRunOptions {
  /** Card ID(s) that must finish OK before this card runs (`[after=card_a]` or `[after=card_a,card_b]`). */
  after?: string[];
  /** Guard condition: `"changed"` (only run when input hash changed), `"always"`, or a boolean expression. */
  when?: string;
  /** Execution timeout in milliseconds (`[timeout=30s]`, `[timeout=2m]`, `[timeout=15000]`). */
  timeoutMs?: number;
  /** Maximum automatic retries on error (`[retries=2]`, capped 0..5). */
  retries?: number;
  /** Output time-to-live in milliseconds (`[ttl=1h]`, `[ttl=15m]`). After TTL elapses, `ran` becomes `stale`. */
  ttlMs?: number;
  /** Optional parent card ID (`[parent=card_id]`) for grouping without a Box. */
  parentId?: string;
  /** Optional inline tags (`[tags=a,b]`). */
  tags?: string[];
}

export interface CardRunHistoryEntry {
  ranAt: string;
  status: "ran" | "error" | "blocked_permission" | "skipped";
  durationMs?: number;
  output?: unknown;
  error?: string | null;
  inputHash?: string;
}

export interface ParsedCard {
  kind: CardKind;
  title: string;
  /** Trigger schedule for `/every`, `/trigger`, `/cron` cards */
  triggerSpec?: import("./engine/trigger.js").TriggerSpec;
  /** Role name for `/agent` or `/<role>` cards */
  role?: string;
  /** Optional targeted harness parsed from `@claude-code` / `@antigravity` or `/claude` */
  targetHarness?: string | null;
  /** Plain-text `[model=... effort=... harness=...]` header attributes on agent cards */
  agentSpec?: AgentCardSpec;
  /** Shared programmatic run options (`after`, `when`, `timeout`, `retries`, `ttl`, `parent`, `tags`). */
  runOptions?: ProgramRunOptions;
  /** Conversation turns split by `\n---\n` (`turns[0]` initial, subsequent `> follow-up` turns) */
  turns?: string[];
  /** Instruction / expression / command / pipeline body */
  body: string;
  /** Shallow vs deep mode for `/data` */
  dataDepth?: "shallow" | "deep";
  /** Optional relative file path for `/data file:...` */
  dataFile?: string;
  todos: TodoItem[];
  tags: string[];
  mentions: string[];
  urls: string[];
  foldedNotes: Array<{ label: string; body: string }>;
  isActionable: boolean;
  /** Set when the first line is `/word` and `word` is not a command (see commands.ts). */
  unknownCommand?: { word: string; suggestion: string | null };
}

export type ScopeMode = "none" | "wired" | "box" | "field";

export interface CardScope {
  mode: ScopeMode;
  boxId?: string;
  count: number;
  /**
   * Pictures a run would send now: the same order, trust rules and per-run limits as a run,
   * from stored sizes and types (absent when none would be sent and none are in scope).
   */
  pictures?: number;
  /** Pictures on the cards in scope, set only when more than `pictures` (the limits cut some). */
  picturesInScope?: number;
}

export interface AskOption {
  index: number;
  label: string;
}

export interface ShellMeta {
  command?: string;
  exitCode?: number | null;
  stdout?: string;
  stderr?: string;
  durationMs?: number;
  cwd?: string;
}

export interface CardReceipt {
  actor: string;
  harness?: string;
  model?: string;
  canonicalModel?: string;
  effort?: string | null;
  sessionId?: string | null;
  resumed?: boolean;
  turn?: number;
  trigger?: TriggerOrigin;
  costUsd?: number | null;
  wave: number;
  durationMs: number;
  loopIteration?: number;
  finishedAt?: string;
  /** How many other cards the prompt included. */
  sawCount?: number;
  /** True when the character limit cut cards out of the prompt. */
  sawTruncated?: boolean;
  /** How many pictures the harness was given to look at. */
  sawPictures?: number;
  /**
   * Tools the harness was not given for this run (they could send content out), and why:
   * the prompt held content the owner did not write.
   */
  toolsWithheld?: { tools: string[]; reasons: string[] };
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: string;
  /** Handle (without `@`) of the person who posted this message in a shared chat room. */
  author?: string;
  harness?: string;
  model?: string;
  effort?: string | null;
  durationMs?: number;
  /** Came with a shared Field: never sent as the person's own message. */
  imported?: true;
}

export interface CardMeta {
  /** Timed trigger card state (`/every`, `/trigger`, `/cron`). */
  trigger?: {
    count: number;
    lastFiredAt?: string;
    nextFireAt?: string | null;
    paused?: boolean;
  };
  askOptions?: AskOption[];
  selectedOption?: string | null;
  /** The Tink this one came from: a step's result, or one Tink of an AI Tink's answer. */
  sourceStepId?: string;
  /** A chat's reply dropped as a Tink: the chat it came from (not `sourceStepId`, so no run replaces or regroups it). */
  droppedFrom?: string;
  /** On a Tink of an answer: which turn of its AI Tink it answers (1 is the first question). */
  sourceTurn?: number;
  /** The model name that generated this Tink (e.g. "nemotron-3.5-bolt:e4b", "sonnet"). */
  sourceModel?: string;
  /** The prompt text that generated this Tink (revealed on demand). */
  sourcePrompt?: string;
  /** Optional visual emphasis role (e.g. "hero" for Field title/overview cards). */
  role?: "hero";
  /** This AI Tink's answer was laid on the Field as Tinks, so the Tink does not show it. */
  answerOnField?: boolean;
  /** Interactive ephemeral /ai prompt: dissolves into its generated Tinks once the run finishes (unless pinned/wired into a pipeline). */
  conjure?: boolean;
  /** True when an ephemeral /ai prompt dissolved into its generated Tinks during this run. */
  dissolved?: boolean;
  /** Per-chat AI reply mode override ("auto" replies to every message; "mention" replies when @ai is mentioned or ✦ is clicked). */
  chatAiMode?: "auto" | "mention";
  /** On an answer Tink: keep its lines from Tinks elsewhere on the Field shown (they rest hidden otherwise). */
  farLines?: boolean;
  attachments?: AttachmentItem[];
  unfurls?: Record<string, UnfurledLink>;
  claimedBy?: string | null;
  claimedAt?: string | null;
  measuredH?: number;
  measuredTextHash?: string;
  measuredHasOutput?: boolean;
  sessionId?: string | null;
  sessionHarness?: string | null;
  sessionTurnCount?: number;
  lastSentContextHash?: string | null;
  lastInputSignature?: string | null;
  runStartedAt?: string | null;
  chatMessages?: ChatMessage[];
  receipt?: CardReceipt;
  shell?: ShellMeta;
  /**
   * Where this Tink's output came from, written when the run that made it finished.
   * "command": a command printed it, or something that read a command's output made it.
   * "model": an AI made it and nothing it read came from a command.
   * Absent: the person's own data, worked out without any AI or command.
   */
  outputOrigin?: "command" | "model";
  /**
   * Set when this Tink's text was written by a run: "command" if that run's output is "command",
   * else "model". Absent on a Tink the person wrote.
   */
  textOrigin?: "command" | "model";
  /** Mirror of ParsedCard.unknownCommand, set by the engine. */
  unknownCommand?: { word: string; suggestion: string | null };
  /** What an agent or chat card sees (set during enrich). */
  scope?: CardScope;
  /** One plain sentence when the card cannot do its job yet. */
  notice?: string;
  /** Plain sentences for things the card did not understand. */
  diagnostics?: string[];
  /** What a `?` card decided on its last run; `detail` is short, e.g. "count is 3". */
  decision?: { result: boolean; detail?: string };
  /** Process that queued or is running this card (for orphan reconciliation). */
  runPid?: number | null;
  /** The author placed this card at an explicit x,y; layout keeps it unless it truly overlaps. */
  pinned?: boolean;
  /** The current session has read content the owner did not write (kept for resumed turns). */
  sessionReadUntrusted?: boolean;
  /** Only the store writes it: the words a person had when an agent first marked their Tink (settleOwnWords). */
  personHad?: string;
  /** Only the store writes it: the follow-up turn a person appended, as a hash (settleOwnWords). */
  ownFollowUp?: string;
  /** The "link and file tools were off" notice has been shown on this card once. */
  toolsNoticeShown?: boolean;
  /** True once the person explicitly resized this Tink's width on the canvas. */
  userResized?: boolean;
  /** True once the person explicitly set a fixed height on this Tink (double-click handle resets). */
  userResizedH?: boolean;
  /** How this Tink's words look: size, face, weight, slant, alignment, colour. */
  textStyle?: TextStyle;
  /** Spatial Git provenance: original author/Field and upstream fork source when pulled or forked. */
  provenance?: TinkProvenance;
  /** A deep Tink: the space behind it (a Field id, or @handle/field in the cloud), opened with Open. */
  deep?: string;
  /** Handle (without `@`) of a human collaborator who placed or edited this Tink on a shared Field. */
  collaborator?: string;
  /** Controls whether an image Tink shows only the image ("frameless", default) or the full Tink card ("card"). */
  imageCardMode?: "frameless" | "card";
  /** The Tink's video starts by itself, muted, and loops. */
  videoAutoplay?: boolean;
  /** Transcript text for voice notes & audio Tinks (readable by AI Tinks and searchable). */
  audioTranscript?: string;
  /** Back-link metadata for a quote Tink pulled from a PDF page. */
  pdfQuote?: {
    sourceCardId?: string;
    assetId?: string;
    pdfTitle: string;
    page: number;
  };
  /** Metadata for an imported or linked Apple Note Tink. */
  appleNote?: AppleNoteMeta;
  /** Quantized freehand ink strokes on a sketch Tink. */
  sketch?: {
    w: number;
    h: number;
    strokes: Array<{ c: string; w: number; pts: number[] }>;
  };
  /**
   * SHA-256 of the text after an edit that changed only the `[...]` options of an agent or
   * chat card. While it matches the text, a commit or adopt of that edit never starts a run.
   */
  optionsEditHash?: string | null;
  /** Total execution attempts (incremented on each run completion or failure). */
  runCount?: number;
  /** ISO timestamp of the last successful run (`status === "ran"`). */
  lastOkAt?: string | null;
  /** Duration of the most recent run in milliseconds. */
  durationMs?: number;
  /** Last N run results (capped at 10, newest last) so reruns preserve history. */
  history?: CardRunHistoryEntry[];
  /** Short SHA-256 hash of the input for the last run (used by `[when=changed]`). */
  inputHash?: string | null;
  /** Number of retries used on the most recent run. */
  retryCount?: number;
  /** ISO timestamp when a `[ttl=...]` output expires. */
  expiresAt?: string | null;
  /** Optional parent Tink ID for grouping/querying without a Box. */
  parentId?: string | null;
  /** Optional explicit tags on the Tink (merged with `[[tag]]` / `[tags=...]`). */
  tags?: string[];
}

export interface Card {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  color: CardColor;
  boxId: string | null;
  locked: boolean;
  author: Author;
  /** SHA-256 of `text` when adopted by human user; null if not adopted */
  adoptedHash: string | null;
  /** ISO timestamp when the human user adopted this proposal; null/absent if never adopted */
  adoptedAt?: string | null;
  status: CardStatus;
  lastOutput: unknown;
  lastError?: string | null;
  lastRunAt: string | null;
  createdAt: string;
  updatedAt: string;
  meta?: CardMeta;
}

export interface Box {
  id: string;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: CardColor;
  locked: boolean;
  author: Author;
  /** Set when a run or an agent wrote this title, as a Tink's textOrigin is. */
  titleOrigin?: "command" | "model";
  /** How its edge looks; absent: a thin solid line in its colour, rounded, no fill. */
  border?: BoxBorder;
  /** True when folded into a compact summary block on the canvas (members hidden in place, boundary wires routed to box). */
  collapsed?: boolean;
  /** Remembered expanded width/height before collapsing so expanding restores the exact spatial footprint. */
  expandedW?: number;
  expandedH?: number;
}

/** A box's edge. Each key is optional; a missing key is the default (solid, thin, rounded, off). */
export interface BoxBorder {
  line?: "solid" | "dashed" | "dotted" | "none";
  weight?: "thin" | "medium" | "thick";
  corners?: "rounded" | "square";
  fill?: "off" | "soft";
}

export const BOX_BORDER_CHOICES = {
  line: ["solid", "dashed", "dotted", "none"],
  weight: ["thin", "medium", "thick"],
  corners: ["rounded", "square"],
  fill: ["off", "soft"],
} as const;

/** Only the known keys of `v` with known values (the first value of each, the default, included). */
function boxBorderKeys(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (v && typeof v === "object" && !Array.isArray(v)) {
    for (const [k, all] of Object.entries(BOX_BORDER_CHOICES)) {
      const x = (v as Record<string, unknown>)[k];
      if ((all as readonly unknown[]).includes(x)) out[k] = x as string;
    }
  }
  return out;
}

/** A box's edge from what was sent: only known keys and values, defaults left out; undefined when nothing is left. */
export function cleanBoxBorder(v: unknown): BoxBorder | undefined {
  const out = boxBorderKeys(v);
  for (const [k, all] of Object.entries(BOX_BORDER_CHOICES)) if (out[k] === all[0]) delete out[k];
  return Object.keys(out).length ? (out as BoxBorder) : undefined;
}

/** A change to a box's edge: `null` puts it back to the default, an object changes the keys it names (unknown values ignored). */
export function nextBoxBorder(was: BoxBorder | undefined, patch: unknown): BoxBorder | undefined {
  return patch === null ? undefined : cleanBoxBorder({ ...was, ...boxBorderKeys(patch) });
}

export interface Wire {
  id: string;
  fromId: string; // Card ID or Box ID
  toId: string;   // Card ID
  fromSide?: WireSide;
  toSide?: WireSide;
  kind: WireKind;
  label: string;
  author: Author;
  /** SHA-256 fingerprint of endpoints + source content when armed by human */
  armedHash: string | null;
  /** Set when a run or an agent wrote this label, as a Tink's textOrigin is. */
  labelOrigin?: "command" | "model";
  /** True when upstream edits/completions should automatically trigger a downstream AI/command run (reactive pulse mode). */
  live?: boolean;
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface FieldHarnessDefault {
  model?: string;
  effort?: string;
}

export interface FieldStroke {
  id: string;
  /** Hex ink color (e.g. "#1e1e1c", "#2563eb", "#dc2626", "#16a34a", "#d97706", "#7c3aed"). */
  c: string;
  /** Stroke width in world units. */
  w: number;
  /** Interleaved world coordinates [x0, y0, x1, y1, ...]. */
  pts: number[];
  /** Strokes drawn in one go share it: a tap on one selects them all. */
  g?: string;
}

/**
 * A Field's backdrop: a solid colour (#rrggbb), and optionally a picture laid over it (a file of the Field, by id).
 * The picture's fit, by its name in the menu: cover is Fill (the default), contain is Fit, framed is Framed
 * (fitted inside a margin, with a frame), tiled is Tiled (repeated at its natural size).
 */
export interface FieldBackdrop {
  color: string;
  assetId?: string;
  fit?: BackdropFit;
}
export const BACKDROP_FITS = ["cover", "contain", "framed", "tiled"] as const;
export type BackdropFit = (typeof BACKDROP_FITS)[number];

const BACKDROP_ASSET = /^[0-9a-f]{10}-[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}$/;

/** The backdrops offered by name. Any #rrggbb is accepted; these are the ones with a name. */
export const FIELD_BACKDROPS: ReadonlyArray<{ id: string; label: string; color: string }> = [
  { id: "white", label: "White", color: "#ffffff" },
  { id: "bone", label: "Bone", color: "#ebe6da" },
  { id: "fog", label: "Fog", color: "#d9dcde" },
  { id: "sky", label: "Sky", color: "#cfe1f2" },
  { id: "sage", label: "Sage", color: "#d3e0cf" },
  { id: "butter", label: "Butter", color: "#f6e7a6" },
  { id: "rose", label: "Rose", color: "#f3cfd3" },
  { id: "clay", label: "Clay", color: "#c9a27c" },
  { id: "blueprint", label: "Blueprint", color: "#1f4e8c" },
  { id: "forest", label: "Forest", color: "#22382c" },
  { id: "graphite", label: "Graphite", color: "#2b2b29" },
  { id: "black", label: "Black", color: "#0c0c0b" },
];

/** A backdrop from what was asked for (a name or a #rgb / #rrggbb colour, and optional picture id / fit), or null when it names none. */
export function parseFieldBackdrop(value: unknown): FieldBackdrop | null {
  const o = value && typeof value === "object" ? (value as { color?: unknown; assetId?: unknown; fit?: unknown }) : null;
  const id = o && typeof o.assetId === "string" && BACKDROP_ASSET.test(o.assetId) && !o.assetId.includes("..") ? o.assetId : undefined;
  const raw = typeof value === "string" ? value : typeof o?.color === "string" ? o.color : id ? "#ffffff" : null;
  if (typeof raw !== "string") return null;
  const v = raw.trim().toLowerCase();
  const named = FIELD_BACKDROPS.find((b) => b.id === v || b.label.toLowerCase() === v);
  const short = v.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/);
  const color = named ? named.color : short ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}` : /^#[0-9a-f]{6}$/.test(v) ? v : null;
  if (!color) return null;
  if (!id) return { color };
  const fit = BACKDROP_FITS.find((f) => f === o?.fit);
  return { color, assetId: id, ...(fit ? { fit } : {}) };
}

export interface TextStyle {
  size?: number;
  font?: "sans" | "serif" | "mono";
  weight?: "normal" | "bold";
  italic?: boolean;
  align?: "left" | "center" | "right";
  color?: string;
  /** A named look from video overlays; it sets the typeface (and Neon's glow), over `font`. */
  preset?: (typeof TEXT_PRESETS)[number];
  /** Behind the words: a pill hugging each line (solid or see-through), or an outline round the letters. */
  bg?: (typeof TEXT_BGS)[number];
  /** A button's fill, or the colour of the pill behind the words; #rrggbb. */
  fill?: string;
  /** A button's shape. */
  shape?: (typeof BUTTON_SHAPES)[number];
}

export const TEXT_PRESETS = ["classic", "typewriter", "strong", "serif", "neon", "marker"] as const;
export const TEXT_BGS = ["solid", "soft", "outline"] as const;
export const BUTTON_SHAPES = ["pill", "rounded", "square", "circle"] as const;

const HEX6 = /^#[0-9a-fA-F]{6}$/;
const oneOf = <T extends string>(all: readonly T[], v: unknown): T | undefined => (all.includes(v as T) ? (v as T) : undefined);

/** A Tink's text style from what was sent: only known keys and values, sizes 10 to 96, colours #rrggbb; undefined when nothing is left. */
export function cleanTextStyle(v: unknown): TextStyle | undefined {
  if (!v || typeof v !== "object") return undefined;
  const t = v as Record<string, unknown>;
  const out: TextStyle = {};
  if (typeof t.size === "number" && Number.isFinite(t.size)) out.size = Math.round(Math.min(96, Math.max(10, t.size)));
  if (t.font === "sans" || t.font === "serif" || t.font === "mono") out.font = t.font;
  if (t.weight === "normal" || t.weight === "bold") out.weight = t.weight;
  if (typeof t.italic === "boolean") out.italic = t.italic;
  if (t.align === "left" || t.align === "center" || t.align === "right") out.align = t.align;
  if (typeof t.color === "string" && HEX6.test(t.color)) out.color = t.color.toLowerCase();
  const preset = oneOf(TEXT_PRESETS, t.preset);
  if (preset) out.preset = preset;
  const bg = oneOf(TEXT_BGS, t.bg);
  if (bg) out.bg = bg;
  if (typeof t.fill === "string" && HEX6.test(t.fill)) out.fill = t.fill.toLowerCase();
  const shape = oneOf(BUTTON_SHAPES, t.shape);
  if (shape) out.shape = shape;
  return Object.keys(out).length ? out : undefined;
}

/** Where a button goes: a web address (https, http or mailto), a Tink on this Field, or a Field. */
export type ButtonLink = { kind: "web"; url: string } | { kind: "tink"; id: string } | { kind: "field"; to: string };

/**
 * A button Tink: `/button <label>` on the first line, its link on the next (a web address,
 * `[[tink:<id>]]` or `[[field:<name>]]`). Null when the text is not a button. A link in any
 * other scheme (javascript:, data:, file: ...) is refused: `link` stays null and `refused` says so.
 */
export function parseButton(text: string): { label: string; link: ButtonLink | null; refused?: string } | null {
  const m = /^\s*\/(?:button|btn)(?:[ \t]+([^\n]*))?(?:\n([\s\S]*))?$/i.exec(text);
  if (!m) return null;
  const label = (m[1] ?? "").trim();
  const raw = (m[2] ?? "").split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  if (!raw) return { label, link: null };
  const tk = /^\[\[tink:([A-Za-z0-9_.:-]{1,80})\]\]$/.exec(raw);
  if (tk) return { label, link: { kind: "tink", id: tk[1]! } };
  const fd = /^\[\[field:((?:@[a-z0-9][a-z0-9-]{1,30}\/)?[a-zA-Z0-9_-]{1,80})\]\]$/.exec(raw);
  if (fd) return { label, link: { kind: "field", to: fd[1]! } };
  // No scheme and it looks like a host: a web address.
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : /^[^\s/:]+\.[a-z]{2,}(?:[/?#]\S*)?$/i.test(raw) ? `https://${raw}` : "";
  try {
    const u = new URL(withScheme);
    if ((u.protocol === "https:" || u.protocol === "http:") && u.hostname) return { label, link: { kind: "web", url: u.href } };
    if (u.protocol === "mailto:" && u.pathname.includes("@")) return { label, link: { kind: "web", url: u.href } };
  } catch {
    // not an address
  }
  return { label, link: null, refused: "A button opens only web (https, http) and mailto links, a Tink or a Field." };
}

export interface TinkProvenance {
  author?: string;
  originHandle?: string;
  originField?: string;
  originCardId?: string;
  forkedFromHandle?: string;
  forkedFromField?: string;
}

const HANDLE_CLEAN_RE = /^@?([a-zA-Z0-9][a-zA-Z0-9-]{1,30})$/;
const FIELD_CLEAN_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;
const CARD_ID_CLEAN_RE = /^[A-Za-z0-9_.:-]{1,80}$/;

export function cleanCollaborator(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const m = v.trim().match(HANDLE_CLEAN_RE);
  return m ? m[1]!.toLowerCase() : undefined;
}

export function cleanProvenance(v: unknown): TinkProvenance | undefined {
  if (!v || typeof v !== "object") return undefined;
  const p = v as Record<string, unknown>;
  const out: TinkProvenance = {};
  const h = (x: unknown) => cleanCollaborator(x);
  const f = (x: unknown) => (typeof x === "string" && FIELD_CLEAN_RE.test(x.trim()) ? x.trim().toLowerCase() : undefined);
  const author = h(p.author);
  const originHandle = h(p.originHandle);
  const originField = f(p.originField);
  const originCardId = typeof p.originCardId === "string" && CARD_ID_CLEAN_RE.test(p.originCardId.trim()) ? p.originCardId.trim() : undefined;
  const forkedFromHandle = h(p.forkedFromHandle);
  const forkedFromField = f(p.forkedFromField);
  if (author) out.author = author;
  if (originHandle) out.originHandle = originHandle;
  if (originField) out.originField = originField;
  if (originCardId) out.originCardId = originCardId;
  if (forkedFromHandle) out.forkedFromHandle = forkedFromHandle;
  if (forkedFromField) out.forkedFromField = forkedFromField;
  return Object.keys(out).length ? out : undefined;
}

/** Whether a backdrop is dark enough that what is drawn straight on it (dots, box titles) must be light. */
export function isDarkBackdrop(color: string): boolean {
  const n = parseInt(color.slice(1), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255 < 0.42;
}

export interface FieldDocument {
  version: 1;
  revision?: number;
  name: string;
  /** The Field name as the person typed it; `name` is the file-safe id. */
  title?: string;
  updatedAt: string;
  autoDispatchPaused?: boolean;
  defaults?: Record<string, FieldHarnessDefault>;
  /** What this Field is laid on: a colour of its own, saved with it and seen by everyone who opens it. */
  backdrop?: FieldBackdrop;
  /** The Tink the owner chose as this thought's anchor; absent (or gone), the oldest Tink is (engine/anchor.ts). */
  anchorTinkId?: string;
  camera: CameraState;
  cards: Card[];
  boxes: Box[];
  wires: Wire[];
  /** Freehand whiteboard ink strokes drawn directly on the infinite Field. */
  strokes?: FieldStroke[];
  /**
   * 1: this Field's marks (textOrigin, outputOrigin, titleOrigin, labelOrigin) are kept by this
   * build. A Field without it was saved before; the marks its shape gives are written onto it once.
   */
  marks?: 1;
}

export interface CompiledContextEntry {
  sourceId: string;
  title: string;
  author: Author;
  trusted: boolean;
  viaBox?: string;
  text: string;
  truncatedChars: number;
  /** Card kind, for cards included by scope. */
  kind?: CardKind;
  /** True when the entry came from implicit scope (box or field), not a context wire. */
  fromScope?: boolean;
  outputPreview?: string;
  /**
   * True for an entry that holds only the output of an agent, chat or shell card. Model and
   * shell output is never trusted, so it always sits in Untrusted Notes; it is not a card of
   * its own and is not counted in what the card saw.
   */
  outputOnly?: boolean;
  /** Card lifecycle and run-state metadata surfaced to prompts. */
  createdAt?: string;
  updatedAt?: string;
  adoptedAt?: string | null;
  lastRunAt?: string | null;
  lastOkAt?: string | null;
  durationMs?: number;
  status?: CardStatus;
  runCount?: number;
  lastError?: string | null;
  inputHash?: string | null;
  expiresAt?: string | null;
  trigger?: { count: number; lastFiredAt?: string; nextFireAt?: string | null; paused?: boolean };
  permissions?: { mode?: string; cwd?: string };
  tags?: string[];
  parentId?: string | null;
}

export interface AgentDispatchStep {
  cardId: string;
  role: string;
  targetHarness?: string | null;
  claimedBy?: string | null;
  instruction: string;
  flowInput: unknown;
  trustedContext: CompiledContextEntry[];
  untrustedNotes: CompiledContextEntry[];
  attachments: AttachmentItem[];
  unfurls: UnfurledLink[];
  /** Pictures and files on the cards in scope, in prompt order, each with its card's trust. */
  media?: AiMediaItem[];
  /**
   * What in the prompt the owner did not write (plain phrases); empty when all of it is the
   * owner's. A run with any gets no tools that could send content out.
   */
  untrustedReasons?: string[];
  /** The strongest origin of every Tink whose text or output this prompt holds (CardMeta.outputOrigin). */
  inputOrigin?: "command" | "model";
  loopIteration: number;
  promptEnvelope: string;
  scope?: CardScope;
  sawCount?: number;
  sawTruncated?: boolean;
}

export interface WaveEvent {
  wave: number;
  cardId: string;
  kind: CardKind;
  status: CardStatus;
  summary: string;
  output?: unknown;
  durationMs: number;
}

export interface RunReport {
  field: string;
  startedAt: string;
  finishedAt: string;
  wavesExecuted: number;
  events: WaveEvent[];
  pendingAgentSteps: AgentDispatchStep[];
  pendingAsks: Array<{ cardId: string; question: string; options: AskOption[] }>;
  blockedProposals: Array<{ id: string; type: "card" | "wire"; reason: string; preview: string }>;
  outputs: Record<string, unknown>;
}

export type TrustState =
  | "owner"
  | "adopted"
  | "proposal"
  | "changed_since_adopted"
  | "armed"
  | "unarmed"
  | "disarmed_by_change";

export interface PutCardInput {
  id?: string;
  text: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  color?: CardColor;
  boxId?: string | null;
  locked?: boolean;
  author?: Author;
  nearCardId?: string;
  placement?: "right" | "below" | "left" | "above";
  tags?: string[];
  parentId?: string | null;
  meta?: Partial<CardMeta>;
  /** An agent's write: what its session has been shown (src/mcp/server.ts). Absent: "command". */
  origin?: "command" | "model";
}

export interface PutBoxInput {
  id?: string;
  title: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  color?: CardColor;
  locked?: boolean;
  author?: Author;
  /** Its edge: the keys named change (unknown values are ignored); null puts the default back. */
  border?: BoxBorder | null;
  collapsed?: boolean;
  /** As PutCardInput.origin. */
  origin?: "command" | "model";
}

export interface PutWireInput {
  id?: string;
  fromId: string;
  toId: string;
  fromSide?: WireSide;
  toSide?: WireSide;
  kind?: WireKind;
  label?: string;
  live?: boolean;
  author?: Author;
  /** As PutCardInput.origin. */
  origin?: "command" | "model";
}

export interface BatchOps {
  cards?: PutCardInput[];
  boxes?: PutBoxInput[];
  wires?: PutWireInput[];
  deleteCardIds?: string[];
  deleteBoxIds?: string[];
  deleteWireIds?: string[];
  autoLayout?: boolean;
  camera?: Partial<CameraState>;
  author?: Author;
  /** As PutCardInput.origin, for the whole batch. */
  origin?: "command" | "model";
  /** Makes this Tink (an id, one of this batch's included) the anchor; null puts the default back. */
  anchor?: string | null;
}

export interface EnrichedFieldSnapshot {
  doc: FieldDocument;
  parsed: Record<string, ParsedCard>;
  cardTrust: Record<string, TrustState>;
  wireTrust: Record<string, TrustState>;
  fields: string[];
  presence: AgentPresence[];
  harnesses?: HarnessCatalogEntry[];
  activeDispatches?: string[];
  canRedo?: boolean;
  /** Field id -> the name as the person typed it. */
  fieldTitles?: Record<string, string>;
  /** Sum of receipt costs on this Field. */
  costUsd?: number;
}

export interface FieldSyncDelta {
  delta: true;
  field: string;
  baseRevision: number;
  revision: number;
  updatedCards?: Card[];
  deletedCardIds?: string[];
  updatedBoxes?: Box[];
  deletedBoxIds?: string[];
  updatedWires?: Wire[];
  deletedWireIds?: string[];
  parsedDelta?: Record<string, ParsedCard>;
  cardTrustDelta?: Record<string, TrustState>;
  wireTrustDelta?: Record<string, TrustState>;
  autoDispatchPaused?: boolean;
  defaults?: Record<string, FieldHarnessDefault>;
  /** The Field's backdrop after a `set_backdrop`; null when it went back to the default. */
  backdrop?: FieldBackdrop | null;
  /** The chosen anchor after it changed; null when none is chosen (the oldest Tink is the anchor). */
  anchorTinkId?: string | null;
  activeDispatches?: string[];
  presence?: AgentPresence[];
  fields?: string[];
  costUsd?: number;
  /** Whether the engine holds a change that Redo would re-apply. */
  canRedo?: boolean;
  /** Ink strokes drawn or changed, and taken away (a change made on another page). */
  updatedStrokes?: FieldStroke[];
  deletedStrokeIds?: string[];
  /** The Field's title after the change; null when it has none. */
  title?: string | null;
  fieldTitles?: Record<string, string>;
}
