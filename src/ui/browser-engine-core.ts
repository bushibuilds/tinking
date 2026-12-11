// The engine inside the page (site build only). It answers the same requests the local web
// server answers, from the same engine code, with Fields kept in this browser.
//
// One request runs at a time. A request that changes anything holds its writes and stores
// them at the end in one transaction; if another tab stored one of those files meanwhile, the
// request is run again on top of what that tab stored (the engine's actions are per card, so
// running one again applies the same change to the newer document). Another tab's change is
// applied between requests, never while one is waiting.
import { openBrowserStore, type BrowserStore } from "../engine/browser-store.js";
import { Bytes, createHash } from "../engine/host-browser.js";
import { sanitizeFilename, storeAssetBuffer } from "../engine/media.js";
import { FieldStore } from "../engine/runtime.js";
import {
  enrichWithRuntime,
  handleAppAdopt,
  handleAppSync,
  type AppAdoptRequest,
  type AppSyncRequest,
} from "../mcp/sync.js";
import type { LocalEngine, StorageStatus } from "./transport.js";

const PASSIVE = new Set(["get", "report_heights", "search", "peek_field", "list_apple_notes", "get_apple_note"]);
/** app_sync actions that only read. */
const READ_ONLY = new Set(["get", "search", "peek_field", "list_apple_notes", "get_apple_note"]);
/** How many times a request is run again after another tab wrote first. */
const MAX_RETRIES = 4;

