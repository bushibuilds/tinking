// The engine inside the page (site build only). It answers the same requests the local web
// server answers, from the same engine code, with Fields kept in this browser.
//
// One request runs at a time. A request that changes anything holds its writes and stores
// them at the end in one transaction; if another tab stored one of those files meanwhile, the
// request is run again on top of what that tab stored (the engine's actions are per card, so
// running one again applies the same change to the newer document). Another tab's change is
// applied between requests, never while one is waiting.
import { openBrowserStore, type BrowserStore } from "../engine/browser-store.js";
import { handlePageRequest } from "../engine/page-requests.js";
import { FieldStore } from "../engine/runtime.js";
import type { LocalEngine, StorageStatus } from "./transport.js";

const PASSIVE = new Set(["get", "report_heights", "search", "peek_field", "field_faces", "wall", "list_apple_notes", "get_apple_note"]);
/** app_sync actions that only read. */
const READ_ONLY = new Set(["get", "search", "peek_field", "field_faces", "wall", "list_apple_notes", "get_apple_note"]);
/** How many times a request is run again after another tab wrote first. */
const MAX_RETRIES = 4;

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

export interface BrowserEngineOptions {
  /** The bundled hello Field (the project's own file: its cards keep their authors and run). */
  hello?: string;
  dataDir?: string;
  /** IndexedDB database name. */
  storeName?: string;
  /** How long IndexedDB may take to open before the page keeps Fields in memory instead. */
  openTimeoutMs?: number;
  /**
   * Asked once the store is open, before anything is made, with the thoughts it holds: true when the page is
   * leaving (the bare /app/ of a browser that keeps no thought of its own), so nothing is seeded or answered.
   */
  leave?: (docs: Array<{ id: string; doc: ReturnType<FieldStore["loadReadOnly"]> | null }>) => boolean;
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
    if (!opts.hello) throw new Error("No hello thought in this build.");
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
    if (opts.leave) {
      const docs = store.listFields().map((id) => {
        try {
          return { id, doc: store.loadReadOnly(id) };
        } catch {
          return { id, doc: null };
        }
      });
      if (opts.leave(docs)) return new Promise<void>(() => {});
    }
    await enqueue(async () => {
      if (store.listFields().length === 0 && opts.hello) await guarded(seedHello);
    });
  })();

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
    if (tool === "app_sync" && !askedPersist && !PASSIVE.has(String(body.action))) {
      // Ask once, after the first edit, that the browser keep this site's data.
      askedPersist = true;
      void (globalThis as { navigator?: Navigator }).navigator?.storage?.persist?.().catch(() => {});
    }
    return handlePageRequest(store, tool, body, { dataDir, seedHello });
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
    fields: () => store.listFields(),
    docOf: (field) => (store.listFields().includes(field) ? store.loadReadOnly(field) : null),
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
