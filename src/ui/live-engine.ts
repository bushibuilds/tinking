// The engine of a Field that lives in the cloud (site build only): the page at `/@h/field` talks to
// the Field's object over one WebSocket. Same requests and replies as the other engines; another
// page's change arrives as the change itself (a delta), in order. Nothing is kept in this browser.
//
// Requests go up in order, one at a time: the next only after the one before is answered, and at
// most 50 changes a second, so the object's own limit (60) is never why a change is refused. One it
// asks to have again later (`retry`) goes again, first. Any other refusal is never swallowed: the
// person is told in one plain line, and the page takes the Field again from the object, so what it
// shows is what is stored.
//
// Cut off: the page says so and keeps what it shows. A change made meanwhile is made at once on a
// copy of the Field in this page, with the same engine (so it shows like any other), and held; the
// new Tink's id is fixed then, so the object makes the same Tink. When the connection is back the
// page first catches up (the object replays what it missed, or sends the whole Field), then sends
// what it held, in order; the object's answers replace the page's own, and once all have landed the
// page takes the whole Field again. A request sent but not answered goes again with the same id:
// the object never applies one twice.
import { createHash } from "../engine/host-browser.js";
// The engine's own host (the browser one in the site build): the copy made while cut off lives there.
import { fs } from "../engine/host.js";
import { deriveAssetId } from "../engine/media.js";
import { handlePageRequest } from "../engine/page-requests.js";
import { toggleTodoInText } from "../engine/parser.js";
import { FieldStore } from "../engine/runtime.js";
import type { LocalEngine } from "./transport.js";
import { isMember, liveInfo, type Hands, type LiveTarget, type Visibility } from "./live.js";

/** An error whose text is the plain line itself (a page shows `String(e)`). */
const plain = (m: string) => Object.assign(new Error(m), { toString: () => m });

interface Pending {
  id: string;
  tool: string;
  body: Record<string, unknown>;
  change: boolean;
  /** Answered already from this page's own copy (made while cut off): the object's answer is applied when it comes. */
  local: boolean;
  /** Not to be sent before this time (the object asked to have it again later). */
  after: number;
  sent: boolean;
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
}

const MAX_HELD = 500;
/** A request this long with no answer: the connection is taken as cut (connected, but the Field does not answer). */
const STALL_MS = 10_000;
const READS = new Set(["get", "search", "peek_field", "field_faces", "report_heights"]);
/** What only a computer runs: refused here, as the object refuses it, so nothing says it ran and nothing moves. */
const RUNS = /^(run_card|cancel_card|follow_up|chat_send|reset_session|set_auto_pause)$/;
/** Where the copy made while cut off is kept (in memory). */
const OFF = "/live-offline";
const RUNNING = "Running needs a computer, and that is not here yet.";
/** What a member's page does not send (the object refuses it too): the owner's alone. */
const OWNERS = /^(rename_field|set_field_defaults|set_backdrop|set_anchor|answer_ask|chat_drop_card|chat_clear|adopt_card|arm_wire|adopt_all)$/;
/** What a new thing's id is fixed in, by request. */
const MADE = /^put_(card|box|wire|stroke)$/;
const enc = encodeURIComponent;
/** The base of a change: a hash of the text the person began it on (live-core.js baseOf, the same). */
const baseOf = (s: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16);
};
type Item = { id: string; text?: string; title?: string; x?: number; y?: number; w?: number; h?: number };
type Sc = { doc?: Sc; revision?: unknown; cards?: Item[]; boxes?: Item[]; updatedCards?: Item[]; updatedBoxes?: Item[] };

