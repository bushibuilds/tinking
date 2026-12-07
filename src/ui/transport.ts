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
    | "seed_demo";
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
}

export interface AdoptPayload {
  action: "adopt_card" | "arm_wire" | "answer_ask" | "adopt_all";
  field: string;
  cardId?: string;
  expectedText?: string;
  wireId?: string;
  answer?: string;
}

export interface RunResultPayload {
  snapshot: EnrichedFieldSnapshot;
  report?: RunReport;
}

export interface TransportCallbacks {
  onSnapshot: (snapshot: EnrichedFieldSnapshot, report?: RunReport) => void;
  onModeChange: (mode: TransportMode, caps: { canMessage: boolean; canUpdateContext: boolean }) => void;
  onToolInput?: (args: Record<string, unknown>) => void;
  onError?: (msg: string) => void;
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
    return {
      snapshot: sc.snapshot,
      report: sc.report as RunReport | undefined,
    };
  }
  if (isEnrichedSnapshot(sc)) {
    return {
      snapshot: sc,
      report: (sc as unknown as Record<string, unknown>).report as RunReport | undefined,
    };
  }
  return null;
}

export class FieldTransport {
  public mode: TransportMode = "http";
  public canMessage = false;
  public canUpdateContext = false;

  private app: App | null = null;
  private sse: EventSource | null = null;
  private cb: TransportCallbacks;
  private currentFieldGetter: () => string;

  constructor(cb: TransportCallbacks, currentFieldGetter: () => string) {
    this.cb = cb;
    this.currentFieldGetter = currentFieldGetter;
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
      const app = new App({ name: "Fieldwork", version: "0.1.0" }, {});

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

      this.cb.onModeChange("mcp", {
        canMessage: this.canMessage,
        canUpdateContext: this.canUpdateContext,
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
    this.cb.onModeChange("http", { canMessage: false, canUpdateContext: false });

    try {
      const es = new EventSource("/api/events");
      es.addEventListener("update", () => {
        void this.sync({ action: "get", field: this.currentFieldGetter() }).catch(() => {});
      });
      es.onmessage = () => {
        void this.sync({ action: "get", field: this.currentFieldGetter() }).catch(() => {});
      };
      this.sse = es;
    } catch {
      // Ignore SSE errors when opened directly from filesystem
    }
  }

  public async sync(payload: SyncPayload): Promise<EnrichedFieldSnapshot | null> {
    if (this.mode === "mcp" && this.app) {
      const res = await this.app.callServerTool({
        name: "app_sync",
        arguments: payload as unknown as Record<string, unknown>,
      });
      const extracted = extractSnapshotAndReport(res);
      if (extracted) {
        this.cb.onSnapshot(extracted.snapshot, extracted.report);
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
    const extracted = extractSnapshotAndReport(json);
    if (extracted) {
      this.cb.onSnapshot(extracted.snapshot, extracted.report);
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

  public dispose(): void {
    if (this.sse) {
      this.sse.close();
      this.sse = null;
    }
  }
}
