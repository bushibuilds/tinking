import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
import type {
  EnrichedFieldSnapshot,
  PutBoxInput,
  PutCardInput,
  PutWireInput,
  RunReport,
} from "../types.js";
import type { FieldSyncDelta } from "./spatial-index.js";

export type TransportMode = "mcp" | "http";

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
    | "seed_demo"
    | "tidy"
    | "report_heights"
    | "follow_up"
    | "run_card"
    | "cancel_card"
    | "reset_session"
    | "set_auto_pause"
    | "set_field_defaults"
    | "chat_send"
    | "chat_drop_card"
    | "chat_clear";
  field: string;
  card?: PutCardInput;
  cardId?: string;
  box?: PutBoxInput;
  boxId?: string;
  wire?: PutWireInput;
  wireId?: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  lineIndex?: number;
  mode?: "deoverlap" | "relayout";
  heights?: Record<string, number>;
  followUp?: string;
  paused?: boolean;
  cancelActive?: boolean;
  defaults?: Record<string, { model?: string; effort?: string }>;
  message?: string;
  messageId?: string;
  text?: string;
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
}

export interface UploadAssetPayload {
  field: string;
  filename: string;
  mimeType: string;
  base64Data: string;
  cardId?: string;
  text?: string;
  x?: number;
  y?: number;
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
  onModeChange: (
    mode: TransportMode,
    caps: { canMessage: boolean; canUpdateContext: boolean; canOpenLinks: boolean },
  ) => void;
  onAssetResolved?: (assetId: string, url: string) => void;
  onToolInput?: (args: Record<string, unknown>) => void;
  onThemeChange?: () => void;
  onError?: (msg: string) => void;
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

  constructor(
    cb: TransportCallbacks,
    currentFieldGetter: () => string,
    currentStateGetter?: () => { revision?: number; activeCount: number },
  ) {
    this.cb = cb;
    this.currentFieldGetter = currentFieldGetter;
    this.currentStateGetter = currentStateGetter;
  }

  public async init(): Promise<void> {
    const inIframe = window.parent !== window;
    if (inIframe) {
      const connected = await this.tryConnectMcp();
      if (connected) return;
    }
    this.startHttpMode();
  }