function b64(s: string): Bytes {
  const bin = atob(s);
  const out = new Bytes(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * The only types a stored file's address is made with. A file's type comes from its name, and the
 * page opens a stored PDF or document in a new tab (transport.openExternalLink), so anything that
 * could run as a page there (HTML, SVG, XML, scripts) is handed out as plain bytes.
 */
const SAFE_TYPES = new Set([
  "image/png", "image/jpeg", "image/webp", "image/gif", "image/avif", "video/mp4", "video/webm",
  "audio/mpeg", "audio/wav", "audio/ogg", "audio/mp4", "application/pdf", "model/gltf-binary",
  "text/csv", "text/plain", "text/markdown", "application/json",
]);

const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === "number" ? v : undefined);

export interface BrowserEngineOptions {
  /** The bundled hello Field (the project's own file: its cards keep their authors and run). */
  hello?: string;
  dataDir?: string;
  /** IndexedDB database name. */
  storeName?: string;
  /** How long IndexedDB may take to open before the page keeps Fields in memory instead. */
  openTimeoutMs?: number;
}

export interface BrowserEngine extends LocalEngine {
  /** The IndexedDB store, or null when this page keeps Fields in memory only. */
  readonly persistence: () => BrowserStore | null;
}

export function createBrowserEngine(opts: BrowserEngineOptions = {}): BrowserEngine {
  const dataDir = opts.dataDir ?? "/tinking";
  let store!: FieldStore;
  let bstore: BrowserStore | null = null;
  let remote: ((paths: string[]) => void) | null = null;
  let askedPersist = false;
  const assetUrls = new Map<string, string>();

  let status: StorageStatus = "ok";
  const statusListeners = new Set<(s: StorageStatus) => void>();
  const setStatus = (s: StorageStatus) => {
    if (status === "memory-only") return;
    if (s === status) return;
    status = s;
    for (const cb of statusListeners) cb(s);
  };

  // One request (or another tab's change) at a time, in order.
  let queue: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.then(fn, fn);
    queue = run.catch(() => {});
    return run;
  };

  /** A fresh hello Field (`hello`, `hello-2`, ...) with its data, compute and conditions run. */
  const seedHello = async (): Promise<string> => {
    if (!opts.hello) throw new Error("No hello Field in this build.");
    const { id, doc } = store.seedTrustedField(opts.hello, "hello");
    await store.reactToChange(id, { changedCardIds: doc.cards.map((c) => c.id), origin: "edit", cwd: "/" });
    return id;
  };

  const ready = (async () => {
    try {
      bstore = await openBrowserStore({
        name: opts.storeName,
        timeoutMs: opts.openTimeoutMs,
        onRemote: (paths) => remote?.(paths),
        deferRemote: (apply) => void enqueue(apply),
        onError: (e) => {
          console.warn("Tinking could not save to this browser:", e);
          setStatus("save-failed");
        },
        onSaved: () => setStatus("ok"),
      });
    } catch (e) {
      // Blocked storage (some private modes): the app still opens, Fields live in this tab.
      console.warn("Tinking is keeping this Field in memory only:", e);
      bstore = null;
      status = "memory-only";
      for (const cb of statusListeners) cb(status);
    }
    store = new FieldStore(dataDir);
    await enqueue(async () => {
      if (store.listFields().length === 0 && opts.hello) await guarded(seedHello);
    });
  })();

  const snap = (field: string) => enrichWithRuntime(store, field);

  /**
   * Runs a change and stores its writes together. If another tab stored one of those files
   * first, this tab is put back to what is stored and the change runs again on top of it.
   */
  async function guarded<T>(fn: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      bstore?.hold();
      let result: T | undefined;
      let error: unknown = null;
      try {
        result = await fn();
      } catch (e) {
        error = e;
      }
      const stored = bstore ? await bstore.commit() : "nothing";
      if (stored === "conflict" && attempt < MAX_RETRIES) continue;
      if (error) throw error;
      return result as T;
    }
  }

  async function handle(tool: string, body: Record<string, unknown>): Promise<unknown> {
    const field = str(body.field) || "main";
    switch (tool) {
      case "app_sync": {
        if (!askedPersist && !PASSIVE.has(String(body.action))) {
          // Ask once, after the first edit, that the browser keep this site's data.
          askedPersist = true;
          void (globalThis as { navigator?: Navigator }).navigator?.storage?.persist?.().catch(() => {});
        }
        if (body.action === "restore_hello") {
          const id = await seedHello();
          return { structuredContent: { ...snap(id), field: id } };
        }
        const result = await handleAppSync(store, body as unknown as AppSyncRequest, { cwd: "/" });
        return { structuredContent: result };
      }
      case "app_adopt_and_arm": {
        const { snapshot, report } = await handleAppAdopt(store, body as unknown as AppAdoptRequest, "/");
        return { structuredContent: report ? { ...snapshot, snapshot, report } : snapshot };
      }
      case "app_run_ui": {
        const report = await store.run(field, { targetId: str(body.targetId), cwd: "/" });
        const snapshot = snap(field);
        return { structuredContent: { ...snapshot, snapshot, report } };
      }
      case "app_upload_asset": {
        const { card, asset } = store.uploadAsset(field, {
          filename: str(body.filename) || "file",
          mimeType: str(body.mimeType) || "application/octet-stream",
          buffer: b64(str(body.base64Data) || "") as unknown as Buffer,
          cardId: str(body.cardId),
          text: str(body.text),
          transcript: str(body.transcript),
          waveform: Array.isArray(body.waveform)
            ? body.waveform.filter((n): n is number => typeof n === "number")
            : undefined,
          durationSec: num(body.durationSec),
          x: num(body.x),
          y: num(body.y),
          author: "user",
        });
        return { structuredContent: { ...snap(field), card, asset } };
      }
      case "app_put_asset": {
        // A file of a shared Field being made yours: kept only under the id its bytes give.
        const id = str(body.assetId) || "";
        const bytes = body.bytes;
        const m = /^([0-9a-f]{10})-([A-Za-z0-9_-][A-Za-z0-9._-]{0,99})$/.exec(id);
        if (!m || !(bytes instanceof Uint8Array) || sanitizeFilename(m[2]!) !== m[2]) throw new Error("app_put_asset needs an asset id and its bytes");
        if (createHash("sha256").update(bytes).digest("hex").slice(0, 10) !== m[1]) {
          throw new Error(`The file is not the one its id names (${id}).`);
        }
        storeAssetBuffer(dataDir, m[2]!, "application/octet-stream", new Bytes(bytes) as unknown as Buffer);
        return { structuredContent: { assetId: id } };
      }
      case "app_unfurl": {
        // No request leaves this page: a link stays a link in the card's text.
        const url = str(body.url) || "";
        if (!str(body.cardId) && url) {
          const note = str(body.note);
          store.putCard(field, { text: note ? `${note}\n${url}` : url, x: num(body.x), y: num(body.y), author: "user" });
        }
        return { structuredContent: snap(field) };
      }
      default:
        throw new Error(`Not available in the browser: ${tool}`);
    }
  }

  return {
    ready,
    persistence: () => bstore,
    request(tool, body) {
      const readOnly = tool === "app_sync" && READ_ONLY.has(String(body.action));
      return enqueue(() => (readOnly ? handle(tool, body) : guarded(() => handle(tool, body))));
    },
    defaultField(preferred) {
      const fields = store.listFields();
      if (preferred && fields.includes(preferred)) return preferred;
      return fields.includes("hello") ? "hello" : (fields[0] ?? "main");
    },
    assetUrl(assetId) {
      const hit = assetUrls.get(assetId);
      if (hit) return hit;
      try {
        const a = store.getAsset(assetId);
        const url = URL.createObjectURL(new Blob([a.buffer as unknown as BlobPart], { type: SAFE_TYPES.has(a.mimeType) ? a.mimeType : "application/octet-stream" }));
        assetUrls.set(assetId, url);
        return url;
      } catch {
        return null;
      }
    },
    onRemoteChange(cb) {
      remote = cb;
    },
    onStorageStatus(cb) {
      statusListeners.add(cb);
      cb(status);
      return () => statusListeners.delete(cb);
    },
  };
}
