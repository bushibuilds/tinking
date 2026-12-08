// A small in-memory stand-in for IndexedDB: just what src/engine/browser-store.ts uses
// (open, one object store, put/delete/get/getAll/getAllKeys, transactions in order, a request
// made from inside another request's callback, abort with nothing written).
// Test hooks: `failWrites` makes that many read-write transactions that write fail as a full
// disk would; `failOpen` makes indexedDB.open throw.
type Handler = ((ev?: unknown) => void) | null;

class Req<T = unknown> {
  result!: T;
  error: unknown = null;
  onsuccess: Handler = null;
  onerror: Handler = null;
  onupgradeneeded: Handler = null;
  onblocked: Handler = null;
}

export const fakeIdbControl = { failWrites: 0, failOpen: false };

class Db {
  readonly stores = new Map<string, Map<string, unknown>>();
  private chain: Promise<void> = Promise.resolve();
  objectStoreNames = { contains: (n: string) => this.stores.has(n) };
  createObjectStore(n: string) {
    this.stores.set(n, new Map());
  }
  transaction(n: string, mode: string = "readonly") {
    const data = this.stores.get(n);
    if (!data) throw new Error(`NotFoundError: ${n}`);
    const ops: Array<() => void> = [];
    // Writes are staged and applied when the transaction completes; an abort drops them.
    const staged = new Map<string, unknown>();
    const DELETED = Symbol("deleted");
    let aborted = false;
    let wrote = false;
    const read = (k: string) => {
      if (staged.has(k)) {
        const v = staged.get(k);
        return v === DELETED ? undefined : v;
      }
      return data.get(k);
    };
    const tx = {
      oncomplete: null as Handler,
      onerror: null as Handler,
      onabort: null as Handler,
      error: null as unknown,
      abort() {
        aborted = true;
      },
      objectStore: () => {
        const op = <T>(fn: () => T) => {
          const r = new Req<T>();
          ops.push(() => {
            r.result = fn();
            r.onsuccess?.();
          });
          return r;
        };
        const keys = () => [...new Set([...data.keys(), ...staged.keys()])].filter((k) => read(k) !== undefined).sort();
        return {
          put: (v: unknown, k: string) => {
            if (mode !== "readwrite") throw new Error("ReadOnlyError");
            wrote = true;
            return op(() => (staged.set(String(k), structuredClone(v)), k));
          },
          delete: (k: string) => {
            if (mode !== "readwrite") throw new Error("ReadOnlyError");
            wrote = true;
            return op(() => void staged.set(String(k), DELETED));
          },
          get: (k: string) => op(() => structuredClone(read(String(k)))),
          getAll: () => op(() => keys().map((k) => structuredClone(read(k)))),
          getAllKeys: () => op(() => keys()),
        };
      },
    };
    // Transactions run one after another, in the order they were created.
    this.chain = this.chain.then(
      () =>
        new Promise<void>((resolve) =>
          setTimeout(() => {
            // Requests made from callbacks join the same transaction.
            for (let i = 0; i < ops.length && !aborted; i++) ops[i]!();
            if (!aborted && wrote && fakeIdbControl.failWrites > 0) {
              fakeIdbControl.failWrites--;
              aborted = true;
              tx.error = Object.assign(new Error("QuotaExceededError: the disk is full"), { name: "QuotaExceededError" });
              tx.onerror?.({ preventDefault() {} });
            }
            if (aborted) {
              tx.onabort?.();
            } else {
              for (const [k, v] of staged) {
                if (v === DELETED) data.delete(k);
                else data.set(k, v);
              }
              tx.oncomplete?.();
            }
            resolve();
          }, 0),
        ),
    );
    return tx;
  }
  close() {}
}

const dbs = new Map<string, Db>();

export function installFakeIndexedDB(): Map<string, Db> {
  (globalThis as { indexedDB?: unknown }).indexedDB = {
    open(name: string, _version?: number) {
      if (fakeIdbControl.failOpen) throw Object.assign(new Error("SecurityError: storage is blocked"), { name: "SecurityError" });
      const r = new Req<Db>();
      setTimeout(() => {
        let db = dbs.get(name);
        const fresh = !db;
        if (!db) dbs.set(name, (db = new Db()));
        r.result = db;
        if (fresh) r.onupgradeneeded?.();
        r.onsuccess?.();
      }, 0);
      return r;
    },
  };
  return dbs;
}
