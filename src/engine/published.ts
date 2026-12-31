// What goes up when a Field is published, and how a published Field is read back.
// Pure TypeScript: no Node built-ins and no DOM, so the local app, the browser view and the
// cloud service all read a published Field with this one file.
//
// A published Field is untrusted wherever it is read. It is a whitelist: every value is rebuilt
// from the fields listed here, checked one by one; anything else is dropped. Shapes that cannot
// be a published Field are refused with one plain sentence (PublishRefusal).
import { BRAND, CARD_COLORS, DEFAULT_AGENT_H, DEFAULT_CARD_H, DEFAULT_CHAT_H, DEFAULT_TERM_H, WIRE_KINDS } from "../constants.js";
import { collectWiredSubgraph, parseCard } from "./parser.js";
import { originalFilename } from "./picture-about.js";
import { fieldHeadline, fieldTitle, headingOf } from "./headline.js";
import { anchorOf, cleanDeep } from "./anchor.js";
import { cleanBoxBorder, cleanCollaborator, cleanProvenance, cleanTextStyle, parseFieldBackdrop, type BoxBorder, type TextStyle, type TinkProvenance } from "../types.js";
import type {
  AskOption,
  AttachmentItem,
  Box,
  Card,
  CardColor,
  CardMeta,
  CardStatus,
  ChatMessage,
  FieldBackdrop,
  FieldDocument,
  FieldStroke,
  MediaKind,
  UnfurledLink,
  Wire,
  WireKind,
  WireSide,
} from "../types.js";

export const PUBLISH_LIMITS = {
  docBytes: 2_000_000,
  cards: 2000,
  fileBytes: 25_000_000,
  files: 200,
  totalBytes: 150_000_000,
  outputBytes: 64_000,
  pictureBytes: 600_000,
} as const;

/** The other limits of the shape (section 2 of the contract). */
const L = {
  boxes: 400,
  wires: 6000,
  strokes: 2000,
  strokePts: 20_000,
  text: 60_000,
  title: 120,
  label: 80,
  coord: 10_000_000,
  minSize: 1,
  maxSize: 20_000,
  excerpt: 2000,
  transcript: 20_000,
  chatMessages: 200,
  chatChars: 20_000,
  attachments: 50,
  unfurls: 20,
  askOptions: 50,
  depth: 64,
} as const;

export class PublishRefusal extends Error {}

export interface PublishedFileRef {
  assetId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
}

export interface PublishedAttachment {
  assetId: string;
  name: string;
  originalName?: string;
  alt?: string;
  mimeType: string;
  sizeBytes: number;
  kind: MediaKind;
  textExcerpt?: string;
  waveform?: number[];
  durationSec?: number;
  width?: number;
  height?: number;
}

export interface PublishedSocial {
  platform: "x" | "bluesky" | "reddit" | "tiktok" | "instagram";
  authorName: string;
  authorHandle?: string;
  text: string;
  publishedAt?: string;
  stats?: string;
  videoAssetId?: string;
  isGif?: true;
}

/** An UnfurledLink with only what the renderer shows: no fetch time, no article text for AI. */
export interface PublishedUnfurl {
  url: string;
  domain: string;
  kind: UnfurledLink["kind"];
  title: string;
  description?: string;
  siteName?: string;
  previewAssetId?: string | null;
  mimeType?: string;
  /** Only on an Apple Note link, whose body it is. */
  readableText?: string;
  social?: PublishedSocial;
  citation?: UnfurledLink["citation"];
  github?: UnfurledLink["github"];
  map?: UnfurledLink["map"];
  appleNote?: { title: string; folder?: string };
}

export interface PublishedCardMeta {
  textStyle?: TextStyle;
  provenance?: TinkProvenance;
  deep?: string;
  collaborator?: string;
  askOptions?: AskOption[];
  selectedOption?: string | null;
  sourceStepId?: string;
  sourceTurn?: number;
  sourceModel?: string;
  sourcePrompt?: string;
  answerOnField?: boolean;
  conjure?: boolean;
  chatAiMode?: "auto" | "mention";
  farLines?: boolean;
  attachments?: PublishedAttachment[];
  unfurls?: Record<string, PublishedUnfurl>;
  measuredH?: number;
  measuredTextHash?: string;
  measuredHasOutput?: boolean;
  decision?: { result: boolean; detail?: string };
  pinned?: boolean;
  userResized?: boolean;
  userResizedH?: boolean;
  imageCardMode?: "frameless" | "card";
  videoAutoplay?: true;
  audioTranscript?: string;
  pdfQuote?: { sourceCardId?: string; assetId?: string; pdfTitle: string; page: number };
  chatMessages?: Array<{ role: "user" | "assistant"; text: string; author?: string }>;
}

export interface PublishedCard {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  color: CardColor;
  boxId: string | null;
  status?: CardStatus;
  output?: unknown;
  meta?: PublishedCardMeta;
}

export interface PublishedBox {
  id: string;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: CardColor;
  border?: BoxBorder;
  collapsed?: boolean;
  expandedW?: number;
  expandedH?: number;
}

export interface PublishedWire {
  id: string;
  fromId: string;
  toId: string;
  fromSide?: WireSide;
  toSide?: WireSide;
  kind: WireKind;
  label?: string;
  live?: boolean;
}

export interface PublishedStroke {
  id: string;
  c: string;
  w: number;
  pts: number[];
  /** Strokes drawn in one go share it. */
  g?: string;
}

export interface PublishedField {
  published: 1;
  name: string;
  title: string;
  backdrop?: FieldBackdrop;
  anchorTinkId?: string;
  cards: PublishedCard[];
  boxes: PublishedBox[];
  wires: PublishedWire[];
  strokes?: PublishedStroke[];
}

export interface PublishReport {
  tinks: number;
  wires: number;
  boxes: number;
  docBytes: number;
  files: PublishedFileRef[];
  fileBytes: number;
  /** data/table/compute Tinks that go with their last results */
  tables: number;
  /** chat Tinks that go with their messages */
  chats: number;
  commandOutputsLeftOut: number;
  /** Tinks made from a command's output (wired from one, at any distance) that go up without their results */
  derivedOutputsLeftOut: number;
  warnings: { cardId: string; first: string; kind: "path" | "key" }[];
}

// ---------------------------------------------------------------------------------------------
// Small checks

const NOT_PUBLISHED = "This is not a published thought.";
const RESERVED = new Set(["__proto__", "constructor", "prototype"]);
const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;
/** The asset store's ids: ten hex of the bytes' SHA-256, a dash, a plain file name. */
const ASSET_RE = /^[0-9a-f]{10}-[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}$/;
const MIME_RE = /^[A-Za-z0-9.+-]{1,60}\/[A-Za-z0-9.+-]{1,60}$/;
const URL_RE = /^https?:\/\/[^\s"'<>\\]{1,2000}$/i;
const HASH_RE = /^[A-Za-z0-9_-]{1,128}$/;
const HEX_COLOR = /^#[0-9a-f]{6}$/;
/**
 * The statuses a published Tink keeps: only ones that describe something finished. Anything that
 * asks for a next step (ready, waiting for an answer, queued, running, stale) arrives idle.
 */
const FINISHED_STATUSES = new Set<string>(["ran", "error", "skipped", "canceled"]);
const finishedStatus = (v: unknown): CardStatus | undefined =>
  str(v) && FINISHED_STATUSES.has(v) ? (v as CardStatus) : undefined;
const MEDIA_KINDS = new Set<string>(["image", "video", "audio", "model3d", "document", "file"]);
const UNFURL_KINDS = new Set<string>([
  "webpage", "image", "video", "audio", "pdf", "social", "citation", "github", "embed_audio", "map", "apple_note",
]);
const SIDES = new Set<string>(["top", "right", "bottom", "left"]);
const PLATFORMS = new Set<string>(["x", "bluesky", "reddit", "tiktok", "instagram"]);
const COLORS = CARD_COLORS as readonly string[];
const KINDS = WIRE_KINDS as readonly string[];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const str = (v: unknown): v is string => typeof v === "string";
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const cap = (v: unknown, max: number): string | undefined => (str(v) ? v.slice(0, max) : undefined);
/** A title or label on one line: newlines and other control characters become a space, then trim, then cap. */
const oneLine = (v: unknown, max: number): string =>
  str(v) ? v.slice(0, max * 4).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").trim().slice(0, max) : "";
const int = (v: unknown, lo: number, hi: number): number | undefined =>
  num(v) ? Math.round(clamp(v, lo, hi)) : undefined;
const isId = (v: unknown): v is string => str(v) && ID_RE.test(v) && !RESERVED.has(v);
const isAsset = (v: unknown): v is string => str(v) && ASSET_RE.test(v) && !v.includes("..");
const coord = (v: number) => clamp(v, -L.coord, L.coord);
const size = (v: number) => clamp(v, L.minSize, L.maxSize);
const colorOf = (v: unknown): CardColor => (str(v) && COLORS.includes(v) ? (v as CardColor) : "paper");

/** UTF-8 length of a string, without TextEncoder. */
export function utf8Bytes(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      n += 4;
      i++;
    } else n += 3;
  }
  return n;
}

