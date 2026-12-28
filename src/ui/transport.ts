import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
import type {
  BackdropFit,
  EnrichedFieldSnapshot,
  FieldDocument,
  FieldStroke,
  PutBoxInput,
  PutCardInput,
  PutWireInput,
  RunReport,
} from "../types.js";
import type { FieldSyncDelta } from "./spatial-index.js";
import { liveInfo } from "./live.js";

export interface PdfPageClientItem {
  page: number;
  width: number;
  height: number;
  url: string;
  text: string;
}

export interface PdfPreviewClientData {
  pageCount: number;
  renderedCount: number;
  pages: PdfPageClientItem[];
}

export type TransportMode = "mcp" | "http" | "browser";

/** The engine running inside this page (site build). Same requests, same replies as the web server. */
export interface LocalEngine {
  /** A live Field: a request id of this page's own. */
  rid?(): string;
  /** A file's stored name, as the engine names it (its id is the first ten of its SHA-256, a dash, this). */
  assetName?(filename: string, mimeType: string): string;
  /** Resolves once stored Fields are loaded. */
  ready: Promise<void>;
  request(tool: string, body: Record<string, unknown>): Promise<unknown>;
  /** The Field to open when the address names none. */
  defaultField(preferred?: string | null): string;
  assetUrl(assetId: string): string | null;
  /** This browser's own Fields (the site's app page), for moving them into an account (chrome.ts). */
  fields?(): string[];
  docOf?(field: string): FieldDocument | null;
  /** Another tab of this browser changed these stored paths. */
  onRemoteChange(cb: (paths: string[]) => void): void;
  /** Whether this browser is keeping the Fields; called now with the current state, then on each change. */
  onStorageStatus?(cb: (s: StorageStatus) => void): () => void;
  /** Another page's change, as the change itself (a delta), or the whole Field (a snapshot). */
  onRemote?(cb: (raw: unknown) => void): void;
  /** The connection to the Field went (false; `why` when it will not come back) or came back (true). */
  onConnection?(cb: (ok: boolean, why?: string) => void): void;
  /** A line for the person that no request of theirs is waiting for (a held change the Field did not take). */
  onNotice?(cb: (line: string, keep?: string) => void): void;
  /** How the engine reads the Field the page shows now. */
  useDoc?(get: () => unknown): void;
  /** No more changes can be held (a live Field cut off): a new one is refused before it is made. */
  full?(): boolean;
}

/** `ok`: saved; `save-failed`: the last save did not go through (tried again on the next change); `memory-only`: this browser does not let the page save at all. */
export type StorageStatus = "ok" | "save-failed" | "memory-only";

let localEngine: LocalEngine | null = null;

/** Called by the site build's engine module before the canvas boots. */
export function useLocalEngine(engine: LocalEngine): void {
  localEngine = engine;
}

export interface SyncPayload {
  action:
    | "get"
    | "put_card"
    | "move_card"
    | "toggle_todo"
    | "delete_card"
    | "put_box"
    | "move_box"
    | "delete_box"
    | "put_wire"
    | "delete_wire"
    | "undo"
    | "tidy"
    | "report_heights"
    | "follow_up"
    | "run_card"
    | "cancel_card"
    | "reset_session"
    | "set_auto_pause"
    | "set_field_defaults"
    | "set_backdrop"
    | "set_anchor"
    | "chat_send"
    | "chat_post"
    | "chat_drop_card"
    | "chat_clear"
    | "redo"
    | "rename_field"
    | "duplicate_field"
    | "delete_field"
    | "search"
    | "set_box"
    | "create_field"
    | "field_faces"
    | "wall"
    | "retink_card"
    | "import_field"
    | "import_published"
    | "peek_field"
    | "put_stroke"
    | "put_strokes"
    | "delete_strokes"
    | "clear_strokes"
    | "list_apple_notes"
    | "get_apple_note"
    | "answer_ask";
  field: string;
  to?: string;
  query?: string;
  limit?: number;
  title?: string;
  color?: string;
  border?: Record<string, unknown> | null;
  collapsed?: boolean;
  card?: PutCardInput;
  cardId?: string;
  box?: PutBoxInput;
  boxId?: string;
  wire?: PutWireInput;
  wireId?: string;
  stroke?: Partial<FieldStroke> & { pts: number[] };
  strokes?: Array<Partial<FieldStroke> & { pts: number[] }>;
  strokeIds?: string[];
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  userResized?: boolean;
  userResizedH?: boolean;
  lineIndex?: number;
  mode?: "deoverlap" | "relayout";
  heights?: Record<string, number>;
  followUp?: string;
  paused?: boolean;
  cancelActive?: boolean;
  defaults?: Record<string, { model?: string; effort?: string }>;
  backdrop?: string | { color?: string; assetId?: string; fit?: BackdropFit } | null;
  message?: string;
  messageId?: string;
  text?: string;
  askAi?: boolean;
  holdRun?: boolean;
  chatAiMode?: "auto" | "mention";
  wireFromChat?: boolean;
  clientRevision?: number;
}