  private async tryConnectMcp(): Promise<boolean> {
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

  private startHttpMode(): void {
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
      es.onmessage = (ev) => scheduleRefresh(ev);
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
    if (!this.app) return;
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

  public async openExternalLink(url: string): Promise<void> {
    if (!/^https?:\/\//i.test(url)) return;
    if (this.mode === "mcp" && this.app && this.canOpenLinks) {
      await this.app.openLink({ url });
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }

  public async sync(
    payload: SyncPayload,
    opts?: { silent?: boolean },
  ): Promise<EnrichedFieldSnapshot | null> {
    if (this.mode === "mcp" && this.app) {
      const res = await this.app.callServerTool({
        name: "app_sync",
        arguments: payload as unknown as Record<string, unknown>,
      });
      const delta = extractDelta(res);
      if (delta) {
        if (!opts?.silent && this.cb.onDelta) this.cb.onDelta(delta);
        return null;
      }
      const extracted = extractSnapshotAndReport(res);
      if (extracted) {
        if (!opts?.silent) this.cb.onSnapshot(extracted.snapshot, extracted.report);
        return extracted.snapshot;
      }
      return null;
    }

    const res = await fetch("/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(errText || `HTTP ${res.status}`);
    }
    const json = await res.json();
    const delta = extractDelta(json);
    if (delta) {
      if (!opts?.silent && this.cb.onDelta) this.cb.onDelta(delta);
      return null;
    }
    const extracted = extractSnapshotAndReport(json);
    if (extracted) {
      if (!opts?.silent) this.cb.onSnapshot(extracted.snapshot, extracted.report);
      return extracted.snapshot;
    }
    return null;
  }

  public async adopt(payload: AdoptPayload): Promise<EnrichedFieldSnapshot | null> {
    if (this.mode === "mcp" && this.app) {
      const res = await this.app.callServerTool({
        name: "app_adopt_and_arm",
        arguments: payload as unknown as Record<string, unknown>,
      });
      const extracted = extractSnapshotAndReport(res);
      if (extracted) {
        this.cb.onSnapshot(extracted.snapshot, extracted.report);
        return extracted.snapshot;
      }
      return null;
    }

    const res = await fetch("/api/adopt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(errText || `HTTP ${res.status}`);
    }
    const json = await res.json();
    const extracted = extractSnapshotAndReport(json);
    if (extracted) {
      this.cb.onSnapshot(extracted.snapshot, extracted.report);
      return extracted.snapshot;
    }
    return null;
  }

  public async uploadAsset(payload: UploadAssetPayload): Promise<EnrichedFieldSnapshot | null> {
    if (this.mode === "mcp" && this.app) {
      const res = await this.app.callServerTool({
        name: "app_upload_asset",
        arguments: payload as unknown as Record<string, unknown>,
      });
      const extracted = extractSnapshotAndReport(res);
      if (extracted) {
        this.cb.onSnapshot(extracted.snapshot, extracted.report);
        return extracted.snapshot;
      }
      return null;
    }

    const res = await fetch("/api/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(errText || `HTTP ${res.status}`);
    }
    const json = await res.json();
    const extracted = extractSnapshotAndReport(json);
    if (extracted) {
      this.cb.onSnapshot(extracted.snapshot, extracted.report);
      return extracted.snapshot;
    }
    return null;
  }

  public async unfurlUrl(payload: UnfurlPayload): Promise<EnrichedFieldSnapshot | null> {
    if (this.mode === "mcp" && this.app) {
      const res = await this.app.callServerTool({
        name: "app_unfurl",
        arguments: payload as unknown as Record<string, unknown>,
      });
      const extracted = extractSnapshotAndReport(res);
      if (extracted) {
        this.cb.onSnapshot(extracted.snapshot, extracted.report);
        return extracted.snapshot;
      }
      return null;
    }

    const res = await fetch("/api/unfurl", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(errText || `HTTP ${res.status}`);
    }
    const json = await res.json();
    const extracted = extractSnapshotAndReport(json);
    if (extracted) {
      this.cb.onSnapshot(extracted.snapshot, extracted.report);
      return extracted.snapshot;
    }
    return null;
  }

  public async run(field: string, targetId?: string): Promise<RunResultPayload | null> {
    const args: Record<string, unknown> = { field };
    if (targetId) args.targetId = targetId;

    if (this.mode === "mcp" && this.app) {
      const res = await this.app.callServerTool({
        name: "app_run_ui",
        arguments: args,
      });
      const extracted = extractSnapshotAndReport(res);
      if (extracted) {
        this.cb.onSnapshot(extracted.snapshot, extracted.report);
        return extracted;
      }
      return null;
    }

    const res = await fetch("/api/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(args),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(errText || `HTTP ${res.status}`);
    }
    const json = await res.json();
    const extracted = extractSnapshotAndReport(json);
    if (extracted) {
      this.cb.onSnapshot(extracted.snapshot, extracted.report);
      return extracted;
    }
    return null;
  }

  public async sendMessage(text: string): Promise<void> {
    if (!this.app || !this.canMessage) return;
    await this.app.sendMessage({
      role: "user",
      content: [{ type: "text", text }],
    });
  }

  public async updateModelContext(text: string): Promise<void> {
    if (!this.app || !this.canUpdateContext) return;
    await this.app.updateModelContext({
      content: text ? [{ type: "text", text }] : [],
    });
  }

  public flushSyncBeacon(payload: SyncPayload): void {
    if (this.mode !== "http") return;
    try {
      const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
      if (navigator.sendBeacon) {
        navigator.sendBeacon("/api/sync", blob);
      }
    } catch {
      // Ignore beacon errors on unload
    }
  }

  public dispose(): void {
    if (this.sse) {
      this.sse.close();
      this.sse = null;
    }
    for (const url of this.assetBlobCache.values()) {
      URL.revokeObjectURL(url);
    }
    this.assetBlobCache.clear();
  }
}
