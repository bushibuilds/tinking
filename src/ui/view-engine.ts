// The engine side of a shared Field (site build only). View mode: the Field lives in memory,
// read from `/api/f/h/s`, and the engine answers reads only. Make it yours: the Field and its
// files are fetched for the browser engine to keep.
import { readingOrder } from "../engine/order.js";
import { PUBLISH_LIMITS, idOfBytes, parsePublished, publishedFiles, publishedToDocument, renameFiles, type PublishedField } from "../engine/published.js";
import { createHash } from "../engine/host-browser.js";
import { FieldStore } from "../engine/runtime.js";
import { handleAppSync, type AppSyncRequest } from "../mcp/sync.js";
import type { LocalEngine } from "./transport.js";
import type { BackdropFit } from "../types.js";
import { SLUG, viewInfo, viewKey, viewSay, type ViewTarget } from "./view.js";

const REFUSED = "This is a shared thought: nothing in it can change. Copy it to change it.";
/** app_sync actions the view answers, in memory. */
const READS = new Set(["get", "search", "report_heights"]);

const enc = encodeURIComponent;

async function readCapped(res: Response, cap: number): Promise<Uint8Array> {
  const declared = Number(res.headers.get("content-length") || 0);
  if (declared > cap) throw new Error("too big");
  const reader = res.body?.getReader();
  if (!reader) {
    const b = new Uint8Array(await res.arrayBuffer());
    if (b.byteLength > cap) throw new Error("too big");
    return b;
  }
  const parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > cap) {
      void reader.cancel();
      throw new Error("too big");
    }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.byteLength;
  }
  return out;
}

/** The published Field at `/api/f/h/s`, read with the kernel. Throws on anything else. */
async function fetchPublished(h: string, s: string): Promise<{ field: PublishedField; by: string; live?: number }> {
  const at = `/api/f/${enc(h)}/${enc(s)}`;
  // The page's first lines already asked for the Field it opens on (template.html), while the rest of the page was still arriving.
  const w = window as { __early?: { at: string; res: Promise<Response> } };
  const early = w.__early && w.__early.at === at ? w.__early.res : null;
  w.__early = undefined;
  // A view link's secret goes with the reads of its own Field only (a header: never in an address).
  const k = s === VIEWED.s && h === VIEWED.h ? viewKey() : "";
  const ask = () => fetch(at, { credentials: "omit", ...(k ? { headers: { "x-tinking-key": k }, cache: "no-store" as RequestCache } : {}) });
  const res = await (early ? early.catch(ask) : ask());
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  // The reply wraps the Field with a few short keys.
  const text = new TextDecoder().decode(await readCapped(res, PUBLISH_LIMITS.docBytes + 4096));
  const body = JSON.parse(text) as { field?: unknown; by?: unknown; live?: unknown; revision?: unknown };
  if (!body || typeof body !== "object") throw new Error("not a shared Field");
  return {
    field: parsePublished(body.field),
    by: typeof body.by === "string" && /^[a-z0-9][a-z0-9-]{1,30}$/.test(body.by) ? body.by : h,
    // A Field that lives in the cloud: its changes arrive as they are made (watchLive).
    ...(body.live === true && typeof body.revision === "number" ? { live: body.revision } : {}),
  };
}

const notShared = (to: string) => ({
  exists: false,
  notShared: true,
  field: to,
  title: to,
  cardCount: 0,
  boxCount: 0,
  wireCount: 0,
  miniNodes: [],
  miniWires: [],
});

type Patch = Partial<Record<"cards" | "boxes" | "wires" | "strokes", Array<{ id: string }>>> &
  Partial<Record<"deletedCardIds" | "deletedBoxIds" | "deletedWireIds" | "deletedStrokeIds", string[]>> & { title?: string; backdrop?: { color: string; assetId?: string; fit?: BackdropFit } | null };