export interface AdoptPayload {
  action: "adopt_card" | "arm_wire" | "answer_ask" | "adopt_all";
  field: string;
  cardId?: string;
  expectedText?: string;
  wireId?: string;
  answer?: string;
  /** A typed answer for an /ask card that lists no options. */
  text?: string;
  /** adopt_all from Keep it: only notes, page steps and the wires into them. */
  keep?: boolean;
}

export interface UploadAssetPayload {
  field: string;
  filename: string;
  mimeType: string;
  base64Data: string;
  cardId?: string;
  text?: string;
  transcript?: string;
  waveform?: number[];
  durationSec?: number;
  x?: number;
  y?: number;
  backdrop?: boolean;
  fit?: BackdropFit;
}

export interface UnfurlPayload {
  field: string;
  url: string;
  cardId?: string;
  note?: string;
  x?: number;
  y?: number;
}

export interface RunResultPayload {
  snapshot: EnrichedFieldSnapshot;
  report?: RunReport;
}

export interface TransportCallbacks {
  onSnapshot: (snapshot: EnrichedFieldSnapshot, report?: RunReport) => void;
  onDelta?: (delta: FieldSyncDelta) => void;
  /** A new Tink was kept elsewhere than asked (someone else's was there): the page brings it into sight. */
  onAside?: (id: string) => void;
  onModeChange: (
    mode: TransportMode,
    caps: { canMessage: boolean; canUpdateContext: boolean; canOpenLinks: boolean },
  ) => void;
  onAssetResolved?: (assetId: string, url: string) => void;
  onToolInput?: (args: Record<string, unknown>) => void;
  onThemeChange?: () => void;
  onError?: (msg: string) => void;
  /** Live-update connection lost (false) or back (true). */
  onConnection?: (ok: boolean, why?: string) => void;
  /** A plain line from the engine for the person. */
  /** keep: the person's words the Field could not take, to copy. */
  onNotice?: (line: string, keep?: string) => void;
}

function isFieldSyncDelta(val: unknown): val is FieldSyncDelta {
  return (
    Boolean(val) &&
    typeof val === "object" &&
    (val as Record<string, unknown>).delta === true &&
    typeof (val as Record<string, unknown>).revision === "number"
  );
}

function extractDelta(raw: unknown): FieldSyncDelta | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const sc =
    "structuredContent" in obj && obj.structuredContent && typeof obj.structuredContent === "object"
      ? (obj.structuredContent as Record<string, unknown>)
      : obj;
  return isFieldSyncDelta(sc) ? sc : null;
}

function isEnrichedSnapshot(val: unknown): val is EnrichedFieldSnapshot {
  return (
    Boolean(val) &&
    typeof val === "object" &&
    "doc" in (val as Record<string, unknown>) &&
    "parsed" in (val as Record<string, unknown>)
  );
}