/**
 * A plain JSON copy of anything handed to us: refuses the reserved keys anywhere and nesting
 * deeper than a Field has; numbers that are not finite become null; anything that is not JSON
 * (functions, undefined) is left out.
 */
function plainJson(v: unknown, depth: number): unknown {
  if (v === null || typeof v === "boolean" || typeof v === "string") return v;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (depth > L.depth) throw new PublishRefusal(`${NOT_PUBLISHED} It is nested too deeply.`);
  if (Array.isArray(v)) {
    const out: unknown[] = [];
    for (const x of v) {
      const c = plainJson(x, depth + 1);
      out.push(c === undefined ? null : c);
    }
    return out;
  }
  if (typeof v === "object") {
    const out: Obj = {};
    for (const k of Object.keys(v as Obj)) {
      if (RESERVED.has(k)) throw new PublishRefusal(`${NOT_PUBLISHED} It holds a key that is not allowed (${k}).`);
      const c = plainJson((v as Obj)[k], depth + 1);
      if (c !== undefined) out[k] = c;
    }
    return out;
  }
  return undefined;
}

/** The JSON text of an output, when it is small enough to go up. */
function outputSize(v: unknown): number {
  try {
    const s = JSON.stringify(v);
    return s === undefined ? Infinity : utf8Bytes(s);
  } catch {
    return Infinity;
  }
}

// ---------------------------------------------------------------------------------------------
// Meta, field by field

function cleanAttachments(v: unknown): PublishedAttachment[] {
  if (!Array.isArray(v)) return [];
  const out: PublishedAttachment[] = [];
  for (const a of v.slice(0, L.attachments)) {
    if (!isObj(a) || !isAsset(a.assetId) || !num(a.sizeBytes) || a.sizeBytes < 0) continue;
    const name = (cap(a.name, 255) ?? "")
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .replace(/^\.+/, "")
      .replace(/_+/g, "_")
      .slice(0, 80);
    const item: PublishedAttachment = {
      assetId: a.assetId,
      name: name || "file",
      mimeType: str(a.mimeType) && MIME_RE.test(a.mimeType) ? a.mimeType.toLowerCase() : "application/octet-stream",
      sizeBytes: Math.round(Math.min(a.sizeBytes, Number.MAX_SAFE_INTEGER)),
      kind: str(a.kind) && MEDIA_KINDS.has(a.kind) ? (a.kind as MediaKind) : "file",
    };
    // The label as uploaded travels; a picture's `about` (words hidden in the file) does not.
    // Its owner's words for what the picture shows (alt text) travel: they were written to be read.
    const alt = a.kind === "image" ? cap(a.alt, 300) : undefined;
    if (alt) item.alt = alt;
    const on = originalFilename(a.originalName);
    if (on) item.originalName = on;
    const ex = cap(a.textExcerpt, L.excerpt);
    if (ex) item.textExcerpt = ex;
    if (Array.isArray(a.waveform)) {
      const wf = a.waveform.slice(0, 96).map((n) => (num(n) ? Math.round(clamp(n, 0, 1) * 1000) / 1000 : 0));
      if (wf.length) item.waveform = wf;
    }
    if (num(a.durationSec) && a.durationSec >= 0) item.durationSec = Math.round(Math.min(a.durationSec, 1e7) * 100) / 100;
    const w = int(a.width, 1, 100_000);
    const h = int(a.height, 1, 100_000);
    if (w !== undefined && h !== undefined) {
      item.width = w;
      item.height = h;
    }
    out.push(item);
  }
  return out;
}

function cleanSocial(v: unknown): PublishedSocial | undefined {
  if (!isObj(v) || !str(v.platform) || !PLATFORMS.has(v.platform)) return undefined;
  const s: PublishedSocial = {
    platform: v.platform as PublishedSocial["platform"],
    authorName: cap(v.authorName, 120) ?? "",
    text: cap(v.text, 5000) ?? "",
  };
  const handle = cap(v.authorHandle, 120);
  if (handle) s.authorHandle = handle;
  const at = cap(v.publishedAt, 40);
  if (at) s.publishedAt = at;
  const stats = cap(v.stats, 120);
  if (stats) s.stats = stats;
  if (isAsset(v.videoAssetId)) s.videoAssetId = v.videoAssetId;
  if (v.isGif === true) s.isGif = true;
  return s;
}