/** A public live Field, read only: one socket, each change applied to the published form held here. */
function watchLive(t: ViewTarget, rev: number, start: PublishedField, show: (f: PublishedField) => void): void {
  let field = start;
  let wait = 500;
  const connect = () => {
    const url = new URL(`/api/live/${enc(t.h)}/${enc(t.s)}/socket`, location.href);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    if (viewKey()) url.searchParams.set("k", viewKey());
    const ws = new WebSocket(url.toString());
    let over = false;
    ws.onopen = () => {
      wait = 500;
      ws.send(JSON.stringify({ t: "hi", rev }));
    };
    ws.onmessage = (ev) => {
      let m: { t?: string; rev?: number; field?: unknown; delta?: Patch };
      try {
        m = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      try {
        if (m.t === "field") field = parsePublished(m.field);
        else if (m.t === "change" && m.delta) {
          const d = m.delta;
          const next = { ...field } as unknown as Record<string, Array<{ id: string }>>;
          for (const [key, gone] of [["cards", "deletedCardIds"], ["boxes", "deletedBoxIds"], ["wires", "deletedWireIds"], ["strokes", "deletedStrokeIds"]] as const) {
            const drop = new Set(d[gone] ?? []);
            const put = new Map((d[key] ?? []).map((x) => [x.id, x]));
            const list = (next[key] ?? []).filter((x) => !drop.has(x.id)).map((x) => {
              const n = put.get(x.id);
              put.delete(x.id);
              return n ?? x;
            });
            next[key] = [...list, ...put.values()];
          }
          if (d.title !== undefined) (next as unknown as PublishedField).title = d.title;
          if (d.backdrop !== undefined) (next as unknown as { backdrop?: unknown }).backdrop = d.backdrop ?? undefined;
          field = parsePublished(next);
        } else if (m.t === "bye") {
          // Sent away (made private, deleted, or too many readers just now): it stays as it is, and says why.
          over = true;
          if (typeof (m as { why?: unknown }).why === "string") viewSay((m as { why: string }).why);
          ws.close();
        }
        else return;
      } catch {
        return;
      }
      if (typeof m.rev === "number") rev = m.rev;
      if (m.t !== "bye") show(field);
    };
    ws.onclose = () => {
      if (over) return;
      wait = Math.min(wait * 2, 5000);
      window.setTimeout(connect, wait);
    };
  };
  connect();
}

/** The Field this view shows (its view link's secret is for it alone). */
let VIEWED: ViewTarget = { h: "", s: "" };

/** The engine of view mode: an in-memory store holding the shared Field; reads only. */
export function createViewEngine(t: ViewTarget): LocalEngine {
  VIEWED = t;
  const store = new FieldStore("/view");
  let files = new Set<string>();
  const peeks = new Map<string, Promise<unknown>>();
  let remote: ((paths: string[]) => void) | null = null;

  const show = (field: PublishedField) => {
    const doc = publishedToDocument(field);
    doc.name = t.s;
    store.save(doc, false);
    files = new Set(publishedFiles(field));
    viewInfo.title = field.title || t.s;
    // The walk starts at the anchor (the Tink that sets the thought's stage), then goes on in reading order.
    const order = readingOrder(field);
    const anchor = field.anchorTinkId && order.includes(field.anchorTinkId) ? field.anchorTinkId : "";
    viewInfo.order = anchor ? [anchor, ...order.filter((id) => id !== anchor)] : order;
  };
  const ready = fetchPublished(t.h, t.s).then(
    ({ field, by, live }) => {
      show(field);
      viewInfo.by = by;
      if (live !== undefined) {
        watchLive(t, live, field, (f) => {
          show(f);
          remote?.([]);
        });
      }
    },
    (e) => {
      console.warn("Tinking could not read this shared Field:", e);
      viewInfo.failed = true;
    },
  );

  /** A portal's target: another shared Field of the same person or `@handle/slug`, or "not shared". */
  const peek = (to: string): Promise<unknown> => {
    let hit = peeks.get(to);
    if (hit) return hit;
    hit = (async () => {
      const xm = /^@([a-z0-9][a-z0-9-]{1,30})\/([a-z0-9][a-z0-9-]{0,79})$/.exec(to);
      if (xm) {
        try {
          const [, xh, xs] = xm;
          const { field } = await fetchPublished(xh!, xs!);
          const key = `x-${xh}-${xs}`.slice(0, 79);
          const doc = publishedToDocument(field);
          doc.name = key;
          doc.title = `@${xh}/${field.title || xs}`;
          store.save(doc, false);
          viewInfo.shared.add(to);
          const res = await handleAppSync(store, { action: "peek_field", field: t.s, to: key } as AppSyncRequest, { cwd: "/" });
          return { ...(res as unknown as Record<string, unknown>), field: to };
        } catch {
          return notShared(to);
        }
      }
      if (!SLUG.test(to)) return notShared(to);
      try {
        if (to !== t.s) {
          const { field } = await fetchPublished(t.h, to);
          const doc = publishedToDocument(field);
          doc.name = to;
          store.save(doc, false);
        }
        viewInfo.shared.add(to);
        return await handleAppSync(store, { action: "peek_field", field: t.s, to } as AppSyncRequest, { cwd: "/" });
      } catch {
        return notShared(to);
      }
    })();
    peeks.set(to, hit);
    return hit;
  };

  return {
    ready,
    async request(tool, body) {
      await ready;
      if (viewInfo.failed || tool !== "app_sync") throw new Error(REFUSED);
      const action = String(body.action);
      if (action === "peek_field") return { structuredContent: await peek(String(body.to ?? "")) };
      if (!READS.has(action)) throw new Error(REFUSED);
      const result = (await handleAppSync(store, { ...body, field: t.s } as unknown as AppSyncRequest, { cwd: "/" })) as unknown as Record<string, unknown>;
      // Nothing here waits to be adopted: the Tinks look as they did for their owner.
      for (const k of ["cardTrust", "wireTrust", "cardTrustDelta", "wireTrustDelta"]) {
        const m = result[k] as Record<string, string> | undefined;
        if (m) for (const id of Object.keys(m)) m[id] = "owner";
      }
      return { structuredContent: result };
    },
    defaultField: () => t.s,
    // A picture's address carries the view link's secret (an <img> sends no header): this Field's own file door only.
    assetUrl: (id) => (files.has(id) ? `/api/f/${enc(t.h)}/${enc(t.s)}/files/${enc(id)}${viewKey() ? `?k=${viewKey()}` : ""}` : null),
    onRemoteChange(cb) {
      remote = cb;
    },
  };
}

/**
 * Make it yours: the shared Field and its files. Each file goes into the browser engine's store
 * under the id its bytes give (the engine checks that), and the Field names it so; one that cannot
 * be fetched or is too big is left out, and the Tink shows it missing.
 */
export async function fetchForImport(engine: LocalEngine, t: ViewTarget): Promise<{ text: string; title: string }> {
  const { field } = await fetchPublished(t.h, t.s);
  let total = 0;
  const renamed = new Map<string, string>();
  for (const id of publishedFiles(field).slice(0, PUBLISH_LIMITS.files)) {
    try {
      const res = await fetch(`/api/f/${enc(t.h)}/${enc(t.s)}/files/${enc(id)}`, { credentials: "omit" });
      if (!res.ok) continue;
      const bytes = await readCapped(res, Math.min(PUBLISH_LIMITS.fileBytes, PUBLISH_LIMITS.totalBytes - total));
      const own = idOfBytes(id, createHash("sha256").update(bytes).digest("hex"));
      await engine.request("app_put_asset", { assetId: own, bytes });
      if (own !== id) renamed.set(id, own);
      total += bytes.byteLength;
    } catch {
      // left missing
    }
  }
  return { text: JSON.stringify(renameFiles(field, renamed)), title: field.title || t.s };
}
