// Keeps the browser host's files in IndexedDB, and tells other tabs of the same browser.
// Every write is stored (batched, one transaction); scratch files (locks, temp files,
// presence, trash) never are. Another tab's write arrives as a list of paths, which are read
// back from IndexedDB, so every tab ends on what was stored last.
//
// Two tabs: each store remembers what it last saw stored for every path (`known`). A
// transaction first checks that each path it is about to write still holds that; if another
// tab wrote one meanwhile (its notice may not have arrived yet), nothing is written, this
// tab's copies of those paths are put back to what is stored, and the caller is told
// (`conflict`), so it can run its change again on top of the other tab's.
import { applyStored, setPersistHook } from "./host-browser.js";

type Data = string | Uint8Array;

export type CommitResult = "saved" | "conflict" | "failed" | "nothing";

export interface BrowserStore {
  /** Resolves when every write so far is committed (or has failed). */
  flushed(): Promise<void>;
  /** Holds writes until commit(): one action's writes go up together, or not at all. */
  hold(): void;
  /** Stores what is held (and anything a failed save left), then stops holding. */
  commit(): Promise<CommitResult>;
  /** Reads these paths from IndexedDB into this tab. */
  pull(paths: string[]): Promise<void>;
  close(): void;
}

/** IndexedDB is missing, blocked or refused: the page has to keep its files in memory. */
export class StorageUnavailable extends Error {}

const STORE = "files";

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function openDb(name: string, timeoutMs: number): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (why: unknown) => {
      if (settled) return;
      settled = true;
      reject(new StorageUnavailable(`IndexedDB is not available: ${why instanceof Error ? why.message : String(why)}`));
    };
    const timer = setTimeout(() => fail("it did not open in time"), timeoutMs);
    (timer as { unref?: () => void }).unref?.();
    try {
      if (typeof indexedDB === "undefined" || !indexedDB) return fail("no indexedDB");
      const open = indexedDB.open(name, 1);
      open.onupgradeneeded = () => {
        if (!open.result.objectStoreNames.contains(STORE)) open.result.createObjectStore(STORE);
      };
      open.onsuccess = () => {
        clearTimeout(timer);
        if (settled) {
          open.result.close();
          return;
        }
        settled = true;
        resolve(open.result);
      };
      open.onerror = () => {
        clearTimeout(timer);
        fail(open.error ?? "open failed");
      };
      (open as IDBOpenDBRequest).onblocked = () => {
        clearTimeout(timer);
        fail("blocked");
      };
    } catch (e) {
      clearTimeout(timer);
      fail(e);
    }
  });
}

/** True when two stored values are the same. Binary files (assets) are written once under their own name. */
function same(a: Data | undefined | null, b: Data | undefined | null): boolean {
  if (a === undefined || a === null) return b === undefined || b === null;
  if (b === undefined || b === null) return false;
  if (typeof a === "string" || typeof b === "string") return a === b;
  return true;
}

