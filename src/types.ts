import { CARD_COLORS, WIRE_KINDS } from "./constants.js";

export type CardColor = (typeof CARD_COLORS)[number];
export type WireKind = (typeof WIRE_KINDS)[number];

export type Author = "user" | `agent:${string}`;

export type CardKind =
  | "idea"
  | "data"
  | "compute"
  | "condition"
  | "shell"
  | "agent"
  | "ask"
  | "result";

export type CardStatus =
  | "idle"
  | "ready"
  | "running"
  | "ran"
  | "skipped"
  | "waiting_dep"
  | "waiting_ask"
  | "blocked_trust"
  | "error";

export type MediaKind = "image" | "video" | "document" | "file";

export interface AttachmentItem {
  assetId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: MediaKind;
  textExcerpt?: string;
  createdAt: string;
}

export interface UnfurledLink {
  url: string;
  domain: string;
  kind: "webpage" | "image" | "video";
  title: string;
  description?: string;
  siteName?: string;
  previewAssetId?: string | null;
  remoteMediaUrl?: string | null;
  mimeType?: string;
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

export interface TodoItem {
  text: string;
  checked: boolean;
  lineIndex: number;
}

export interface ParsedCard {
  kind: CardKind;
  title: string;
  /** Role name for `/agent` or `/<role>` cards */
  role?: string;
  /** Optional targeted harness parsed from `@claude-code` / `@antigravity` or `/claude-code` */
  targetHarness?: string | null;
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

export interface CardMeta {
  askOptions?: AskOption[];
  selectedOption?: string | null;
  sourceStepId?: string;
  attachments?: AttachmentItem[];
  unfurls?: Record<string, UnfurledLink>;
  claimedBy?: string | null;
  claimedAt?: string | null;
  measuredH?: number;
  measuredTextHash?: string;
  measuredHasOutput?: boolean;
  receipt?: {
    actor: string;
    harness?: string;
    wave: number;
    durationMs: number;
    loopIteration?: number;
  };
  shell?: ShellMeta;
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
}

export interface Wire {
  id: string;
  fromId: string; // Card ID or Box ID
  toId: string;   // Card ID
  kind: WireKind;
  label: string;
  author: Author;
  /** SHA-256 fingerprint of endpoints + source content when armed by human */
  armedHash: string | null;
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface FieldDocument {
  version: 1;
  revision?: number;
  name: string;
  updatedAt: string;
  camera: CameraState;
  cards: Card[];
  boxes: Box[];
  wires: Wire[];
}

export interface CompiledContextEntry {
  sourceId: string;
  title: string;
  author: Author;
  trusted: boolean;
  viaBox?: string;
  text: string;
  truncatedChars: number;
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
  loopIteration: number;
  promptEnvelope: string;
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
  meta?: Partial<CardMeta>;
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
}

export interface PutWireInput {
  id?: string;
  fromId: string;
  toId: string;
  kind?: WireKind;
  label?: string;
  author?: Author;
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
}

export interface EnrichedFieldSnapshot {
  doc: FieldDocument;
  parsed: Record<string, ParsedCard>;
  cardTrust: Record<string, TrustState>;
  wireTrust: Record<string, TrustState>;
  fields: string[];
  presence: AgentPresence[];
}