export function createLiveEngine(t: LiveTarget): LocalEngine {
  const base = `/api/live/${enc(t.h)}/${enc(t.s)}`;
  const socketPath = `${base}/socket`;
  const me = Math.random().toString(36).slice(2, 10);
  let n = 0;
  let ws: WebSocket | null = null;
  let up = false;
  let rev: number | null = null;
  let gone: string | null = null;
  let wait = 400;
  let retry: number | null = null;
  let pumpAt: number | null = null;
  let stallAt: number | null = null;
  /** The Field stopped answering: the next connection counts as back only once the Field says something. */
  let mute = false;
  /** Waits STALL_MS from now for an answer (again from each answer); none: the socket is let go, as when the line goes. */
  const watch = () => {
    if (stallAt !== null) window.clearTimeout(stallAt);
    const busy = () => up && queue.some((p) => p.sent);
    stallAt = busy() ? window.setTimeout(() => ((stallAt = null), busy() && ((mute = true), drop())), STALL_MS) : null;
  };
  const queue: Pending[] = [];
  let onRemote: ((raw: unknown) => void) | null = null;
  let onConn: ((ok: boolean, why?: string) => void) | null = null;
  let onNotice: ((line: string, keep?: string) => void) | null = null;
  // What this page has of each Tink (its text and place) and box (its title): from the object, and from
  // this page's own changes as they are made. An edit or a delete goes with the base it was made on.
  // A Tink deleted elsewhere stays here: an edit of it brings it back where it stood.
  const known = new Map<string, Item>();
  /** What a reply or a change brings (and, for the answer to this page's own request, its revision). */
  const learn = (v: unknown, own?: boolean) => {
    const o = v as Sc | null;
    const d = o?.doc;
    const r = o?.revision ?? d?.revision;
    if (own && typeof r === "number") rev = r;
    if (d?.cards) known.clear();
    for (const c of [...(d?.cards ?? o?.updatedCards ?? []), ...(d?.boxes ?? o?.updatedBoxes ?? [])]) known.set(c.id, c);
  };
  const deliver = (v: unknown) => v && (learn(v), onRemote?.(v));
  /** The base, given now (when the person makes the change): the page's baseText (an editor's text when it opened) or what it has. */
  // Undo and redo go with the last revision this page heard of: not done if someone else changed the Field since.
  const stamp = (tool: string, b: Record<string, unknown>) => {
    const was = b.baseText, a = String(b.action), c = b.card as Item | undefined, box = /box/.test(a);
    const id = String(c?.id ?? b.cardId ?? b.boxId), k = known.get(id);
    delete b.baseText;
    if (tool !== "app_sync") return;
    if (a == "undo" || a == "redo") return void (b.base = String(rev));
    // A tick: the text it will make, so the next change from here goes on from it.
    const now = /^[ps]/.test(a) ? (box ? b.title : c?.text) : a[0] === "t" && k?.text !== undefined ? toggleTodoInText(k.text, Number(b.lineIndex)) : null;
    if (!/^(put_card|delete_card|set_box|delete_box|toggle_todo)$/.test(a) || (c && !c.id) || (a[0] !== "d" && typeof now !== "string")) return;
    const v = typeof was === "string" ? was : box ? k?.title : k?.text;
    if (v !== undefined) b.base = baseOf(v);
    if (k?.x !== undefined) b.place = { x: k.x, y: k.y, w: k.w, h: k.h };
    if (now) known.set(id, { ...k, id, [box ? "title" : "text"]: now });
  };
  let docOf: (() => unknown) | null = null;
  /** This page's own copy of the Field while cut off (the engine on the browser host, in memory). */
  let copy: FieldStore | null = null;
  /** The Field as the object last kept it, taken when the copy was made: shown again if what was held is not kept. */
  let kept: unknown = null;
  /** Something was shown that the object has not confirmed: take the whole Field again once all has landed. */
  let resync = false;
  let readyDone: () => void = () => {};
  const ready = new Promise<void>((r) => (readyDone = r));

  const tell = (line: string, keep?: string) => onNotice?.(line, keep);

  /** The next request goes when the one before is answered, and changes at RATE a second at most. */
  const pump = () => {
    if (!up || !ws || queue.some((p) => p.sent)) return;
    const p = queue[0];
    if (!p) {
      if (resync) {
        resync = false;
        kept = null;
        copy = null;
        void push("app_sync", { action: "get" }, false, true);
      }
      return;
    }
    const now = Date.now();
    if (p.after > now) {
      if (pumpAt === null) pumpAt = window.setTimeout(() => ((pumpAt = null), pump()), p.after - now);
      return;
    }
    p.sent = true;
    ws.send(JSON.stringify({ t: "req", id: p.id, tool: p.tool, body: p.body }));
    watch();
  };

  const connect = () => {
    retry = null;
    if (gone) return;
    const url = new URL(socketPath, location.href);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    const s = new WebSocket(url.toString());
    ws = s;
    attach(s);
  };

  function opened(s: WebSocket): void {
    s.send(JSON.stringify({ t: "hi", rev }));
    // What was sent and not answered goes again (same id), then what was held.
    for (const p of queue) p.sent = false;
    // After the Field stopped answering: still cut off until it answers (tried again after STALL_MS).
    if (mute) return void (stallAt = window.setTimeout(() => ((stallAt = null), mute && ws === s && drop()), STALL_MS));
    back();
  }
  function back(): void {
    wait = 400;
    up = true;
    onConn?.(true);
    pump();
  }

  function attach(s: WebSocket): void {
    s.onopen = () => opened(s);
    s.onmessage = (ev) => take(ev.data);
    s.onclose = () => {
      if (ws !== s) return;
      up = false;
      ws = null;
      copy = null;
      forget();
      onConn?.(false, gone ?? undefined);
      if (gone) {
        // Let go with changes not yet kept: never shown as if kept. What was made here while cut off is taken back.
        const held = queue.splice(0).filter((p) => p.change);
        for (const p of held) if (!p.local) p.reject(plain(gone));
        if (held.length) {
          if (kept) deliver(kept);
          tell(`Not kept: ${held.length > 1 ? `${held.length} changes` : "a change"} made here. ${gone}`);
        }
        return;
      }
      wait = Math.min(wait * 2, 5000);
      retry = window.setTimeout(connect, wait);
    };
  }

  /** The object refused a change: the person is told, and the page takes the Field again. */
  // A change: said here too (a caller may not say it), so none goes untold; the page shows again what is kept.
  const refused = (p: Pending, error: string) => {
    if (p.local || p.change) tell(error);
    if (!p.local) p.reject(plain(error));
    if (p.change) resync = true;
  };

  function take(data: unknown): void {
    let m: {
      t?: string;
      id?: string;
      ok?: boolean;
      result?: unknown;
      error?: string;
      retry?: number;
      notice?: string;
      keep?: string;
      rev?: number;
      delta?: unknown;
      snapshot?: unknown;
      public?: boolean;
      why?: string;
      role?: string;
      visibility?: Visibility;
      runner?: { name: string; since: number } | null;
      runs?: Record<string, { s: string; name?: string }>;
      tinkId?: string;
      text?: string;
      cards?: Record<string, unknown>;
      h?: unknown[][];
      g?: unknown[];
      k?: string;
      v?: number[];
    };
    try {
      m = JSON.parse(String(data));
    } catch {
      return;
    }
    if (mute) {
      mute = false;
      if (stallAt !== null) window.clearTimeout(stallAt);
      back();
    }
    if (m.t === "res") {
      watch();
      const i = queue.findIndex((p) => p.id === m.id);
      if (i < 0) return;
      const p = queue[i]!;
      if (!m.ok && typeof m.retry === "number") {
        // Not applied: it goes again, first, after the time the object said.
        p.sent = false;
        p.after = Date.now() + m.retry;
        return pump();
      }
      queue.splice(i, 1);
      // Made on what someone had changed since: kept beside, or not done. The person is told, and the page
      // takes the Field again. Refused even so (a full Field): their words come back to them to copy.
      if (m.notice || m.keep !== undefined) {
        tell(m.notice || m.error!, m.keep);
        resync = true;
        if (!m.ok) p.resolve(null);
      }
      if (!m.ok) {
        if (m.keep === undefined) refused(p, m.error || "That did not work.");
      } else {
        const r = m.result as { dup?: boolean; structuredContent?: unknown } | null;
        if (r && !r.dup) learn(r.structuredContent, true);
        if (p.local) {
          // The page showed its own answer already: the object's replaces it.
          if (r && !r.dup && r.structuredContent) onRemote?.(r.structuredContent);
        } else p.resolve(r && r.dup ? null : r);
      }
      pump();
    } else if (m.t === "change" || m.t === "snap") {
      if (typeof m.rev === "number") rev = m.rev;
      deliver(m.t === "change" ? m.delta : m.snapshot);
    } else if (m.t === "hi" || m.t === "vis") {
      if (m.t === "hi" && rev === null && typeof m.rev === "number")
        rev = m.rev;
      if (typeof m.public === "boolean") {
        liveInfo.public = m.public;
        liveInfo.onPublic?.(m.public);
      }
      // Sharing: who this page is (the hello), and who can see the Field (the hello says public; `vis` says which).
      if (m.role === "owner" || m.role === "member" || m.role === "collab") liveInfo.role = m.role;
      // Hands (CONTRACT 68): asked for once the object has read this page's session (its answer to hello).
      if (m.t === "hi" && hands.on && liveInfo.role) ws?.send('{"t":"hands","on":true}');
      liveInfo.visibility = m.visibility ?? (m.public ? "public" : liveInfo.visibility === "public" ? "private" : liveInfo.visibility);
      liveInfo.onChange?.();
      readyDone();
    } else if (m.t === "runner") {
      // Connected runners (src/cli/runner.ts): owner's computer, member's own computer (when present), and active runs.
      liveInfo.runner = m.runner && typeof m.runner.name === "string" ? m.runner : null;
      if ("myRunner" in m) liveInfo.myRunner = m.myRunner && typeof m.myRunner.name === "string" ? m.myRunner : null;
      liveInfo.runs = m.runs && typeof m.runs === "object" ? m.runs : {};
      for (const k of Object.keys(liveInfo.streams)) {
        if (liveInfo.runs[k]?.s !== "running") delete liveInfo.streams[k];
      }
      liveInfo.onChange?.();
    } else if (m.t === "stream") {
      if (typeof m.tinkId === "string" && typeof m.text === "string") {
        liveInfo.streams[m.tinkId] = m.text.slice(0, 16000);
        liveInfo.onChange?.();
      }
    } else if (m.t === "held") {
      // Moderation: the Tinks the service holds, and its line for each (the whole list each time).
      const held: Record<string, string> = {};
      for (const [id, line] of Object.entries(m.cards ?? {})) if (typeof line === "string") held[id] = line.slice(0, 600);
      liveInfo.held = held;
      liveInfo.onChange?.();
    } else if (m.t === "hands") {
      for (const e of (m.h ?? []) as unknown[][]) others.add(e[0]);
      for (const g of m.g ?? []) others.delete(g);
      hands.take?.(m);
    } else if (m.t === "toy") {
      // A toy thrown here by someone else (assets/fidgets.js catches it).
      window.dispatchEvent?.(new CustomEvent("tinking:toy-in", { detail: { k: m.k, v: m.v } }));
    } else if (m.t === "bye") {
      gone = m.why || "This thought is not here.";
      // The object closes its side; this side lets go at once too (close() without a code never throws).
      ws?.close();
    }
  }

  // The browser knows first when the line goes: the socket would only find out at its next write.
  // A socket cut this way is let go at once (its close can take long with no line): what it sent and
  // did not hear back about goes again on the next one, with the same ids.
  const drop = () => {
    const s = ws;
    if (!s) return;
    ws = null;
    up = false;
    // Cut off now: a change made from here on is made on a copy of what the page shows at that moment.
    copy = null;
    s.onclose = s.onmessage = s.onopen = null;
    s.close();
    forget();
    onConn?.(false);
    if (retry === null) retry = window.setTimeout(connect, wait);
  };
  window.addEventListener("offline", drop);
  // Leaving with changes not yet sent, or a file of this page's own still going up: the browser asks first (they are
  // kept nowhere else).
  let sending = 0;
  window.addEventListener("beforeunload", (e) => void ((sending || queue.some((p) => p.change)) && e.preventDefault()));
  // Hands (CONTRACT 68): sent only while on and connected; hands heard of are forgotten when the line goes.
  const others = new Set<unknown>();
  const out = (m: Record<string, unknown>) => up && ws?.send(JSON.stringify(m));
  const forget = () => (others.clear(), hands.take?.({ all: 1 }));
  const hands: Hands = (liveInfo.hands = {
    on: false,
    set(on) {
      if (on !== hands.on) (hands.on = on), forget(), out({ t: "hands", on });
    },
    send: (m) => void (hands.on && out({ t: "hand", ...m })),
    take: null,
  });
  // A toy thrown in this page's corner (assets/fidgets.js) lands for the others here, if any.
  window.addEventListener("tinking:toy-out", (e) => void (hands.on && others.size && out({ t: "toy", ...(e as CustomEvent).detail })));
  window.addEventListener("online", () => {
    if (up || gone) return;
    if (ws) drop();
    if (retry !== null) window.clearTimeout(retry);
    wait = 400;
    connect();
  });

  /** Puts a request in line. own: made by this engine (the page takes what it brings through onRemote). */
  function push(tool: string, body: Record<string, unknown>, local: boolean, own = false, answer?: unknown): Promise<unknown> {
    // (Over 1 MB, the object refuses it in its own words.)
    const id = `${me}-${++n}`;
    const change = !(tool === "app_sync" && READS.has(String(body.action)));
    return new Promise((resolve, reject) => {
      queue.push({
        id, tool, body, change, local, after: 0, sent: false,
        resolve: own ? (r) => deliver((r as { structuredContent?: unknown } | null)?.structuredContent) : resolve,
        reject: own ? (e) => tell(String(e)) : reject,
      });
      if (local) resolve(answer);
      pump();
    });
  }

  /**
   * Cut off: the change is made at once on this page's copy of the Field (made from what the page
   * shows, the first time), with the same engine, and held. A new thing's id is fixed now, so the
   * object makes the same one.
   */
  async function offline(tool: string, body: Record<string, unknown>): Promise<unknown> {
    const read = tool === "app_sync" && READS.has(String(body.action));
    // A read is answered from the copy when there is one; it is not sent later.
    if (read) return copy ? handlePageRequest(copy, tool, { ...body, field: t.s }, { dataDir: OFF }) : push(tool, body, false);
    const shown = docOf?.() as { name?: string } | undefined;
    if (!copy) {
      if (!shown) return push(tool, body, false);
      fs.rmSync(OFF, { recursive: true, force: true });
      copy = new FieldStore(OFF);
      fs.writeFileSync(`${OFF}/fields/${t.s}.field.json`, JSON.stringify({ ...shown, name: t.s }));
      if (!queue.some((p) => p.local)) kept = ((await handlePageRequest(copy, "app_sync", { action: "get", field: t.s }, { dataDir: OFF })) as { structuredContent?: unknown } | null)?.structuredContent;
    }
    const mine: Record<string, unknown> = { ...body, field: t.s };
    // put_card makes a card (in "cards"), put_box a box (in "boxes")...: the id the copy gave it goes up with it.
    const one = MADE.exec(String(body.action))?.[1];
    const ids = () => ((copy!.loadReadOnly(t.s) as unknown as Record<string, Item[]>)[one === "box" ? "boxes" : `${one}s`] ?? []).map((x) => x.id);
    const before = one ? ids() : [];
    const answer = await handlePageRequest(copy, tool, mine, { dataDir: OFF });
    learn((answer as { structuredContent?: unknown } | null)?.structuredContent);
    const item = one && (mine[one] as Item | undefined);
    const fresh = item && !item.id ? ids().filter((x) => !before.includes(x)) : [];
    if (fresh.length === 1) mine[one!] = { ...item, id: fresh[0] };
    resync = true;
    return push(tool, mine, true, false, answer);
  }

  // The page's head opened the socket and asked for the Field while the rest of the page was still
  // coming (build-site.mjs, LIVE_EARLY): that socket is taken over, and its answer is the first "get".
  let earlyGet: Promise<unknown> | null = null;
  const early = (
    window as unknown as { __live?: { ws: WebSocket; q: unknown[] } }
  ).__live;
  if (
    early &&
    early.ws.readyState <= WebSocket.OPEN &&
    early.ws.url.endsWith(socketPath)
  ) {
    ws = early.ws;
    earlyGet = new Promise((resolve, reject) => {
      queue.push({
        id: "first-get", tool: "app_sync", body: { action: "get" }, change: false, local: false, after: 0,
        sent: early.ws.readyState === WebSocket.OPEN, resolve, reject,
      });
    });
    attach(ws);
    if (ws.readyState === WebSocket.OPEN) {
      up = true;
      for (const d of early.q.splice(0)) take(d);
    }
  } else connect();
  // The page opens even while the first connection is slow: its first request waits for it.
  window.setTimeout(readyDone, 4000);

  /** Cut off with MAX_HELD waiting: no more is held. With a connection, never. */
  const full = () => !up && queue.length >= MAX_HELD;

  function send(tool: string, body: Record<string, unknown>): Promise<unknown> {
    if (gone) return Promise.reject(plain(gone));
    // Run / Cancel, by the owner or an invited member (for their own Tinks): routed to that person's computer.
    if (tool === "app_run_ui" || (tool === "app_sync" && RUNS.test(String(body.action)) && (liveInfo.role === "collab" || (body.action !== "run_card" && body.action !== "cancel_card")))) return Promise.reject(plain(RUNNING));
    if (isMember() && (tool === "app_adopt_and_arm" || OWNERS.test(String(body.action))))
      return Promise.reject(plain(`Only @${t.h}, who owns this thought, can do that.`));
    if (!up && body.action === "run_card") return Promise.reject(plain("Offline: press Run again once the connection is back."));
    if (earlyGet && tool === "app_sync" && body.action === "get") {
      const p = earlyGet;
      earlyGet = null;
      return p;
    }
    // Only cut off: online, a change goes in line behind what is still being sent (the catch-up).
    if (full() && !(tool === "app_sync" && READS.has(String(body.action))))
      return Promise.reject(plain("Too many changes are waiting. Wait for the connection to come back."));
    body = { ...body };
    stamp(tool, body);
    // Undo and Redo cut off wait for the Field's answer (it may not take them): nothing is said before.
    if (!up && !/^(un|re)do$/.test(String(body.action))) return offline(tool, body);
    return push(tool, body, false);
  }

  /** A file goes up over HTTP first (the socket takes 1 MB at most), then its Tink is made with its id. */
  async function upload(body: Record<string, unknown>): Promise<unknown> {
    if (!up) throw plain("Files go up when the connection is back.");
    sending++;
    try {
      return await uploadNow(body);
    } finally {
      sending--;
    }
  }
  async function uploadNow(body: Record<string, unknown>): Promise<unknown> {
    const bytes = Uint8Array.from(atob(String(body.base64Data || "")), (ch) => ch.charCodeAt(0));
    const filename = String(body.filename || "file");
    const mimeType = String(body.mimeType || "application/octet-stream");
    const { assetId, resolvedMime } = deriveAssetId(filename, mimeType, bytes);
    const res = await fetch(`${base}/files/${enc(assetId)}`, {
      method: "PUT",
      body: bytes,
      headers: {
        "content-type": resolvedMime,
        "x-sha256": createHash("sha256").update(bytes).digest("hex"),
      },
    });
    if (!res.ok)
      throw plain(
        ((await res.json().catch(() => null)) as { error?: string } | null)
          ?.error || "That did not work.",
      );
    const { base64Data: _drop, ...rest } = body;
    return send("app_upload_asset", { ...rest, assetId });
  }

  return {
    ready,
    request(tool, body) {
      // A file already sent (the page sent its bytes itself, with progress): only its Tink is told.
      return tool === "app_upload_asset" && body.base64Data ? upload(body) : send(tool, body);
    },
    defaultField: () => t.s,
    // A request id of this page's own (Story's Bring it back: the page's Undo takes it away).
    rid: () => `${me}-${++n}`,
    assetName: (filename, mimeType) => deriveAssetId(filename, mimeType, new Uint8Array(0)).assetId.slice(11),
    full,
    assetUrl: (id) => `${base}/files/${enc(id)}`,
    onRemoteChange() {},
    onRemote(cb) {
      onRemote = cb;
    },
    onConnection(cb) {
      onConn = cb;
    },
    onNotice(cb) {
      onNotice = cb;
    },
    useDoc(get) {
      docOf = get;
    },
  };
}