function cleanCitation(v: unknown): UnfurledLink["citation"] {
  if (!isObj(v) || (v.source !== "arxiv" && v.source !== "doi" && v.source !== "pubmed")) return undefined;
  const c: NonNullable<UnfurledLink["citation"]> = {
    source: v.source,
    identifier: cap(v.identifier, 200) ?? "",
    title: cap(v.title, 500) ?? "",
    authors: Array.isArray(v.authors) ? v.authors.filter(str).slice(0, 100).map((a) => a.slice(0, 200)) : [],
    apa: cap(v.apa, 2000) ?? "",
    bibtex: cap(v.bibtex, 5000) ?? "",
  };
  const year = cap(v.year, 10);
  if (year) c.year = year;
  const venue = cap(v.venue, 200);
  if (venue) c.venue = venue;
  const abs = cap(v.abstract, 5000);
  if (abs) c.abstract = abs;
  if (str(v.pdfUrl) && /^https:\/\//i.test(v.pdfUrl) && URL_RE.test(v.pdfUrl)) c.pdfUrl = v.pdfUrl;
  return c;
}

function cleanGitHub(v: unknown): UnfurledLink["github"] {
  if (!isObj(v) || (v.kind !== "repo" && v.kind !== "issue" && v.kind !== "pr" && v.kind !== "blob")) return undefined;
  const g: NonNullable<UnfurledLink["github"]> = {
    kind: v.kind,
    repo: cap(v.repo, 200) ?? "",
    title: cap(v.title, 500) ?? "",
  };
  const s = (k: "state" | "author" | "language" | "filePath" | "codeSnippet" | "body", max: number) => {
    const x = cap(v[k], max);
    if (x) g[k] = x;
  };
  const n = (k: "number" | "stars" | "lineStart" | "lineEnd") => {
    const x = int(v[k], 0, 1e9);
    if (x !== undefined) g[k] = x;
  };
  s("state", 40);
  s("author", 120);
  s("language", 60);
  s("filePath", 500);
  s("codeSnippet", 20_000);
  s("body", 20_000);
  n("number");
  n("stars");
  n("lineStart");
  n("lineEnd");
  return g;
}

function cleanMap(v: unknown): UnfurledLink["map"] {
  if (!isObj(v)) return undefined;
  const m: NonNullable<UnfurledLink["map"]> = { label: cap(v.label, 200) ?? "" };
  if (num(v.lat)) m.lat = clamp(v.lat, -90, 90);
  if (num(v.lon)) m.lon = clamp(v.lon, -180, 180);
  if (num(v.zoom)) m.zoom = clamp(v.zoom, 0, 22);
  const q = cap(v.query, 200);
  if (q) m.query = q;
  return m;
}

function cleanUnfurls(v: unknown): Record<string, PublishedUnfurl> {
  const out: Record<string, PublishedUnfurl> = {};
  if (!isObj(v)) return out;
  for (const u of Object.values(v).slice(0, L.unfurls)) {
    if (!isObj(u) || !str(u.url) || !URL_RE.test(u.url)) continue;
    let kind = str(u.kind) && UNFURL_KINDS.has(u.kind) ? (u.kind as PublishedUnfurl["kind"]) : "webpage";
    // No remote picture address ever goes up or comes in (loading one tells its sender who looked):
    // a picture, film or sound link with no stored copy shows as its title and domain.
    const stored = isAsset(u.previewAssetId);
    if (!stored && (kind === "image" || kind === "video" || kind === "audio")) kind = "webpage";
    const link: PublishedUnfurl = {
      url: u.url,
      domain: cap(u.domain, 255) ?? "",
      kind,
      title: cap(u.title, 300) ?? "",
    };
    const desc = cap(u.description, 1000);
    if (desc) link.description = desc;
    const site = cap(u.siteName, 120);
    if (site) link.siteName = site;
    link.previewAssetId = stored ? (u.previewAssetId as string) : null;
    if (str(u.mimeType) && MIME_RE.test(u.mimeType)) link.mimeType = u.mimeType.toLowerCase();
    if (kind === "apple_note") {
      const rt = cap(u.readableText, 20_000);
      if (rt) link.readableText = rt;
      if (isObj(u.appleNote)) {
        link.appleNote = { title: cap(u.appleNote.title, 300) ?? "" };
        const folder = cap(u.appleNote.folder, 120);
        if (folder) link.appleNote.folder = folder;
      }
    }
    const social = cleanSocial(u.social);
    if (social) link.social = social;
    const citation = cleanCitation(u.citation);
    if (citation) link.citation = citation;
    const github = cleanGitHub(u.github);
    if (github) link.github = github;
    const map = cleanMap(u.map);
    if (map) link.map = map;
    out[link.url] = link;
  }
  return out;
}

function cleanMeta(m: unknown): PublishedCardMeta | undefined {
  if (!isObj(m)) return undefined;
  const out: PublishedCardMeta = {};
  if (Array.isArray(m.askOptions)) {
    const opts: AskOption[] = [];
    for (const o of m.askOptions.slice(0, L.askOptions)) {
      if (!isObj(o) || !num(o.index) || !str(o.label)) continue;
      opts.push({ index: Math.round(clamp(o.index, 0, 1000)), label: o.label.slice(0, 500) });
    }
    if (opts.length) out.askOptions = opts;
  }
  if (m.selectedOption === null) out.selectedOption = null;
  else if (str(m.selectedOption)) out.selectedOption = m.selectedOption.slice(0, 500);
  if (isId(m.sourceStepId)) out.sourceStepId = m.sourceStepId;
  const turn = int(m.sourceTurn, 1, 10_000);
  if (turn !== undefined) out.sourceTurn = turn;
  const sm = cap(m.sourceModel, 80);
  if (sm) out.sourceModel = sm;
  const sp = cap(m.sourcePrompt, 400);
  if (sp) out.sourcePrompt = sp;
  for (const k of ["answerOnField", "conjure", "farLines", "measuredHasOutput", "pinned", "userResized", "userResizedH"] as const) {
    if (typeof m[k] === "boolean") out[k] = m[k] as boolean;
  }
  if (m.chatAiMode === "auto" || m.chatAiMode === "mention") out.chatAiMode = m.chatAiMode;
  const atts = cleanAttachments(m.attachments);
  if (atts.length) out.attachments = atts;
  const unfurls = cleanUnfurls(m.unfurls);
  if (Object.keys(unfurls).length) out.unfurls = unfurls;
  if (num(m.measuredH)) out.measuredH = size(m.measuredH);
  if (str(m.measuredTextHash) && HASH_RE.test(m.measuredTextHash)) out.measuredTextHash = m.measuredTextHash;
  if (isObj(m.decision) && typeof m.decision.result === "boolean") {
    out.decision = { result: m.decision.result };
    const d = cap(m.decision.detail, 200);
    if (d) out.decision.detail = d;
  }
  if (m.imageCardMode === "frameless" || m.imageCardMode === "card") out.imageCardMode = m.imageCardMode;
  const ts = cleanTextStyle(m.textStyle);
  if (ts) out.textStyle = ts;
  const prov = cleanProvenance(m.provenance);
  if (prov) out.provenance = prov;
  const collab = cleanCollaborator(m.collaborator);
  if (collab) out.collaborator = collab;
  const deep = cleanDeep(m.deep);
  if (deep) out.deep = deep;
  if (m.videoAutoplay === true) out.videoAutoplay = true;
  const tr = cap(m.audioTranscript, L.transcript);
  if (tr) out.audioTranscript = tr;
  if (isObj(m.pdfQuote) && str(m.pdfQuote.pdfTitle) && num(m.pdfQuote.page)) {
    const q: NonNullable<PublishedCardMeta["pdfQuote"]> = {
      pdfTitle: m.pdfQuote.pdfTitle.slice(0, 300),
      page: Math.round(clamp(m.pdfQuote.page, 1, 100_000)),
    };
    if (isId(m.pdfQuote.sourceCardId)) q.sourceCardId = m.pdfQuote.sourceCardId;
    if (isAsset(m.pdfQuote.assetId)) q.assetId = m.pdfQuote.assetId;
    out.pdfQuote = q;
  }
  if (Array.isArray(m.chatMessages)) {
    const msgs: Array<{ role: "user" | "assistant"; text: string; author?: string }> = [];
    for (const x of m.chatMessages.slice(-L.chatMessages)) {
      if (!isObj(x) || (x.role !== "user" && x.role !== "assistant") || !str(x.text)) continue;
      const a = cleanCollaborator(x.author);
      msgs.push({ role: x.role, text: x.text.slice(0, L.chatChars), ...(a ? { author: a } : {}) });
    }
    if (msgs.length) out.chatMessages = msgs;
  }
  return Object.keys(out).length ? out : undefined;
}

// ---------------------------------------------------------------------------------------------
// Reading

/**
 * Reads a published Field from its JSON text or from a value. Anything that is not one is
 * refused with a plain sentence; anything not in the whitelist is dropped.
 */
// One item of a published Field, cleaned as parsePublished cleans it. Shared with publishedKept, so a kept item is
// made by the very code a whole reading uses. `id` has been checked by the caller (fresh).
const boxShaped = (b: unknown): b is Obj => isObj(b) && num(b.x) && num(b.y) && num(b.w) && num(b.h);
function cleanBox(b: Obj, id: string): PublishedBox {
  const collapsed = b.collapsed === true;
  const box: PublishedBox = {
    id,
    title: oneLine(b.title, L.title),
    x: coord(b.x as number),
    y: coord(b.y as number),
    w: collapsed ? 280 : size(b.w as number),
    h: collapsed ? 88 : size(b.h as number),
    color: colorOf(b.color),
  };
  const border = cleanBoxBorder(b.border);
  if (border) box.border = border;
  if (collapsed) {
    box.collapsed = true;
    if (num(b.expandedW)) box.expandedW = size(b.expandedW);
    if (num(b.expandedH)) box.expandedH = size(b.expandedH);
  }
  return box;
}
const cardShaped = (c: unknown): c is Obj & { text: string; x: number; y: number; w: number; h: number } =>
  isObj(c) && str(c.text) && num(c.x) && num(c.y) && num(c.w) && num(c.h);
function cleanCard(c: Obj & { text: string; x: number; y: number; w: number; h: number }, id: string, inBox: boolean): PublishedCard {
  const card: PublishedCard = {
    id,
    x: coord(c.x),
    y: coord(c.y),
    w: size(c.w),
    h: size(c.h),
    text: c.text.slice(0, L.text),
    color: colorOf(c.color),
    boxId: inBox ? (c.boxId as string) : null,
  };
  const status = finishedStatus(c.status);
  if (status) card.status = status;
  if (c.output !== undefined && c.output !== null && outputSize(c.output) <= PUBLISH_LIMITS.outputBytes) card.output = c.output as PublishedCard["output"];
  const meta = cleanMeta(c.meta);
  if (meta) card.meta = meta;
  return card;
}
const wireJoins = (w: Obj, cardIds: ReadonlySet<string>, boxIds: ReadonlySet<string>): boolean =>
  str(w.fromId) && (cardIds.has(w.fromId) || boxIds.has(w.fromId)) && str(w.toId) && cardIds.has(w.toId) && str(w.kind) && KINDS.includes(w.kind);
function cleanWire(w: Obj, id: string): PublishedWire {
  const wire: PublishedWire = { id, fromId: w.fromId as string, toId: w.toId as string, kind: w.kind as WireKind };
  if (str(w.fromSide) && SIDES.has(w.fromSide)) wire.fromSide = w.fromSide as WireSide;
  if (str(w.toSide) && SIDES.has(w.toSide)) wire.toSide = w.toSide as WireSide;
  const label = oneLine(w.label, L.label);
  if (label) wire.label = label;
  if (w.live === true) wire.live = true;
  return wire;
}
/** A stroke's points, or null when it is dropped; refuses one with too many. */
function strokePoints(s: unknown): number[] | null {
  if (!isObj(s) || !num(s.w) || !Array.isArray(s.pts)) return null;
  if (s.pts.length > L.strokePts) throw new PublishRefusal(`${NOT_PUBLISHED} An ink stroke has more than ${L.strokePts} numbers.`);
  const pts: number[] = [];
  for (let i = 0; i + 1 < s.pts.length; i += 2) {
    const px = s.pts[i], py = s.pts[i + 1];
    if (num(px) && num(py)) pts.push(coord(px), coord(py));
  }
  return pts.length < 2 ? null : pts;
}
function cleanStroke(s: Obj, id: string, pts: number[]): PublishedStroke {
  const c = parseFieldBackdrop(str(s.c) ? s.c : "");
  return { id, c: c && HEX_COLOR.test(c.color) ? c.color : "#1e1e1c", w: clamp(s.w as number, 0.5, 64), pts, ...(str(s.g) && /^[a-zA-Z0-9_-]{2,48}$/.test(s.g) ? { g: s.g } : {}) };
}

export function parsePublished(raw: string | unknown): PublishedField {
  let j: unknown;
  if (typeof raw === "string") {
    if (utf8Bytes(raw) > PUBLISH_LIMITS.docBytes) throw new PublishRefusal(`${NOT_PUBLISHED} It is larger than a published thought can be.`);
    try {
      j = JSON.parse(raw.replace(/^﻿/, ""));
    } catch {
      throw new PublishRefusal(`${NOT_PUBLISHED} It is not JSON.`);
    }
    j = plainJson(j, 0);
  } else {
    j = plainJson(raw, 0);
    let text: string | undefined;
    try {
      text = JSON.stringify(j);
    } catch {
      text = undefined;
    }
    if (text === undefined) throw new PublishRefusal(`${NOT_PUBLISHED} It is not JSON.`);
    if (utf8Bytes(text) > PUBLISH_LIMITS.docBytes) throw new PublishRefusal(`${NOT_PUBLISHED} It is larger than a published thought can be.`);
  }
  if (!isObj(j)) throw new PublishRefusal(`${NOT_PUBLISHED} It is not an object.`);
  if (j.published !== 1) throw new PublishRefusal(`${NOT_PUBLISHED} It is not version 1.`);
  if (!str(j.name) || !SLUG_RE.test(j.name)) throw new PublishRefusal(`${NOT_PUBLISHED} Its name is not a plain slug.`);
  if (!Array.isArray(j.cards)) throw new PublishRefusal(`${NOT_PUBLISHED} It has no Tinks list.`);
  const jBoxes = j.boxes === undefined ? [] : j.boxes;
  const jWires = j.wires === undefined ? [] : j.wires;
  const jStrokes = j.strokes === undefined ? [] : j.strokes;
  if (!Array.isArray(jBoxes) || !Array.isArray(jWires) || !Array.isArray(jStrokes)) {
    throw new PublishRefusal(`${NOT_PUBLISHED} Its boxes, wires or ink are not lists.`);
  }
  if (j.cards.length > PUBLISH_LIMITS.cards) throw new PublishRefusal(`${NOT_PUBLISHED} It has more than ${PUBLISH_LIMITS.cards} Tinks.`);
  if (jBoxes.length > L.boxes) throw new PublishRefusal(`${NOT_PUBLISHED} It has more than ${L.boxes} boxes.`);
  if (jWires.length > L.wires) throw new PublishRefusal(`${NOT_PUBLISHED} It has more than ${L.wires} wires.`);
  if (jStrokes.length > L.strokes) throw new PublishRefusal(`${NOT_PUBLISHED} It has more than ${L.strokes} ink strokes.`);

  const ids = new Set<string>();
  const fresh = (id: unknown, what: string): string => {
    if (!isId(id) || ids.has(id)) throw new PublishRefusal(`${NOT_PUBLISHED} A ${what} has a missing, repeated or unusable id.`);
    ids.add(id);
    return id;
  };

  const boxes: PublishedBox[] = [];
  for (const b of jBoxes) {
    if (!boxShaped(b)) throw new PublishRefusal(`${NOT_PUBLISHED} A box has no position or size.`);
    boxes.push(cleanBox(b, fresh(b.id, "box")));
  }
  const boxIds = new Set(boxes.map((b) => b.id));

  const cards: PublishedCard[] = [];
  for (const c of j.cards as unknown[]) {
    if (!cardShaped(c)) throw new PublishRefusal(`${NOT_PUBLISHED} A Tink has no text, position or size.`);
    cards.push(cleanCard(c, fresh(c.id, "Tink"), str(c.boxId) && boxIds.has(c.boxId)));
  }

  // A quote's PDF is kept only when the Field carries that file anyway.
  const files = new Set(publishedFiles({ cards } as PublishedField));
  for (const c of cards) {
    const q = c.meta?.pdfQuote;
    if (q?.assetId && !files.has(q.assetId)) delete q.assetId;
  }

  const cardIds = new Set(cards.map((c) => c.id));
  const wires: PublishedWire[] = [];
  for (const w of jWires) {
    if (!isObj(w)) throw new PublishRefusal(`${NOT_PUBLISHED} A wire is not an object.`);
    // A wire that does not join two of its Tinks (or a box to a Tink) is dropped.
    if (!wireJoins(w, cardIds, boxIds)) continue;
    wires.push(cleanWire(w, fresh(w.id, "wire")));
  }

  const strokes: PublishedStroke[] = [];
  for (const s of jStrokes) {
    const pts = strokePoints(s);
    if (!pts) continue;
    strokes.push(cleanStroke(s as Obj, fresh((s as Obj).id, "ink stroke"), pts));
  }

  const backdrop = j.backdrop === undefined ? null : parseFieldBackdrop(j.backdrop);
  const anchorTinkId = str(j.anchorTinkId) && cardIds.has(j.anchorTinkId) ? j.anchorTinkId : undefined;
  return {
    published: 1,
    name: j.name,
    title: oneLine(j.title, L.title),
    ...(backdrop ? { backdrop } : {}),
    ...(anchorTinkId ? { anchorTinkId } : {}),
    cards,
    boxes,
    wires,
    ...(strokes.length ? { strokes } : {}),
  };
}

/** Every file the Field points at: attachments, link previews, social videos. In first-seen order. */
export function publishedFiles(p: PublishedField): string[] {
  const seen = new Set<string>();
  const add = (id: unknown) => {
    if (isAsset(id)) seen.add(id);
  };
  add(p.backdrop?.assetId);
  for (const c of p.cards ?? []) {
    for (const a of c.meta?.attachments ?? []) add(a.assetId);
    for (const u of Object.values(c.meta?.unfurls ?? {})) {
      add(u.previewAssetId);
      add(u.social?.videoAssetId);
    }
  }
  return [...seen];
}

/**
 * A shared picture comes without its hidden data (where it was taken, by what camera), so its bytes can be other
 * than the ones its id was made from. The copy keeps it under the id its own bytes give: sha is their SHA-256 in hex.
 */
export const idOfBytes = (id: string, sha: string): string => sha.slice(0, 10) + id.slice(10);

/** The Field with those files under their new ids, everywhere it names them (a Tink's text does too). */
export function renameFiles(p: PublishedField, renamed: ReadonlyMap<string, string>): PublishedField {
  if (!renamed.size) return p;
  return JSON.parse(JSON.stringify(p), (_key, v) => (typeof v === "string" ? v.replace(/[0-9a-f]{10}-[\w-][\w.-]*/g, (id) => renamed.get(id) ?? id) : v)) as PublishedField;
}

// ---------------------------------------------------------------------------------------------
// Writing

const META_KEYS = [
  "askOptions", "selectedOption", "sourceStepId", "sourceTurn", "sourceModel", "sourcePrompt", "answerOnField", "conjure", "chatAiMode", "farLines", "attachments",
  "unfurls", "measuredH", "measuredTextHash", "measuredHasOutput", "decision", "pinned", "userResized",
  "userResizedH", "imageCardMode", "textStyle", "provenance", "deep", "collaborator", "videoAutoplay", "audioTranscript", "pdfQuote", "chatMessages",
  "trigger", "runCount", "lastOkAt", "durationMs", "history", "inputHash", "retryCount", "expiresAt", "parentId", "tags",
] as const;

/** What a command Tink, or a result made from one, keeps of its meta: only how it sits on the Field. */
const SIZE_KEYS = ["pinned", "measuredH", "measuredTextHash", "userResized", "userResizedH"] as const;

const SCOPES = new Set(["none", "wired", "box", "field"]);

/** The kinds whose output a command printed. The runtime marks their output with this same set. */
export const COMMAND_KINDS: ReadonlySet<string> = new Set(["shell"]);

/** A mark of where a Tink's output or text came from (CardMeta), or undefined for anything else. */
export function originOf(v: unknown): "command" | "model" | undefined {
  return v === "command" || v === "model" ? v : undefined;
}

/**
 * The author the runtime gives a step's `∴ Result` Tink. runtime.ts exports no constant for it:
 * upsertResultCard writes `author: \`agent:${BRAND}\`` (src/engine/runtime.ts, line 4090).
 */
const RUNTIME_AUTHOR = `agent:${BRAND}`;

interface ReachCard {
  id: string;
  text: string;
  boxId: string | null;
  author?: string;
  meta?: { sourceStepId?: string; droppedFrom?: string; outputOrigin?: unknown; textOrigin?: unknown } | null;
}

/**
 * Where what a command printed has gone on a Field. `commands`: the command Tinks (/sh, /term).
 * `derived`: every Tink given something a command printed or something made from it, to a fixed
 * point, by the app's own rule of what a Tink is given (runtime.ts, resolveScopeMode and
 * compileSubgraph): any wire into it from such a Tink (or from a box holding one); a result or
 * answer whose `sourceStepId` names one (or a chat reply dropped as a Tink, `droppedFrom`); and for an AI or chat Tink, first match wins:
 * `[sees=none|wired|box|field]` (or `[all]`), then only what is wired when a context wire comes in,
 * then the box it sits in, otherwise nothing. Its own answers are never what it reads.
 * `results`: the derived Tinks that are a run's written output (kind `result`, or a `sourceStepId`),
 * and every Tink of any kind, command Tinks included, whose `sourceStepId` or `droppedFrom` names a
 * command or a derived Tink.
 *
 * A Tink whose marks say a command's output is in it (`outputOrigin` or `textOrigin` "command",
 * written when a run finished) starts in `derived`, and in `results` when its text is the mark's,
 * whatever its shape is now. The shape rules above stay as the net for Fields made before the marks.
 *
 * Decided, and left as they are: a `/data file:` table is content the person put on the Field
 * (the dialog counts tables as going up); a harness Tink's own answer when nothing it was given
 * came from a command goes up too, even though a harness can run commands itself.
 */
export function commandReach(p: { cards: ReachCard[]; wires: Array<{ fromId: string; toId: string; kind: string }> }): {
  commands: Set<string>;
  derived: Set<string>;
  results: Set<string>;
} {
  const parsed = new Map(p.cards.map((c) => [c.id, parseCard(c.text)]));
  const commands = new Set(p.cards.filter((c) => COMMAND_KINDS.has(parsed.get(c.id)!.kind)).map((c) => c.id));
  const textMarked = (c: ReachCard) => originOf(c.meta?.textOrigin) === "command";
  const derived = new Set(
    p.cards.filter((c) => !commands.has(c.id) && (textMarked(c) || originOf(c.meta?.outputOrigin) === "command")).map((c) => c.id),
  );
  const tainted = (id: string) => commands.has(id) || derived.has(id);
  const members = new Map<string, ReachCard[]>();
  for (const c of p.cards) {
    if (!c.boxId) continue;
    const list = members.get(c.boxId);
    if (list) list.push(c);
    else members.set(c.boxId, [c]);
  }
  const into = new Map<string, Array<{ fromId: string; kind: string }>>();
  for (const w of p.wires) {
    const list = into.get(w.toId);
    if (list) list.push(w);
    else into.set(w.toId, [w]);
  }
  const ownAnswer = (c: ReachCard, of: string) => c.meta?.sourceStepId === of && c.author !== "user";
  const fromTainted = (fromId: string) => tainted(fromId) || (members.get(fromId) ?? []).some((m) => tainted(m.id));
  const reads = (c: ReachCard): boolean => {
    const wires = into.get(c.id) ?? [];
    if (wires.some((w) => fromTainted(w.fromId))) return true;
    const src = c.meta?.sourceStepId, from = c.meta?.droppedFrom;
    if ((src && tainted(src)) || (from && tainted(from))) return true;
    const pc = parsed.get(c.id)!;
    if (pc.kind !== "agent" && pc.kind !== "chat") return false;
    const opt = pc.agentSpec?.rawAttrs?.sees?.toLowerCase();
    const scope = opt && SCOPES.has(opt) ? opt : wires.some((w) => w.kind === "context") ? "wired" : c.boxId ? "box" : "none";
    if (scope === "wired") {
      return collectWiredSubgraph(p, c.id, { kindOf: (x) => parsed.get(x.id)!.kind }).hits.some((h) => tainted(h.card.id));
    }
    if (scope === "box") return (members.get(c.boxId ?? "") ?? []).some((m) => m.id !== c.id && !ownAnswer(m, c.id) && tainted(m.id));
    if (scope === "field") return p.cards.some((m) => m.id !== c.id && !ownAnswer(m, c.id) && tainted(m.id));
    return false;
  };
  for (let changed = commands.size + derived.size > 0; changed; ) {
    changed = false;
    for (const c of p.cards) {
      if (tainted(c.id) || !reads(c)) continue;
      derived.add(c.id);
      changed = true;
    }
  }
  // A Tink a run or a chat wrote from a command or a derived Tink is a written output, whatever it
  // looks like: a model's answer shaped as `/sh …` or `∴ …` is its words, not the person's. Command
  // kinds among them are already tainted for `reads` (they are in `commands`); every other kind is
  // in `derived` by the sourceStepId/droppedFrom rule of `reads`.
  const writtenFrom = (c: ReachCard) => {
    const src = c.meta?.sourceStepId, from = c.meta?.droppedFrom;
    return (!!src && tainted(src)) || (!!from && tainted(from));
  };
  const results = new Set(
    p.cards
      .filter((c) => textMarked(c) || writtenFrom(c) || (derived.has(c.id) && (parsed.get(c.id)!.kind === "result" || !!c.meta?.sourceStepId || !!c.meta?.droppedFrom)))
      .map((c) => c.id),
  );
  return { commands, derived, results };
}

type CardRole = "command" | "table" | "chat" | null;

/** The same reader the runtime uses to decide what a Tink is (it skips blank lines, as running does). */
function roleOf(text: string): CardRole {
  const k = parseCard(text).kind;
  if (COMMAND_KINDS.has(k)) return "command";
  if (k === "data" || k === "compute") return "table";
  if (k === "chat") return "chat";
  return null;
}

// (?:^|[^…]) and not a lookbehind: these are only tested, and an older Safari cannot read a lookbehind.
const PATH_RE = [
  /(?:^|[^\w.~/-])\/Users\/[^/\s]+\//,
  /(?:^|[^\w.~/-])\/home\/[^/\s]+\//,
  /(?:^|[^\w])[A-Za-z]:\\Users\\[^\\\s]+\\/i,
];
const KEY_RE = [
  /(?:^|[^A-Za-z0-9])sk-[A-Za-z0-9_-]{16,}/,
  /(?:^|[^A-Za-z0-9])ghp_[A-Za-z0-9]{20,}/,
  /(?:^|[^A-Za-z0-9])github_pat_[A-Za-z0-9_]{20,}/,
  /(?:^|[^A-Za-z0-9])AKIA[0-9A-Z]{16}/,
  /(?:^|[^A-Za-z0-9])xox[bp]-[A-Za-z0-9-]{10,}/,
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/,
  /(?:^|[^A-Za-z])(?:key|token|secret|password)\s*[=:]\s*\S{16,}/i,
];

/**
 * What the leak scan finds in one piece of text: a home folder that names a person, something
 * shaped like a secret. `~/` alone names nobody, so it is not flagged: a warning has to mean something.
 */
export function leakKinds(text: string): Array<"path" | "key"> {
  const out: Array<"path" | "key"> = [];
  if (PATH_RE.some((r) => r.test(text))) out.push("path");
  if (KEY_RE.some((r) => r.test(text))) out.push("key");
  return out;
}

/** A local file's extension to a likely type, for files the document names without one. */
function mimeFromName(name: string): string {
  const ext = (name.match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase();
  const t: Record<string, string> = {
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif",
    avif: "image/avif", svg: "image/svg+xml", mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime",
    mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4", pdf: "application/pdf",
    glb: "model/gltf-binary", stl: "model/stl",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    csv: "text/csv", txt: "text/plain", md: "text/markdown", json: "application/json",
  };
  return t[ext] ?? "application/octet-stream";
}

/** A slug for the document's file-safe id. */
function slugOf(name: string): string {
  const s = name.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/, "");
  return SLUG_RE.test(s) ? s : "field";
}

/**
 * What publishing keeps home because a command printed it (commandReach), plus `titles`: the boxes
 * whose title stays home, and `labels`: the wires whose label does. A title or label is kept home
 * when it is marked "command" (titleOrigin, labelOrigin), or when an AI made the box or the line
 * from such a Tink or an answer of one (the net for Fields from before the marks).
 */
export function keptHome(doc: FieldDocument): ReturnType<typeof commandReach> & { titles: Set<string>; labels: Set<string> } {
  const reach = commandReach(doc);
  const { derived, results } = reach;
  const S = new Set(doc.cards.filter((c) => results.has(c.id) || derived.has(c.id) || derived.has(c.meta?.sourceStepId ?? "") || derived.has(c.meta?.droppedFrom ?? "")).map((c) => c.id));
  for (const c of doc.cards) if (c.boxId && S.has(c.id)) S.add(c.boxId);
  const madeFromOutput = (author: string, id: string) => `${author}`.startsWith("agent:") && S.has(id);
  const titles = new Set(doc.boxes.filter((b) => originOf(b.titleOrigin) === "command" || madeFromOutput(b.author, b.id)).map((b) => b.id));
  const labels = new Set(
    doc.wires
      .filter((w) => w.label !== "∴" && (originOf(w.labelOrigin) === "command" || madeFromOutput(w.author, w.fromId) || madeFromOutput(w.author, w.toId)))
      .map((w) => w.id),
  );
  return { ...reach, titles, labels };
}

const hasValue = (v: unknown): boolean => v !== null && v !== undefined;

/**
 * Does this Field hold anything publishing would keep home because a command printed it: an
 * output, a decision, chat messages, a result's text, a box title or a wire label? `only` limits
 * the question to some Tinks and boxes (what a search answered with). An agent shown any of it
 * writes "command" from then on (src/mcp/server.ts).
 */
export function showsCommandOutput(doc: FieldDocument, only?: (id: string) => boolean): boolean {
  const { commands, derived, results, titles, labels } = keptHome(doc);
  const asked = only ?? (() => true);
  for (const c of doc.cards) {
    if (!asked(c.id)) continue;
    if (results.has(c.id) && c.text.trim()) return true;
    if (!commands.has(c.id) && !derived.has(c.id)) continue;
    if (hasValue(c.lastOutput) || c.meta?.shell || c.meta?.decision || c.meta?.chatMessages?.length) return true;
  }
  for (const b of doc.boxes) if (titles.has(b.id) && b.title.trim() && asked(b.id)) return true;
  return !only && doc.wires.some((w) => labels.has(w.id) && !!w.label?.trim());
}

/**
 * The Field without what showsCommandOutput looks for: what a tool that is not for reading
 * answers with, so it shows the agent nothing publishing keeps home. `heldText`: the Tinks
 * whose text was left out; `left`: how many values were left out.
 */
export function withoutHeld(doc: FieldDocument): { doc: FieldDocument; heldText: Set<string>; left: number } {
  const { commands, derived, results, titles, labels } = keptHome(doc);
  const heldText = new Set<string>();
  let left = 0;
  const cards = doc.cards.map((c) => {
    let out = c;
    if (results.has(c.id) && c.text.trim()) {
      out = { ...out, text: "" };
      heldText.add(c.id);
      left++;
    }
    if ((commands.has(c.id) || derived.has(c.id)) && (hasValue(c.lastOutput) || c.meta?.shell || c.meta?.decision || c.meta?.chatMessages?.length)) {
      const { shell: _s, decision: _d, chatMessages: _m, ...meta } = c.meta ?? {};
      out = { ...out, lastOutput: null, meta };
      left++;
    }
    return out;
  });
  const boxes = doc.boxes.map((b) => (titles.has(b.id) && b.title.trim() ? (left++, { ...b, title: "" }) : b));
  const wires = doc.wires.map((w) => (labels.has(w.id) && w.label?.trim() ? (left++, { ...w, label: "" }) : w));
  return left ? { doc: { ...doc, cards, boxes, wires }, heldText, left } : { doc, heldText, left };
}

/** The height a Tink goes up at when what it printed stays home: its kind's own, not the output's. */
function heightWithoutOutput(text: string): number {
  const k = parseCard(text).kind;
  return k === "shell" ? DEFAULT_TERM_H : k === "chat" ? DEFAULT_CHAT_H : k === "agent" ? DEFAULT_AGENT_H : DEFAULT_CARD_H;
}

/**
 * Is this output a plain note's own text, said again? (A Tink with no command that ran: its output is its
 * text.) Then it is kept once: the published form and the stored rows of a live Field leave it out, and
 * whoever reads them gives it back. A note with a checklist or a file has an output of its own.
 */
export function noteOutput(text: string, output: unknown, status: unknown): boolean {
  if (output !== text || status !== "ran") return false;
  const p = parseCard(text);
  return p.kind === "idea" && p.todos.length === 0;
}

// What goes up of one item, before it is read back (parsePublished): shared by toPublished and publishedKept.
/** The words of a `∴ Result (…)` Tink that go up (see toPublished). */
function resultTextOf(byCardId: ReadonlyMap<string, Card>, results: ReadonlySet<string>): (c: Card) => string {
  // What a run wrote from a command's output goes up without it. Only a `∴ Result (…)` Tink the
  // runtime itself wrote keeps its first line, and only when that line is exactly the runtime's own
  // words around the title of a source whose text goes up; anything else (a model's answer, however
  // it is shaped, or a result of a model-written step) goes up with no text at all.
  return (c: Card): string => {
    if (parseCard(c.text).kind !== "result" || c.author !== RUNTIME_AUTHOR) return "";
    const src = byCardId.get(c.meta?.sourceStepId ?? "");
    if (!src || results.has(src.id)) return "";
    const first = c.text.replace(/^\s+/, "").split(/\r?\n/, 1)[0]!.slice(0, 300);
    return first === `∴ Result (${parseCard(src.text).title})` ? first : "";
  };
}

/** One Tink as it goes up, and whether what a command printed was left out of it. */
function candidateCard(c: Card, isCommand: boolean, isResult: boolean, isDerived: boolean, resultText: (c: Card) => string): { out: Obj; left: "command" | "derived" | null } {
  // A command Tink a model wrote from a command's output is one of its results, not a command of the person's.
  const text = isResult ? resultText(c) : c.text;
  const out: Obj = { id: c.id, x: c.x, y: c.y, w: c.w, h: c.h, text, color: c.color, boxId: c.boxId };
  let left: "command" | "derived" | null = null;
  // Held back: the Tink goes up at its kind's own height, with nothing measured from the output.
  let held = false;
  if (isCommand) {
    if ((c.lastOutput !== null && c.lastOutput !== undefined) || c.meta?.shell) {
      left = "command";
      held = true;
    }
  } else if (isDerived || isResult) {
    if ((c.lastOutput !== null && c.lastOutput !== undefined) || c.meta?.decision || c.meta?.chatMessages?.length || isResult) {
      left = "derived";
      held = true;
    }
  } else {
    // A run in progress goes up as it rests.
    if (c.status !== "running" && c.status !== "queued") out.status = c.status;
    // A plain note's output is its own text: it goes up once, as its text (publishedToDocument gives it back).
    if (c.lastOutput !== null && c.lastOutput !== undefined && !noteOutput(c.text, c.lastOutput, c.status)) {
      // An output that cannot go up (a key that is never allowed, nested too deeply) stays here.
      try {
        out.output = plainJson(c.lastOutput, 0);
      } catch {
        // left out
      }
    }
  }
  if (c.meta) {
    const m: Obj = {};
    // A command Tink, or a result made from one, keeps only how it sits on the Field.
    const keys = isCommand || isResult ? SIZE_KEYS : META_KEYS;
    for (const k of keys) if ((c.meta as Obj)[k] !== undefined) m[k] = (c.meta as Obj)[k];
    if (isDerived) {
      delete m.decision;
      delete m.chatMessages;
    }
    // A `?` Tink's decision is part of its output: it goes up only with it.
    if (out.output === undefined) delete m.decision;
    // A height measured with the output showing says how long the output was.
    if (held && c.meta.measuredHasOutput === true) {
      for (const k of ["measuredH", "measuredTextHash", "measuredHasOutput"]) delete m[k];
    }
    if (held) delete m.userResizedH;
    out.meta = m;
  }
  if (held) out.h = Math.min(c.h, heightWithoutOutput(text));
  return { out, left };
}

function candidateBox(b: Box, titleHome: boolean): Obj {
  const border = cleanBoxBorder(b.border);
  return {
    id: b.id,
    title: titleHome ? "" : b.title,
    x: b.x,
    y: b.y,
    w: b.w,
    h: b.h,
    color: b.color,
    ...(border ? { border } : {}),
    ...(b.collapsed
      ? {
          collapsed: true,
          ...(num(b.expandedW) ? { expandedW: b.expandedW } : {}),
          ...(num(b.expandedH) ? { expandedH: b.expandedH } : {}),
        }
      : {}),
  };
}
function candidateWire(w: Wire, labelHome: boolean): Obj {
  return { id: w.id, fromId: w.fromId, toId: w.toId, fromSide: w.fromSide, toSide: w.toSide, kind: w.kind, label: labelHome ? "" : w.label, ...(w.live ? { live: true } : {}) };
}
function candidateStroke(s: FieldStroke): Obj {
  const thin = (pts: number[]): number[] => {
    if (pts.length <= L.strokePts) return pts;
    const step = Math.ceil(pts.length / 2 / (L.strokePts / 2));
    const out: number[] = [];
    for (let i = 0; i + 1 < pts.length; i += 2 * step) out.push(pts[i]!, pts[i + 1]!);
    return out;
  };
  return { id: s.id, c: s.c, w: s.w, pts: thin(s.pts), ...(s.g ? { g: s.g } : {}) };
}

/**
 * What goes up for a local Field, what the Publish dialog says about it, and the files to send.
 * Never: authors, hashes, receipts, sessions, run state, times, defaults, the camera, `scope`,
 * `shell` meta, or what a command Tink printed.
 */
export function toPublished(doc: FieldDocument): { field: PublishedField; files: PublishedFileRef[]; report: PublishReport } {
  let commandOutputsLeftOut = 0;
  let derivedOutputsLeftOut = 0;
  // What a command printed never leaves the computer, in any clothes (keptHome says where it went).
  const { commands, derived, results, titles, labels } = keptHome(doc);
  const byCardId = new Map(doc.cards.map((c) => [c.id, c]));
  const resultText = resultTextOf(byCardId, results);
  const cards = doc.cards.map((c: Card) => {
    const r = candidateCard(c, commands.has(c.id) && !results.has(c.id), results.has(c.id), derived.has(c.id), resultText);
    if (r.left === "command") commandOutputsLeftOut++;
    else if (r.left === "derived") derivedOutputsLeftOut++;
    return r.out;
  });
  for (const b of doc.boxes) if (titles.has(b.id) && b.title.trim()) derivedOutputsLeftOut++;
  for (const w of doc.wires) if (labels.has(w.id) && w.label?.trim()) derivedOutputsLeftOut++;
  const candidate = {
    published: 1,
    name: slugOf(doc.name),
    // The title is read from what goes up, never from a result left at home.
    title: oneLine(fieldHeadline({ name: doc.name, title: doc.title, cards: cards as unknown as Card[], wires: doc.wires }).title, L.title),
    ...(doc.backdrop ? { backdrop: doc.backdrop } : {}),
    // The anchor as it is now (chosen, or the oldest Tink): the Collective shows it for this Field.
    ...(anchorOf(doc) ? { anchorTinkId: anchorOf(doc)!.id } : {}),
    cards,
    boxes: doc.boxes.map((b: Box) => candidateBox(b, titles.has(b.id))),
    wires: doc.wires.map((w: Wire) => candidateWire(w, labels.has(w.id))),
    strokes: (doc.strokes ?? []).map(candidateStroke),
  };
  // The same reader every visitor uses: what goes up is exactly what comes back.
  const field = parsePublished(candidate);

  const byId = new Map<string, PublishedFileRef>();
  for (const c of field.cards) {
    for (const a of c.meta?.attachments ?? []) {
      if (!byId.has(a.assetId)) byId.set(a.assetId, { assetId: a.assetId, name: a.name, mimeType: a.mimeType, sizeBytes: a.sizeBytes });
    }
  }
  const files: PublishedFileRef[] = publishedFiles(field).map((id) => {
    const known = byId.get(id);
    if (known) return known;
    // A link's stored preview or video: the document holds no size for it (the caller reads the file).
    const name = id.slice(11);
    return { assetId: id, name, mimeType: mimeFromName(name), sizeBytes: 0 };
  });

  let tables = 0;
  let chats = 0;
  const warnings: PublishReport["warnings"] = [];
  for (const c of field.cards) {
    const role = roleOf(c.text);
    if (role === "table" && c.output !== undefined) tables++;
    if (role === "chat" && c.meta?.chatMessages?.length) chats++;
    let scan = c.text;
    if (c.output !== undefined) scan += `\n${typeof c.output === "string" ? c.output : JSON.stringify(c.output)}`;
    for (const m of c.meta?.chatMessages ?? []) scan += `\n${m.text}`;
    for (const a of c.meta?.attachments ?? []) if (a.textExcerpt) scan += `\n${a.textExcerpt}`;
    if (c.meta?.audioTranscript) scan += `\n${c.meta.audioTranscript}`;
    for (const u of Object.values(c.meta?.unfurls ?? {})) {
      for (const t of [u.title, u.description, u.siteName, u.readableText, u.social?.text, u.social?.authorName]) if (t) scan += `\n${t}`;
    }
    for (const kind of leakKinds(scan)) warnings.push({ cardId: c.id, first: c.text.trim().slice(0, 60), kind });
  }
  for (const b of field.boxes) for (const kind of leakKinds(b.title)) warnings.push({ cardId: b.id, first: b.title.trim().slice(0, 60), kind });
  for (const w of field.wires) {
    if (w.label) for (const kind of leakKinds(w.label)) warnings.push({ cardId: w.id, first: w.label.trim().slice(0, 60), kind });
  }

  const report: PublishReport = {
    tinks: field.cards.length,
    wires: field.wires.length,
    boxes: field.boxes.length,
    docBytes: utf8Bytes(JSON.stringify(field)),
    files,
    fileBytes: files.reduce((n, f) => n + f.sizeBytes, 0),
    tables,
    chats,
    commandOutputsLeftOut,
    derivedOutputsLeftOut,
    warnings,
  };
  return { field, files, report };
}

// ---------------------------------------------------------------------------------------------
// Kept between changes

interface KeptCard {
  key: string;
  ctx: string;
  cand: Obj;
  plain: unknown;
  err: unknown;
  bytes: number;
  heading: string | null;
  inBox: boolean | null;
  out: PublishedCard | null;
  files: string[] | null;
}
interface KeptPart {
  key: string;
  plain: unknown;
  err: unknown;
  bytes: number;
  done: boolean;
  out: PublishedBox | PublishedWire | PublishedStroke | null;
  pts: number[] | null;
  ptsErr: unknown;
}

/** What publishedKept keeps of one Field between its changes: each item's part of the published form, by id. */
export interface PublishedKeep {
  cards: Map<unknown, KeptCard>;
  boxes: Map<unknown, KeptPart>;
  wires: Map<unknown, KeptPart>;
  strokes: Map<unknown, KeptPart>;
  /** Items made again on the last call, and items taken as they were. */
  made: number;
  kept: number;
}

export function publishedKeep(): PublishedKeep {
  return { cards: new Map(), boxes: new Map(), wires: new Map(), strokes: new Map(), made: 0, kept: 0 };
}

const plainOf = (v: unknown, depth: number): { plain: unknown; err: unknown; bytes: number } => {
  try {
    const plain = plainJson(v, depth);
    return { plain, err: null, bytes: utf8Bytes(JSON.stringify(plain)) };
  } catch (e) {
    return { plain: undefined, err: e, bytes: 0 };
  }
};

/**
 * Exactly toPublished(doc).field (the same refusals too), with each Tink, box, wire and ink stroke made again only
 * when it changed: an item is kept, by id, with the JSON text of what it was made from and every fact about the rest
 * of the Field it reads (where a command's output reached, its box, its result's source), and made again when either
 * differs. What belongs to the whole Field (where a command's output reached, the title, the anchor, the ids, the
 * limits) is worked out again on every call, cheaply. A live thought's object keeps one PublishedKeep and calls this
 * on each change. test/published-kept.test.ts compares it with a whole build after random changes; the service does
 * the same through its object, and its object compares the two again now and then (live-core.js). The document must be
 * JSON (as a stored Field always is): values JSON cannot say (NaN, undefined in a list) are not told apart.
 * `keyOf`: the text an item is kept by, JSON.stringify unless given; one given must differ whenever anything this
 * reads of the item differs (a live thought's object gives its stored row, the same string while the row is unchanged).
 */
export function publishedKept(doc: FieldDocument, keep: PublishedKeep, keyOf: (item: object, kind: "c" | "b" | "w" | "s") => string = (it) => JSON.stringify(it)): PublishedField {
  const { commands, derived, results, titles, labels } = keptHome(doc);
  const byCardId = new Map(doc.cards.map((c) => [c.id, c]));
  const resultText = resultTextOf(byCardId, results);
  let made = 0, kept = 0;
  const cards = new Map<unknown, KeptCard>();
  const cardList: KeptCard[] = [];
  for (const c of doc.cards) {
    const isResult = results.has(c.id), isDerived = derived.has(c.id);
    const isCommand = commands.has(c.id) && !isResult;
    const ctx = `${isCommand ? 1 : 0}${isResult ? 1 : 0}${isDerived ? 1 : 0}${isResult ? resultText(c) : ""}`;
    const key = keyOf(c, "c");
    let k = keep.cards.get(c.id);
    if (!k || k.key !== key || k.ctx !== ctx) {
      const cand = candidateCard(c, isCommand, isResult, isDerived, resultText).out;
      const p = plainOf(cand, 2);
      k = { key, ctx, cand, plain: p.plain, err: p.err, bytes: p.bytes, heading: headingOf(cand.text as string), inBox: null, out: null, files: null };
      made++;
    } else kept++;
    cards.set(c.id, k);
    cardList.push(k);
  }
  const part = (map: Map<unknown, KeptPart>, into: Map<unknown, KeptPart>, id: unknown, key: string, cand: () => Obj): KeptPart => {
    let k = map.get(id);
    if (!k || k.key !== key) {
      const p = plainOf(cand(), 2);
      k = { key, plain: p.plain, err: p.err, bytes: p.bytes, done: false, out: null, pts: null, ptsErr: null };
      made++;
    } else kept++;
    into.set(id, k);
    return k;
  };
  const boxes = new Map<unknown, KeptPart>(), wires = new Map<unknown, KeptPart>(), strokes = new Map<unknown, KeptPart>();
  const boxList = doc.boxes.map((b) => { const t = titles.has(b.id); return part(keep.boxes, boxes, b.id, `${t ? 1 : 0}${keyOf(b, "b")}`, () => candidateBox(b, t)); });
  const wireList = doc.wires.map((w) => { const l = labels.has(w.id); return part(keep.wires, wires, w.id, `${l ? 1 : 0}${keyOf(w, "w")}`, () => candidateWire(w, l)); });
  const strokeList = (doc.strokes ?? []).map((st) => part(keep.strokes, strokes, st.id, keyOf(st, "s"), () => candidateStroke(st)));
  keep.cards = cards;
  keep.boxes = boxes;
  keep.wires = wires;
  keep.strokes = strokes;
  keep.made = made;
  keep.kept = kept;

  // The candidate's head, as toPublished makes it; then the reading of it, in parsePublished's order.
  const headingByCand = new Map<Obj, string | null>(cardList.map((k) => [k.cand, k.heading]));
  const anchor = anchorOf(doc);
  const head = {
    published: 1,
    name: slugOf(doc.name),
    title: oneLine(fieldTitle({ name: doc.name, title: doc.title, cards: cardList.map((k) => k.cand) as unknown as Card[], wires: doc.wires }, (c) => headingByCand.get(c as unknown as Obj) ?? null), L.title),
    ...(doc.backdrop ? { backdrop: doc.backdrop } : {}),
    ...(anchor ? { anchorTinkId: anchor.id } : {}),
  };
  const j = plainJson(head, 0) as Obj;
  for (const k of cardList) if (k.err) throw k.err;
  for (const list of [boxList, wireList, strokeList]) for (const k of list) if (k.err) throw k.err;
  let bytes = utf8Bytes(JSON.stringify({ ...j, cards: [], boxes: [], wires: [], strokes: [] }));
  for (const list of [cardList, boxList, wireList, strokeList] as Array<Array<{ bytes: number }>>) {
    for (const k of list) bytes += k.bytes;
    if (list.length > 1) bytes += list.length - 1;
  }
  if (bytes > PUBLISH_LIMITS.docBytes) throw new PublishRefusal(`${NOT_PUBLISHED} It is larger than a published thought can be.`);
  if (j.published !== 1) throw new PublishRefusal(`${NOT_PUBLISHED} It is not version 1.`);
  if (!str(j.name) || !SLUG_RE.test(j.name)) throw new PublishRefusal(`${NOT_PUBLISHED} Its name is not a plain slug.`);
  if (cardList.length > PUBLISH_LIMITS.cards) throw new PublishRefusal(`${NOT_PUBLISHED} It has more than ${PUBLISH_LIMITS.cards} Tinks.`);
  if (boxList.length > L.boxes) throw new PublishRefusal(`${NOT_PUBLISHED} It has more than ${L.boxes} boxes.`);
  if (wireList.length > L.wires) throw new PublishRefusal(`${NOT_PUBLISHED} It has more than ${L.wires} wires.`);
  if (strokeList.length > L.strokes) throw new PublishRefusal(`${NOT_PUBLISHED} It has more than ${L.strokes} ink strokes.`);

  const ids = new Set<string>();
  const fresh = (id: unknown, what: string): string => {
    if (!isId(id) || ids.has(id)) throw new PublishRefusal(`${NOT_PUBLISHED} A ${what} has a missing, repeated or unusable id.`);
    ids.add(id);
    return id;
  };
  const outBoxes: PublishedBox[] = [];
  for (const k of boxList) {
    const b = k.plain;
    if (!boxShaped(b)) throw new PublishRefusal(`${NOT_PUBLISHED} A box has no position or size.`);
    const id = fresh(b.id, "box");
    if (!k.out) k.out = cleanBox(b, id);
    outBoxes.push(k.out as PublishedBox);
  }
  const boxIds = new Set(outBoxes.map((b) => b.id));
  const outCards: PublishedCard[] = [];
  let quotes = false;
  for (const k of cardList) {
    const c = k.plain;
    if (!cardShaped(c)) throw new PublishRefusal(`${NOT_PUBLISHED} A Tink has no text, position or size.`);
    const id = fresh(c.id, "Tink");
    const inBox = str(c.boxId) && boxIds.has(c.boxId);
    if (!k.out || k.inBox !== inBox) {
      k.out = cleanCard(c, id, inBox);
      k.inBox = inBox;
      k.files = null;
    }
    if (k.out.meta?.pdfQuote?.assetId) quotes = true;
    outCards.push(k.out);
  }
  // A quote's PDF is kept only when the Field carries that file anyway (a copy: what is kept is never changed).
  let finalCards = outCards;
  if (quotes) {
    const files = new Set<string>();
    for (const k of cardList) for (const f of (k.files ??= publishedFiles({ cards: [k.out!] } as PublishedField))) files.add(f);
    finalCards = outCards.map((c) => {
      const q = c.meta?.pdfQuote;
      if (!q?.assetId || files.has(q.assetId)) return c;
      const { assetId: _a, ...rest } = q;
      return { ...c, meta: { ...c.meta, pdfQuote: rest } };
    });
  }
  const cardIds = new Set(outCards.map((c) => c.id));
  const outWires: PublishedWire[] = [];
  for (const k of wireList) {
    const w = k.plain;
    if (!isObj(w)) throw new PublishRefusal(`${NOT_PUBLISHED} A wire is not an object.`);
    if (!wireJoins(w, cardIds, boxIds)) continue;
    const id = fresh(w.id, "wire");
    if (!k.out) k.out = cleanWire(w, id);
    outWires.push(k.out as PublishedWire);
  }
  const outStrokes: PublishedStroke[] = [];
  for (const k of strokeList) {
    if (!k.done) {
      try {
        k.pts = strokePoints(k.plain);
      } catch (e) {
        k.ptsErr = e;
      }
      k.done = true;
    }
    if (k.ptsErr) throw k.ptsErr;
    if (!k.pts) continue;
    const id = fresh((k.plain as Obj).id, "ink stroke");
    if (!k.out) k.out = cleanStroke(k.plain as Obj, id, k.pts);
    outStrokes.push(k.out as PublishedStroke);
  }
  const backdrop = j.backdrop === undefined ? null : parseFieldBackdrop(j.backdrop);
  const anchorTinkId = str(j.anchorTinkId) && cardIds.has(j.anchorTinkId) ? j.anchorTinkId : undefined;
  return {
    published: 1,
    name: j.name,
    title: oneLine(j.title, L.title),
    ...(backdrop ? { backdrop } : {}),
    ...(anchorTinkId ? { anchorTinkId } : {}),
    cards: finalCards,
    boxes: outBoxes,
    wires: outWires,
    ...(outStrokes.length ? { strokes: outStrokes } : {}),
  };
}

// ---------------------------------------------------------------------------------------------
// Into a document

const EPOCH = "1970-01-01T00:00:00.000Z";

/**
 * A document to show or import: every Tink, box and wire authored "imported", nothing adopted
 * or armed, automatic runs paused. Status, output and display meta are kept to be shown.
 */
export function publishedToDocument(p: PublishedField): FieldDocument {
  const cards: Card[] = p.cards.map((c) => {
    let meta: CardMeta | undefined;
    if (c.meta) {
      const { attachments, unfurls, chatMessages, ...rest } = c.meta;
      meta = { ...rest };
      if (attachments) {
        meta.attachments = attachments.map((a): AttachmentItem => ({ ...a, createdAt: EPOCH }));
      }
      if (unfurls) {
        const u: Record<string, UnfurledLink> = {};
        for (const [k, v] of Object.entries(unfurls)) u[k] = { ...(v as UnfurledLink), fetchedAt: EPOCH };
        meta.unfurls = u;
      }
      if (chatMessages) {
        // Marked: a stranger's "user" message is never sent as the person's own.
        meta.chatMessages = chatMessages.map((m, i): ChatMessage => ({
          id: `m${i + 1}`,
          role: m.role,
          text: m.text,
          ...(m.author ? { author: m.author } : {}),
          createdAt: EPOCH,
          imported: true,
        }));
      }
    }
    return {
      id: c.id,
      x: c.x,
      y: c.y,
      w: c.w,
      h: c.h,
      text: c.text,
      color: c.color,
      boxId: c.boxId,
      locked: false,
      author: "imported",
      adoptedHash: null,
      status: finishedStatus(c.status) ?? "idle",
      // A note that ran went up without its output, which is its text (before, it carried both).
      lastOutput: c.output !== undefined ? c.output : noteOutput(c.text, c.text, c.status) ? c.text : null,
      lastError: null,
      lastRunAt: null,
      createdAt: EPOCH,
      updatedAt: EPOCH,
      ...(meta ? { meta } : {}),
    };
  });
  return {
    version: 1,
    revision: 0,
    name: p.name,
    ...(p.title ? { title: p.title } : {}),
    updatedAt: EPOCH,
    autoDispatchPaused: true,
    ...(p.backdrop ? { backdrop: { ...p.backdrop } } : {}),
    ...(p.anchorTinkId ? { anchorTinkId: p.anchorTinkId } : {}),
    camera: { x: 0, y: 0, zoom: 1 },
    cards,
    boxes: p.boxes.map((b): Box => ({ ...b, ...(b.border ? { border: { ...b.border } } : {}), locked: false, author: "imported" })),
    wires: p.wires.map((w): Wire => ({
      id: w.id,
      fromId: w.fromId,
      toId: w.toId,
      ...(w.fromSide ? { fromSide: w.fromSide } : {}),
      ...(w.toSide ? { toSide: w.toSide } : {}),
      kind: w.kind,
      label: w.label ?? "",
      ...(w.live ? { live: true } : {}),
      author: "imported",
      armedHash: null,
    })),
    ...(p.strokes?.length ? { strokes: p.strokes.map((s) => ({ id: s.id, c: s.c, w: s.w, pts: [...s.pts], ...(s.g ? { g: s.g } : {}) })) } : {}),
  };
}