function extractSnapshotAndReport(raw: unknown): RunResultPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const sc =
    "structuredContent" in obj && obj.structuredContent && typeof obj.structuredContent === "object"
      ? (obj.structuredContent as Record<string, unknown>)
      : obj;

  if (isEnrichedSnapshot(sc.snapshot)) {
    const snap = sc.snapshot;
    if (!Array.isArray(snap.presence)) snap.presence = [];
    return {
      snapshot: snap,
      report: sc.report as RunReport | undefined,
    };
  }
  if (isEnrichedSnapshot(sc)) {
    if (!Array.isArray(sc.presence)) sc.presence = [];
    return {
      snapshot: sc,
      report: (sc as unknown as Record<string, unknown>).report as RunReport | undefined,
    };
  }
  return null;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const bin = atob(base64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export class FieldTransport {
  public mode: TransportMode = "http";
  public canMessage = false;
  public canUpdateContext = false;
  public canOpenLinks = false;

  private app: App | null = null;
  private sse: EventSource | null = null;
  private cb: TransportCallbacks;
  private currentFieldGetter: () => string;
  private currentStateGetter?: () => { revision?: number; activeCount: number };

  // CSP-safe blob URL cache for MCP App mode
  private assetBlobCache = new Map<string, string>();
  private assetPending = new Set<string>();
  private pdfPreviewCache = new Map<string, PdfPreviewClientData | "unavailable">();
  private pdfPreviewPending = new Set<string>();

  constructor(
    cb: TransportCallbacks,
    currentFieldGetter: () => string,
    currentStateGetter?: () => { revision?: number; activeCount: number },
    private readonly currentDocGetter?: () => unknown,
  ) {
    this.cb = cb;
    this.currentFieldGetter = currentFieldGetter;
    this.currentStateGetter = currentStateGetter;
  }

  public async init(): Promise<void> {
    // The site build always has its engine in the page (the app only starts after setting it), so
    // the MCP host and the web server paths below are never taken there and are left out of it.
    if (__SITE__ || localEngine) {
      await this.startBrowserMode(localEngine!);
      return;
    }
    const inIframe = window.parent !== window;
    if (inIframe) {
      const connected = await this.tryConnectMcp();
      if (connected) return;
    }
    this.startHttpMode();
  }

  private async tryConnectMcp(): Promise<boolean> {
    if (__SITE__) return false;
    try {
      const app = new App({ name: "Tinking", version: "0.6.0" }, {});

      // Register handlers BEFORE connect() so no notification is missed
      app.ontoolinput = (params) => {
        if (params?.arguments && this.cb.onToolInput) {
          this.cb.onToolInput(params.arguments as Record<string, unknown>);
        }
      };

      app.ontoolresult = (result) => {
        const extracted = extractSnapshotAndReport(result);
        if (extracted) {
          this.cb.onSnapshot(extracted.snapshot, extracted.report);
        }
      };

      app.onhostcontextchanged = (ctx) => {
        if (ctx?.theme) applyDocumentTheme(ctx.theme);
        if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
        this.cb.onThemeChange?.();
      };

      const connectPromise = app.connect().then(() => true);
      const timeoutPromise = new Promise<boolean>((resolve) =>
        window.setTimeout(() => resolve(false), 600),
      );

      const ok = await Promise.race([connectPromise, timeoutPromise]);
      if (!ok) return false;

      this.app = app;
      this.mode = "mcp";

      const ctx = app.getHostContext();
      if (ctx?.theme) applyDocumentTheme(ctx.theme);
      if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);

      const caps = app.getHostCapabilities() as Record<string, unknown> | undefined;
      this.canMessage = Boolean(caps?.message);
      this.canUpdateContext = Boolean(caps?.updateModelContext);
      this.canOpenLinks = Boolean(caps?.openLinks);

      this.cb.onModeChange("mcp", {
        canMessage: this.canMessage,
        canUpdateContext: this.canUpdateContext,
        canOpenLinks: this.canOpenLinks,
      });

      return true;
    } catch {
      return false;
    }
  }

  public get engine(): LocalEngine | null {
    return this.mode === "browser" ? localEngine : null;
  }

  private async startBrowserMode(engine: LocalEngine): Promise<void> {
    await engine.ready;
    this.mode = "browser";
    this.canOpenLinks = true;
    this.cb.onModeChange("browser", { canMessage: false, canUpdateContext: false, canOpenLinks: true });
    engine.onRemote?.((raw) => {
      const delta = extractDelta(raw);
      if (delta) return this.cb.onDelta?.(delta);
      const x = extractSnapshotAndReport(raw);
      if (x) this.cb.onSnapshot(x.snapshot);
    });
    engine.onConnection?.((ok, why) => this.cb.onConnection?.(ok, why));
    engine.onNotice?.((line, keep) => this.cb.onNotice?.(line, keep));
    engine.useDoc?.(() => this.currentDocGetter?.());
    // Another tab wrote: reload what this tab shows (never write over it).
    let timer: number | null = null;
    engine.onRemoteChange(() => {
      if (timer !== null) return;
      timer = window.setTimeout(() => {
        timer = null;
        void this.sync({ action: "get", field: this.currentFieldGetter() }).catch(() => {});
      }, 60);
    });
  }

  private startHttpMode(): void {
    if (__SITE__) return;
    this.mode = "http";
    this.canMessage = false;
    this.canUpdateContext = false;
    this.canOpenLinks = true;
    this.cb.onModeChange("http", {
      canMessage: false,
      canUpdateContext: false,
      canOpenLinks: true,
    });

    try {
      const es = new EventSource("/api/events");
      let refreshTimer: number | null = null;
      const scheduleRefresh = (ev?: MessageEvent) => {
        if (ev && typeof ev.data === "string" && ev.data) {
          try {
            const parsed = JSON.parse(ev.data) as {
              field?: string;
              presence?: boolean;
              revision?: number;
              activeCount?: number;
            };
            if (!parsed.presence && parsed.field) {
              if (parsed.field !== this.currentFieldGetter()) {
                return;
              }
              const cur = this.currentStateGetter?.();
              if (
                cur &&
                typeof parsed.revision === "number" &&
                cur.revision === parsed.revision &&
                (typeof parsed.activeCount !== "number" || cur.activeCount === parsed.activeCount)
              ) {
                return;
              }
            }
          } catch {
            // proceed with refresh
          }
        }
        if (refreshTimer !== null) return;
        refreshTimer = window.setTimeout(() => {
          refreshTimer = null;
          void this.sync({ action: "get", field: this.currentFieldGetter() }).catch(() => {});
        }, 60);
      };
      es.addEventListener("update", (ev) => scheduleRefresh(ev as MessageEvent));
      es.addEventListener("presence", (ev) => scheduleRefresh(ev as MessageEvent));
      es.addEventListener("stream", (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent).data) as { field?: string; cardId?: string; text?: string };
          if (parsed.cardId && typeof parsed.text === "string" && (!parsed.field || parsed.field === this.currentFieldGetter())) {
            liveInfo.streams[parsed.cardId] = parsed.text.slice(0, 16000);
            liveInfo.onChange?.();
          }
        } catch {
          // ignore malformed stream frame
        }
      });
      es.onmessage = (ev) => scheduleRefresh(ev);
      es.onerror = () => this.cb.onConnection?.(false);
      es.onopen = () => this.cb.onConnection?.(true);
      this.sse = es;
    } catch {
      // Ignore SSE errors when opened directly from filesystem
    }
  }

  /**
   * Resolves a stored assetId to a CSP-safe URL.
   * - HTTP mode: `/assets/<encoded>`
   * - MCP App mode: returns cached `blob:` URL immediately, or triggers `app_get_asset`
   *   and notifies `onAssetResolved` once ready.
   */
  public getAssetUrl(assetId: string): string | null {
    if (!assetId) return null;
    if (__SITE__ || this.mode === "browser") return localEngine?.assetUrl(assetId) ?? null;
    if (this.mode === "http") {
      return `/assets/${encodeURIComponent(assetId)}`;
    }
    const cached = this.assetBlobCache.get(assetId);
    if (cached) return cached;
    if (!this.assetPending.has(assetId) && this.app) {
      this.assetPending.add(assetId);
      void this.fetchMcpAsset(assetId);
    }
    return null;
  }

  private async fetchMcpAsset(assetId: string): Promise<void> {
    if (__SITE__ || !this.app) return;
    try {
      const res = await this.app.callServerTool({
        name: "app_get_asset",
        arguments: { assetId },
      });
      const sc = (res as unknown as Record<string, unknown>)?.structuredContent as
        | { base64Data?: string; mimeType?: string }
        | undefined;
      if (sc?.base64Data) {
        const bytes = base64ToUint8Array(sc.base64Data);
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        const blob = new Blob([copy.buffer], { type: sc.mimeType || "application/octet-stream" });
        const blobUrl = URL.createObjectURL(blob);
        this.assetBlobCache.set(assetId, blobUrl);
        if (this.cb.onAssetResolved) {
          this.cb.onAssetResolved(assetId, blobUrl);
        }
      }
    } catch {
      // Ignore transient asset fetch errors
    } finally {
      this.assetPending.delete(assetId);
    }
  }

  /** One of the page's own scripts that is not in the page (glb.js): from the app's server, either way it is reached. */
  public async readPageScript(name: "glb.js" | "rare.js"): Promise<string> {
    if (this.mode === "mcp" && this.app) {
      const res = await this.app.callServerTool({ name: "app_get_asset", arguments: { assetId: `tinking:${name}` } });
      const b64 = (res as unknown as { structuredContent?: { base64Data?: string } })?.structuredContent?.base64Data;
      return b64 ? new TextDecoder().decode(base64ToUint8Array(b64)) : "";
    }
    const res = await fetch(`/${name}`);
    return res.ok ? res.text() : "";
  }

  public getPdfPreview(assetId: string): PdfPreviewClientData | "unavailable" | null {
    if (!assetId) return "unavailable";
    if (__SITE__ || this.mode === "browser") return "unavailable";
    const cached = this.pdfPreviewCache.get(assetId);
    if (cached) return cached;
    if (!this.pdfPreviewPending.has(assetId)) {
      this.pdfPreviewPending.add(assetId);
      void this.fetchPdfPreview(assetId);
    }
    return null;
  }

  private async fetchPdfPreview(assetId: string): Promise<void> {
    if (__SITE__) return;
    try {
      if (this.mode === "http") {
        const res = await fetch(`/api/pdf/${encodeURIComponent(assetId)}`);
        if (!res.ok) {
          this.pdfPreviewCache.set(assetId, "unavailable");
        } else {
          const data = (await res.json()) as PdfPreviewClientData;
          if (data && Array.isArray(data.pages) && data.pages.length > 0) {
            this.pdfPreviewCache.set(assetId, data);
          } else {
            this.pdfPreviewCache.set(assetId, "unavailable");
          }
        }
      } else if (this.mode === "mcp" && this.app) {
        const res = await this.app.callServerTool({
          name: "app_get_asset",
          arguments: { assetId, pdfPages: true },
        });
        const sc = (res as unknown as Record<string, unknown>)?.structuredContent as
          | {
              pdfPreview?: {
                pageCount: number;
                renderedCount: number;
                pages: Array<{ page: number; width: number; height: number; base64Png: string; text: string }>;
              } | null;
            }
          | undefined;
        if (sc?.pdfPreview && Array.isArray(sc.pdfPreview.pages) && sc.pdfPreview.pages.length > 0) {
          const pages: PdfPageClientItem[] = sc.pdfPreview.pages
            .filter((p) => Boolean(p.base64Png))
            .map((p) => {
              const bytes = base64ToUint8Array(p.base64Png);
              const copy = new Uint8Array(bytes.byteLength);
              copy.set(bytes);
              const blobUrl = URL.createObjectURL(new Blob([copy.buffer], { type: "image/png" }));
              return {
                page: p.page,
                width: p.width,
                height: p.height,
                url: blobUrl,
                text: p.text || "",
              };
            });
          this.pdfPreviewCache.set(
            assetId,
            pages.length > 0
              ? {
                  pageCount: sc.pdfPreview.pageCount,
                  renderedCount: sc.pdfPreview.renderedCount,
                  pages,
                }
              : "unavailable",
          );
        } else {
          this.pdfPreviewCache.set(assetId, "unavailable");
        }
      } else {
        this.pdfPreviewCache.set(assetId, "unavailable");
      }
      this.cb.onAssetResolved?.(assetId, "");
    } catch {
      this.pdfPreviewCache.set(assetId, "unavailable");
      this.cb.onAssetResolved?.(assetId, "");
    } finally {
      this.pdfPreviewPending.delete(assetId);
    }
  }

  public async openExternalLink(url: string): Promise<void> {
    if (!url) return;
    const isLocalPath = url.startsWith("/assets/") || url.startsWith("blob:");
    if (!isLocalPath && !/^(https?:\/\/|mailto:)/i.test(url)) return;
    if (!__SITE__ && !isLocalPath && this.mode === "mcp" && this.app && this.canOpenLinks) {
      await this.app.openLink({ url });
      return;
    }
    const resolved = url.startsWith("/") ? new URL(url, window.location.href).toString() : url;
    window.open(resolved, "_blank", "noopener,noreferrer");
  }

  public openVideoPopout(url: string): void {
    if (!/^https?:\/\//i.test(url)) return;
    if (!__SITE__ && this.mode === "mcp" && this.app && this.canOpenLinks) {
      void this.app.openLink({ url });
      return;
    }
    const w = 880;
    const h = 520;
    const left = Math.max(40, Math.round((window.screen.availWidth - w) / 2));
    const top = Math.max(40, Math.round((window.screen.availHeight - h) / 2));
    // noopener: the page opened gets no hold on this tab (the call then returns null, so nothing reads it).
    window.open(
      url,
      "tinking_video_popout",
      `popup=yes,width=${w},height=${h},left=${left},top=${top},menubar=no,toolbar=no,location=no,status=no,noopener,noreferrer`,
    );
  }

  /** One request path for both modes: an MCP tool call inside a host, or a POST to the web server. */
  private async request(tool: string, endpoint: string, payload: unknown): Promise<unknown> {
    if (__SITE__ || (this.mode === "browser" && localEngine)) {
      // A copy, as a network hop would make: the engine never shares objects with the canvas.
      return JSON.parse(JSON.stringify(await localEngine!.request(tool, JSON.parse(JSON.stringify(payload)))));
    }
    if (this.mode === "mcp" && this.app) {
      return this.app.callServerTool({ name: tool, arguments: payload as Record<string, unknown> });
    }
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(errText || `HTTP ${res.status}`);
    }
    return res.json();
  }

  /** Sends a request and hands any snapshot in the reply to onSnapshot. */
  private async requestSnapshot(tool: string, endpoint: string, payload: unknown): Promise<RunResultPayload | null> {
    const extracted = extractSnapshotAndReport(await this.request(tool, endpoint, payload));
    if (extracted) this.cb.onSnapshot(extracted.snapshot, extracted.report);
    return extracted;
  }

  public async sync(
    payload: SyncPayload,
    opts?: { silent?: boolean },
  ): Promise<EnrichedFieldSnapshot | null> {
    const raw = await this.request("app_sync", "/api/sync", payload);
    const delta = extractDelta(raw);
    if (delta) {
      if (!opts?.silent && this.cb.onDelta) this.cb.onDelta(delta);
      const c = payload.action === "put_card" && payload.card;
      const got = c && c.x !== undefined && delta.updatedCards?.find((u) => (c.id ? u.id === c.id : u.text === c.text));
      if (got && (got.x !== c.x || got.y !== c.y)) this.cb.onAside?.(got.id);
      return null;
    }
    const extracted = extractSnapshotAndReport(raw);
    if (extracted) {
      if (!opts?.silent) this.cb.onSnapshot(extracted.snapshot, extracted.report);
      return extracted.snapshot;
    }
    return null;
  }

  /** Sends a sync action and returns the raw reply (search results, new ids). Snapshots still flow to callbacks. */
  public async call(payload: SyncPayload): Promise<Record<string, unknown>> {
    const raw = await this.request("app_sync", "/api/sync", payload);
    const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const sc = (obj.structuredContent && typeof obj.structuredContent === "object" ? obj.structuredContent : obj) as Record<string, unknown>;
    const delta = extractDelta(raw);
    if (delta) this.cb.onDelta?.(delta);
    else {
      const extracted = extractSnapshotAndReport(raw);
      if (extracted) this.cb.onSnapshot(extracted.snapshot, extracted.report);
    }
    return sc;
  }

  public async adopt(payload: AdoptPayload): Promise<EnrichedFieldSnapshot | null> {
    return (await this.requestSnapshot("app_adopt_and_arm", "/api/adopt", payload))?.snapshot ?? null;
  }

  public async uploadAsset(payload: UploadAssetPayload): Promise<EnrichedFieldSnapshot | null> {
    return (await this.requestSnapshot("app_upload_asset", "/api/upload", payload))?.snapshot ?? null;
  }

  public async unfurlUrl(payload: UnfurlPayload): Promise<EnrichedFieldSnapshot | null> {
    return (await this.requestSnapshot("app_unfurl", "/api/unfurl", payload))?.snapshot ?? null;
  }

  public async run(field: string, targetId?: string): Promise<RunResultPayload | null> {
    const args: Record<string, unknown> = { field };
    if (targetId) args.targetId = targetId;
    return this.requestSnapshot("app_run_ui", "/api/run", args);
  }

  public async sendMessage(text: string): Promise<void> {
    if (__SITE__ || !this.app || !this.canMessage) return;
    await this.app.sendMessage({
      role: "user",
      content: [{ type: "text", text }],
    });
  }

  public async updateModelContext(text: string): Promise<void> {
    if (__SITE__ || !this.app || !this.canUpdateContext) return;
    await this.app.updateModelContext({
      content: text ? [{ type: "text", text }] : [],
    });
  }

  public flushSyncBeacon(payload: SyncPayload): void {
    if (__SITE__ || this.mode !== "http") return;
    try {
      const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
      if (navigator.sendBeacon) {
        navigator.sendBeacon("/api/sync", blob);
      }
    } catch {
      // Ignore beacon errors on unload
    }
  }
}
