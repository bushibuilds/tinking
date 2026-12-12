// The engine of a Field that lives in the cloud (site build only): the page at `/@h/field` talks to
// the Field's object over one WebSocket. Same requests and replies as the other engines; another
// page's change arrives as the change itself (a delta), in order. Nothing is kept in this browser.
//
// Cut off: the page says so, keeps what it shows, and holds what the person changes meanwhile; when
// the connection is back it first catches up (the object replays what it missed, or sends the whole
// Field), then sends what it held, in order. A request that was sent but not answered is sent again
// with the same id: the object never applies one twice.
import { createHash } from "../engine/host-browser.js";
import { deriveAssetId } from "../engine/media.js";
import type { LocalEngine } from "./transport.js";
import { liveInfo, type LiveTarget } from "./live.js";

interface Pending {
  id: string;
  msg: string;
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  sent: boolean;
}

const MAX_HELD = 500;
const MAX_BYTES = 1_000_000;
const enc = encodeURIComponent;

export function createLiveEngine(
  t: LiveTarget,
  socketPath = `/api/live/${enc(t.h)}/${enc(t.s)}/socket`,
): LocalEngine {
  const base = `/api/live/${enc(t.h)}/${enc(t.s)}`;
  const me = Math.random().toString(36).slice(2, 10);
  let n = 0;
  let ws: WebSocket | null = null;
  let up = false;
  let rev: number | null = null;
  let gone: string | null = null;
  let wait = 400;
  let retry: number | null = null;
  const pending: Pending[] = [];
  let onRemote: ((raw: unknown) => void) | null = null;
  let onConn: ((ok: boolean, why?: string) => void) | null = null;
  let readyDone: () => void = () => {};
  const ready = new Promise<void>((r) => (readyDone = r));

  /** The revision a reply or a change brings. */
  const note = (v: unknown) => {
    const o = v as {
      revision?: unknown;
      doc?: { revision?: unknown };
      snapshot?: { doc?: { revision?: unknown } };
    } | null;
    const r = o?.revision ?? o?.doc?.revision ?? o?.snapshot?.doc?.revision;
    if (typeof r === "number") rev = r;
  };

  const flush = () => {
    if (!up || !ws) return;
    for (const p of pending) {
      if (p.sent) continue;
      p.sent = true;
      ws.send(p.msg);
    }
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

  function attach(s: WebSocket): void {
    s.onopen = () => {
      wait = 400;
      up = true;
      s.send(JSON.stringify({ t: "hi", rev }));
      // What was sent and not answered goes again (same id), then what was held.
      for (const p of pending) p.sent = false;
      flush();
      onConn?.(true);
    };
    s.onmessage = (ev) => take(ev.data);
    s.onclose = () => {
      if (ws !== s) return;
      up = false;
      ws = null;
      onConn?.(false, gone ?? undefined);
      if (gone) {
        for (const p of pending.splice(0)) p.reject(new Error(gone));
        return;
      }
      wait = Math.min(wait * 2, 5000);
      retry = window.setTimeout(connect, wait);
    };
  }

  function take(data: unknown): void {
    let m: {
      t?: string;
      id?: string;
      ok?: boolean;
      result?: unknown;
      error?: string;
      rev?: number;
      delta?: unknown;
      snapshot?: unknown;
      public?: boolean;
      why?: string;
    };
    try {
      m = JSON.parse(String(data));
    } catch {
      return;
    }
    if (m.t === "res") {
      const i = pending.findIndex((p) => p.id === m.id);
      if (i < 0) return;
      const [p] = pending.splice(i, 1);
      if (!m.ok) return p!.reject(new Error(m.error || "That did not work."));
      const r = m.result as {
        dup?: boolean;
        structuredContent?: unknown;
      } | null;
      if (r && r.dup) return p!.resolve(null);
      note(r?.structuredContent);
      p!.resolve(r);
    } else if (m.t === "change" || m.t === "snap") {
      if (typeof m.rev === "number") rev = m.rev;
      onRemote?.(m.t === "change" ? m.delta : m.snapshot);
    } else if (m.t === "hi" || m.t === "vis") {
      if (m.t === "hi" && rev === null && typeof m.rev === "number")
        rev = m.rev;
      if (typeof m.public === "boolean") {
        liveInfo.public = m.public;
        liveInfo.onPublic?.(m.public);
      }
      readyDone();
    } else if (m.t === "bye") {
      gone = m.why || "This Field is not here.";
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
    s.onclose = s.onmessage = s.onopen = null;
    try {
      s.close();
    } catch {
      /* closed already */
    }
    onConn?.(false);
    if (retry === null) retry = window.setTimeout(connect, wait);
  };
  window.addEventListener("offline", drop);
  window.addEventListener("online", () => {
    if (up || gone) return;
    if (retry !== null) window.clearTimeout(retry);
    retry = null;
    wait = 400;
    if (ws) drop();
    if (retry !== null) window.clearTimeout(retry);
    connect();
  });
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
      pending.push({
        id: "first-get",
        msg: JSON.stringify({
          t: "req",
          id: "first-get",
          tool: "app_sync",
          body: { action: "get" },
        }),
        resolve,
        reject,
        sent: early.ws.readyState === WebSocket.OPEN,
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

  function send(tool: string, body: Record<string, unknown>): Promise<unknown> {
    if (gone) return Promise.reject(new Error(gone));
    if (earlyGet && tool === "app_sync" && body.action === "get") {
      const p = earlyGet;
      earlyGet = null;
      return p;
    }
    if (pending.length >= MAX_HELD)
      return Promise.reject(
        new Error(
          "Offline, with too many changes waiting. Wait for the connection.",
        ),
      );
    const id = `${me}-${++n}`;
    const msg = JSON.stringify({ t: "req", id, tool, body });
    if (msg.length > MAX_BYTES)
      return Promise.reject(
        new Error("That is too big to send at once: 1 MB at most."),
      );
    return new Promise((resolve, reject) => {
      pending.push({ id, msg, resolve, reject, sent: false });
      flush();
    });
  }

  /** A file goes up over HTTP first (the socket takes 1 MB at most), then its Tink is made with its id. */
  async function upload(body: Record<string, unknown>): Promise<unknown> {
    const bin = atob(String(body.base64Data || ""));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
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
      throw new Error(
        ((await res.json().catch(() => null)) as { error?: string } | null)
          ?.error || "The file could not be sent.",
      );
    const { base64Data: _drop, ...rest } = body;
    return send("app_upload_asset", { ...rest, assetId });
  }

  return {
    ready,
    request(tool, body) {
      return tool === "app_upload_asset" ? upload(body) : send(tool, body);
    },
    defaultField: () => t.s,
    assetUrl: (id) => `${base}/files/${enc(id)}`,
    onRemoteChange() {},
    onRemote(cb) {
      onRemote = cb;
    },
    onConnection(cb) {
      onConn = cb;
    },
  };
}