export async function openBrowserStore(opts: {
  name?: string;
  /** Called after another tab's writes are applied, with the paths that changed. */
  onRemote?: (paths: string[]) => void;
  /**
   * Runs another tab's change when this tab is ready for it (the engine queues it after the
   * action in progress, so a document is never swapped under an action that is waiting).
   * Without it, the change is applied as soon as it arrives.
   */
  deferRemote?: (apply: () => Promise<void>) => void;
  /** A save failed (quota, storage turned off). The writes are kept and tried again on the next change. */
  onError?: (e: unknown) => void;
  /** A save went through. */
  onSaved?: () => void;
  /** Writes that were not made because another tab wrote first (only when not holding). */
  onConflict?: (paths: string[]) => void;
  timeoutMs?: number;
}): Promise<BrowserStore> {
  const name = opts.name ?? "tinking";
  const db = await openDb(name, opts.timeoutMs ?? 5000);
  const known = new Map<string, Data>();

  try {
    const tx = db.transaction(STORE, "readonly");
    const os = tx.objectStore(STORE);
    const [keys, values] = await Promise.all([req(os.getAllKeys()), req(os.getAll())]);
    keys.forEach((k, i) => {
      const d = values[i] as Data;
      applyStored(String(k), d);
      known.set(String(k), d);
    });
  } catch (e) {
    db.close();
    throw new StorageUnavailable(`IndexedDB could not be read: ${e instanceof Error ? e.message : String(e)}`);
  }

  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(`${name}:files`) : null;
  // Node (tests) would otherwise stay alive for the channel; browsers have no unref.
  (channel as { unref?: () => void } | null)?.unref?.();
  let pending = new Map<string, Data | null>();
  let scheduled = false;
  let holding = false;
  let chain: Promise<unknown> = Promise.resolve();

  /** Reads paths from IndexedDB into this tab's files, and remembers them as seen. */
  const pull = async (paths: string[]): Promise<void> => {
    if (paths.length === 0) return;
    const tx = db.transaction(STORE, "readonly");
    const os = tx.objectStore(STORE);
    const rows = await Promise.all(paths.map((p) => req(os.get(p)).then((d) => [p, (d ?? null) as Data | null] as const)));
    for (const [p, d] of rows) {
      applyStored(p, d);
      if (d === null) known.delete(p);
      else known.set(p, d);
    }
  };

  /** One transaction: check every path still holds what this tab last saw, then write them all. */
  const write = (batch: Map<string, Data | null>): Promise<"saved" | "conflict" | "failed"> =>
    new Promise((resolve) => {
      const entries = [...batch];
      let tx: IDBTransaction;
      try {
        tx = db.transaction(STORE, "readwrite");
      } catch (e) {
        opts.onError?.(e);
        resolve("failed");
        return;
      }
      const os = tx.objectStore(STORE);
      let conflict = false;
      let left = entries.length;
      for (const [p] of entries) {
        const r = os.get(p);
        r.onsuccess = () => {
          if (!same(r.result as Data | undefined, known.get(p))) conflict = true;
          if (--left > 0) return;
          if (conflict) {
            try {
              tx.abort();
            } catch {
              // already finishing
            }
            return;
          }
          for (const [q, d] of entries) {
            if (d === null) os.delete(q);
            else os.put(d, q);
          }
        };
      }
      tx.oncomplete = () => {
        for (const [q, d] of entries) {
          if (d === null) known.delete(q);
          else known.set(q, d);
        }
        channel?.postMessage({ paths: entries.map(([q]) => q) });
        resolve("saved");
      };
      tx.onabort = () => {
        if (conflict) resolve("conflict");
        else {
          opts.onError?.(tx.error ?? new Error("The save was aborted."));
          resolve("failed");
        }
      };
      tx.onerror = (ev) => {
        // The abort event follows; keep the error from reaching the page as unhandled.
        (ev as Event | undefined)?.preventDefault?.();
      };
    });

  /** Stores everything pending. A failed batch waits for the next change; a conflict puts this tab back to what is stored. */
  const flushNow = async (): Promise<CommitResult> => {
    scheduled = false;
    const batch = pending;
    if (batch.size === 0) return "nothing";
    pending = new Map();
    const result = await write(batch);
    if (result === "saved") opts.onSaved?.();
    else if (result === "failed") {
      // Keep them (newer writes win) and try again with the next change.
      for (const [p, d] of batch) if (!pending.has(p)) pending.set(p, d);
    } else {
      await pull([...batch.keys()]);
    }
    return result;
  };

  const queueFlush = (): Promise<CommitResult> => {
    const run = chain.then(flushNow, flushNow);
    chain = run.catch(() => {});
    return run;
  };

  setPersistHook((p, d) => {
    pending.set(p, d);
    if (holding || scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      if (holding) {
        scheduled = false;
        return;
      }
      void queueFlush().then((r) => {
        if (r === "conflict") opts.onConflict?.([]);
      });
    });
  });

  if (channel) {
    channel.onmessage = (ev: MessageEvent<{ paths?: unknown }>) => {
      const paths = Array.isArray(ev.data?.paths) ? (ev.data.paths as unknown[]).map(String) : [];
      if (paths.length === 0) return;
      const apply = () =>
        pull(paths).then(
          () => opts.onRemote?.(paths),
          (e) => opts.onError?.(e),
        );
      if (opts.deferRemote) opts.deferRemote(apply);
      else void apply();
    };
  }

  return {
    flushed: () => {
      if (pending.size > 0 && !holding) return queueFlush().then(() => {});
      return chain.then(() => {});
    },
    hold: () => {
      holding = true;
    },
    commit: () => {
      holding = false;
      return queueFlush();
    },
    pull,
    close: () => {
      setPersistHook(null);
      channel?.close();
      db.close();
    },
  };
}
