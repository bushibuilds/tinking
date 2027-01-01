import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as http from "node:http";
import type * as net from "node:net";
import * as path from "node:path";
import { BRAND, VERSION } from "../constants.js";
import { BACKDROP_FITS } from "../types.js";
import { CloudRefusal, SIGN_IN_FIRST, cloudStatus, previewPublish, publish, readCloud, unpublish } from "../cli/cloud.js";
import { DispatchSupervisor, FieldStore, parseCard, computeCardTrust } from "../engine/index.js";
import { isTriggerDue } from "../engine/trigger.js";
import { browserShotKeyHash, captureBrowserScreenshot, inspectBrowserTargetMeta, normalizeShotUrl } from "../engine/browser-shot.js";
import { ensurePdfPreview, readPdfPageImage } from "./pdf-preview.js";
import { answerPending, grantTrust, keepRunner, runnerOff, runnerOn, runnerState, takeTrustBack, type RunnerAnswer } from "../cli/runner.js";
import { getSpeechManager } from "../cli/speech-process.js";
import {
  type AppAdoptRequest,
  type AppSyncRequest,
  enrichWithRuntime,
  handleAppAdopt,
  handleAppSync,
  readCanvasHtml,
  readPageScript,
  resolveCanvasHtmlPath,
} from "./server.js";

export interface WebServerHandle {
  port: number;
  url: string;
  close: () => Promise<void>;
}

const MAX_BODY_BYTES = 30 * 1024 * 1024;

function readJsonBody(req: http.IncomingMessage, cap = MAX_BODY_BYTES): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > cap) {
        reject(new Error("Request body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw) as Record<string, unknown>);
      } catch (err) {
        reject(new Error(`Invalid JSON body: ${err instanceof Error ? err.message : String(err)}`));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(payload);
}

function parseByteRange(
  rangeHeader: string,
  totalBytes: number,
): { start: number; end: number } | "invalid" {
  const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!m) return "invalid";
  const [, startStr, endStr] = m;
  if (!startStr && !endStr) return "invalid";

  let start: number;
  let end: number;
  if (!startStr) {
    // Suffix range: bytes=-N
    const suffix = Number.parseInt(endStr, 10);
    if (!Number.isFinite(suffix) || suffix <= 0) return "invalid";
    start = Math.max(0, totalBytes - suffix);
    end = totalBytes - 1;
  } else {
    start = Number.parseInt(startStr, 10);
    end = endStr ? Number.parseInt(endStr, 10) : totalBytes - 1;
    if (!Number.isFinite(start) || !Number.isFinite(end)) return "invalid";
    if (start < 0 || start >= totalBytes) return "invalid";
    end = Math.min(end, totalBytes - 1);
    if (end < start) return "invalid";
  }
  return { start, end };
}

/** Body caps of the cloud doors: the publish door carries a base64 picture of at most 600 KB. */
const CLOUD_BODY_CAP = 64 * 1024;
const CLOUD_PUBLISH_BODY_CAP = 1024 * 1024;

/** The names this server answers to. Any other name pointing at this computer is someone else's. */
function ownHosts(port: number): Set<string> {
  return new Set([`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`]);
}

/** True when the request was sent to this server by its own name (not a name another site points here). */
function hostIsOwn(req: http.IncomingMessage, port: number): boolean {
  return ownHosts(port).has(String(req.headers.host ?? "").toLowerCase());
}

/**
 * The guard of every /api/ door: only the app's own page on this computer, and programs on it.
 * Any site open in the same browser can send a request to this server. Without this guard such
 * a page could add a command Tink and run it. So: the Host must be this server's own address
 * (no other name pointing here), an Origin, when sent, must be the same, a browser's cross-site
 * request is refused, and a POST must be JSON (another site's page cannot send that without
 * asking first, and this server never grants the ask).
 */
function localRequestAllowed(req: http.IncomingMessage, port: number): boolean {
  const own = ownHosts(port);
  const host = String(req.headers.host ?? "").toLowerCase();
  if (!own.has(host)) return false;
  const origin = req.headers.origin;
  if (origin !== undefined && ![...own].some((h) => String(origin).toLowerCase() === `http://${h}`)) return false;
  const site = req.headers["sec-fetch-site"];
  if (site !== undefined && site !== "same-origin" && site !== "none") return false;
  if (req.method === "POST" && !/^application\/json\b/i.test(String(req.headers["content-type"] ?? ""))) return false;
  return true;
}

async function handleCloudDoor(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  pathname: string,
  urlObj: URL,
  store: FieldStore,
  dataDir: string,
): Promise<void> {
  const method = req.method ?? "GET";
  try {
    if (pathname === "/api/cloud" && method === "GET") {
      const field = urlObj.searchParams.get("field") ?? undefined;
      sendJson(res, 200, cloudStatus(store, dataDir, field || undefined));
      return;
    }
    const door = pathname.slice("/api/cloud/".length);
    if (method !== "POST" || !["preview", "publish", "unpublish"].includes(door) || pathname !== `/api/cloud/${door}`) {
      sendJson(res, 404, { error: "Not found" });
      return;
    }
    let body: Record<string, unknown>;
    try {
      body = await readJsonBody(req, door === "publish" ? CLOUD_PUBLISH_BODY_CAP : CLOUD_BODY_CAP);
    } catch (e) {
      const big = e instanceof Error && /too large/.test(e.message);
      sendJson(res, big ? 413 : 400, { error: big ? "That is more than this door takes." : "That is not readable JSON." });
      return;
    }
    if (!readCloud(dataDir)) {
      sendJson(res, 409, { error: SIGN_IN_FIRST });
      return;
    }
    const field = typeof body.field === "string" ? body.field : "";
    if (door === "preview") {
      sendJson(res, 200, previewPublish(store, dataDir, field));
      return;
    }
    if (door === "publish") {
      let picturePng: Buffer | null = null;
      if (typeof body.picturePng === "string" && /^[A-Za-z0-9+/=\s]*$/.test(body.picturePng)) {
        const buf = Buffer.from(body.picturePng, "base64");
        const magic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
        if (buf.byteLength >= 8 && magic.every((b, i) => buf[i] === b)) picturePng = buf;
      }
      const { url } = await publish(store, dataDir, field, { listed: body.listed === true, picturePng });
      sendJson(res, 200, { url });
      return;
    }
    await unpublish(store, dataDir, field);
    sendJson(res, 200, { ok: true });
  } catch (e) {
    if (e instanceof CloudRefusal) {
      sendJson(res, e.status, { error: e.message });
      return;
    }
    sendJson(res, 400, { error: "That could not be done." });
  }
}

export async function startWebServer(opts: {
  dataDir: string;
  port?: number;
  cwd?: string;
}): Promise<WebServerHandle> {
  const port = opts.port ?? 7420;
  const cwd = opts.cwd ?? process.cwd();
  const store = new FieldStore(opts.dataDir);
  const fieldsDir = path.join(opts.dataDir, "fields");
  const presenceDir = path.join(opts.dataDir, "presence");
  fs.mkdirSync(fieldsDir, { recursive: true });
  fs.mkdirSync(presenceDir, { recursive: true });

  const sseClients = new Set<http.ServerResponse>();

  const broadcastEvent = (payload: Record<string, unknown>) => {
    const frame = `event: update\ndata: ${JSON.stringify({ ...payload, ts: Date.now() })}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(frame);
      } catch {
        sseClients.delete(client);
      }
    }
  };

  let supervisor: DispatchSupervisor | undefined;

  const broadcastUpdate = (fieldName: string) => {
    const rev = store.loadReadOnly(fieldName).revision;
    const activeCount = supervisor ? supervisor.listActive(fieldName).length : 0;
    broadcastEvent({
      field: fieldName,
      ...(typeof rev === "number" ? { revision: rev } : {}),
      activeCount,
    });
  };

  const speech = getSpeechManager(opts.dataDir);
  const voiceSockets = new Set<net.Socket>();
  const lastStreamAt = new Map<string, number>();

  supervisor = new DispatchSupervisor(store, {
    defaultCwd: cwd,
    onUpdate: broadcastUpdate,
    getVoiceState: (fieldName, cardId) => speech.getVoiceState(`chat:${fieldName}:${cardId}`),
    onStream: (fieldName, cardId, partialText) => {
      const key = `${fieldName}:${cardId}`;
      const now = Date.now();
      if (now - (lastStreamAt.get(key) ?? 0) < 120) return;
      lastStreamAt.set(key, now);
      const frame = `event: stream\ndata: ${JSON.stringify({ field: fieldName, cardId, text: partialText.slice(0, 12_000) })}\n\n`;
      for (const client of sseClients) {
        try { client.write(frame); } catch { sseClients.delete(client); }
      }
    },
    onToolEvent: (fieldName, sourceId, ev) => {
      try {
        const doc = store.load(fieldName);
        const src = doc.cards.find((c) => c.id === sourceId);
        if (!src) return;
        const shCards = doc.cards.filter((sc) => {
          if (sc.id === sourceId || parseCard(sc.text).kind !== "shell") return false;
          const wired = doc.wires.some((w) => (w.fromId === sourceId && w.toId === sc.id) || (w.fromId === sc.id && w.toId === sourceId));
          return wired || Boolean(src.boxId && sc.boxId && src.boxId === sc.boxId);
        });
        if (!shCards.length) return;
        const nowIso = new Date().toISOString();
        for (const sc of shCards) {
          const prev = typeof sc.lastOutput === "string" ? sc.lastOutput : "";
          let next = prev;
          if (ev.command && ev.state === "running") next = `${prev ? `${prev}\n\n` : ""}$ ${ev.command}\n…`;
          else if (ev.state !== "running") {
            const chunk = ev.error ? `Error: ${ev.error}` : (ev.output || "(done)");
            next = next.endsWith("\n…") ? next.slice(0, -2) + `\n${chunk}` : `${next ? `${next}\n` : ""}${chunk}`;
          }
          const trimmed = next.slice(-16_000);
          sc.lastOutput = trimmed;
          sc.status = ev.state === "running" ? "running" : ev.state === "error" ? "error" : "ran";
          sc.lastError = ev.state === "error" ? (ev.error || trimmed.slice(-300)) : null;
          sc.lastRunAt = nowIso;
          sc.updatedAt = nowIso;
          sc.meta = {
            ...(sc.meta ?? {}),
            shell: {
              ...(sc.meta?.shell ?? {}),
              command: ev.command || sc.meta?.shell?.command || "agent",
              stdout: trimmed,
              stderr: ev.state === "error" ? (ev.error || trimmed) : "",
              exitCode: ev.state === "error" ? 1 : 0,
            },
          };
        }
        store.save(doc, false);
        broadcastUpdate(fieldName);
      } catch {}
    },
  });

  // Background cron ticker for `/every` (`/trigger`, `/cron`) cards across local Fields.
  const triggerTick = setInterval(() => {
    const nowMs = Date.now();
    try {
      for (const f of store.listFields()) {
        const doc = store.loadReadOnly(f.name);
        for (const c of doc.cards) {
          if (!/^\/(?:every|trigger|cron)(?:\s|$)/i.test(c.text.trimStart())) continue;
          const p = parseCard(c.text);
          if (p.kind !== "trigger" || !p.triggerSpec) continue;
          const trust = computeCardTrust(c, p);
          if (trust !== "owner" && trust !== "adopted") continue;
          if (!isTriggerDue(p.triggerSpec, c.meta?.trigger?.lastFiredAt, c.createdAt, nowMs)) continue;
          void store
            .reactToChange(f.name, { changedCardIds: [c.id], origin: "cron", cwd, supervisor })
            .then(() => broadcastUpdate(f.name))
            .catch(() => {});
        }
      }
    } catch {
      // non-fatal
    }
  }, 15_000);
  triggerTick.unref?.();

  let lastWebPresenceWriteMs = 0;
  let lastWebPresenceField = "";
  let suppressFieldWatchUntilMs = 0;

  const touchWebPresence = (activeField: string, lastAction: string) => {
    // Never touch disk presence on passive reads or height measurements (prevents fs.watch -> SSE feedback loop!)
    if (lastAction === "web:get" || lastAction === "web:report_heights") {
      return;
    }
    const now = Date.now();
    if (activeField === lastWebPresenceField && now - lastWebPresenceWriteMs < 20_000) {
      return;
    }
    lastWebPresenceWriteMs = now;
    lastWebPresenceField = activeField;
    try {
      store.touchPresence({
        sessionId: "human-web",
        harness: "human-web",
        name: "Web Canvas",
        color: "sage",
        activeField,
        status: "active",
        lastAction,
        pid: process.pid,
      });
    } catch {
      // Best-effort presence
    }
  };

  // Watch fields & presence directories for external edits (e.g. from `tinking mcp`)
  const watchers: fs.FSWatcher[] = [];
  let fieldDebounce: NodeJS.Timeout | null = null;
  let presenceDebounce: NodeJS.Timeout | null = null;
  let lastChangedField = "main";

  try {
    const fw = fs.watch(fieldsDir, (_eventType, filename) => {
      if (!filename || !filename.endsWith(".field.json")) return;
      if (Date.now() < suppressFieldWatchUntilMs) return;
      lastChangedField = filename.replace(/\.field\.json$/, "");
      if (fieldDebounce) clearTimeout(fieldDebounce);
      fieldDebounce = setTimeout(() => {
        fieldDebounce = null;
        broadcastUpdate(lastChangedField);
      }, 80);
    });
    watchers.push(fw);
  } catch {
    // Ignore watcher failures on restricted filesystems
  }

  try {
    const pw = fs.watch(presenceDir, (_eventType, filename) => {
      if (!filename || !filename.endsWith(".json")) return;
      // Ignore our own web presence heartbeat file so web mutations never self-echo via fs.watch!
      if (filename === "human-web.json") return;
      if (presenceDebounce) clearTimeout(presenceDebounce);
      presenceDebounce = setTimeout(() => {
        presenceDebounce = null;
        broadcastEvent({ presence: true, field: lastChangedField });
      }, 120);
    });
    watchers.push(pw);
  } catch {
    // Ignore watcher failures on restricted filesystems
  }

  const keepalive = setInterval(() => {
    for (const client of sseClients) {
      try {
        client.write(": ping\n\n");
      } catch {
        sseClients.delete(client);
      }
    }
  }, 20_000);
  keepalive.unref();

  // The runner (src/cli/runner.ts): runs while its switch is on (runner.json); nothing at all while off.
  const runner = keepRunner(opts.dataDir);

  let boundPort = port;
  let activeLocalShotCaptures = 0;
  const server = http.createServer(async (req, res) => {
    try {
      const method = req.method ?? "GET";
      const urlObj = new URL(req.url ?? "/", "http://127.0.0.1");
      const pathname = urlObj.pathname;

      // Every door, old and new: see localRequestAllowed. The page itself and its files answer
      // any link that names this server (a link in a document may open the app); the doors that
      // read or change Fields, run Tinks or reach the cloud answer only the app's own page.
      if (!hostIsOwn(req, boundPort) || ((pathname.startsWith("/api/") || method === "POST") && !localRequestAllowed(req, boundPort))) {
        sendJson(res, 403, { error: "This door only answers the app on this computer." });
        return;
      }

      if (method === "GET" && (pathname === "/" || pathname === "/index.html")) {
        const html = readCanvasHtml();
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          // No other page may put this one in a frame: a press on Run or Adopt here runs on this computer.
          "X-Frame-Options": "DENY",
          "Content-Security-Policy": "frame-ancestors 'none'",
        });
        res.end(html);
        return;
      }

      // The 3D viewer and the Keys sheet, kept out of the page and asked for when first needed.
      if (method === "GET" && (pathname === "/glb.js" || pathname === "/rare.js")) {
        const code = readPageScript(pathname.slice(1));
        if (!code) {
          sendJson(res, 404, { error: "Not found" });
          return;
        }
        res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" });
        res.end(code);
        return;
      }

      // Publishing's own script, next to the page (dist/publish.js), loaded only when signed in.
      if (method === "GET" && pathname === "/publish.js") {
        const file = path.join(path.dirname(resolveCanvasHtmlPath()), "publish.js");
        if (!fs.existsSync(file)) {
          sendJson(res, 404, { error: "Not found" });
          return;
        }
        res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" });
        res.end(fs.readFileSync(file));
        return;
      }

      // The runner's own script (dist/runner.js): the switch and "Waiting for your yes", loaded by publish.js.
      if (method === "GET" && pathname === "/runner.js") {
        const file = path.join(path.dirname(resolveCanvasHtmlPath()), "runner.js");
        if (!fs.existsSync(file)) {
          sendJson(res, 404, { error: "Not found" });
          return;
        }
        res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" });
        res.end(fs.readFileSync(file));
        return;
      }

      // The runner's doors: only this computer's own page reaches them (the check above). A yes is given
      // here or by the command line, never by tinking.app.
      if (pathname === "/api/runner" || pathname === "/api/runner/answer" || pathname === "/api/runner/trust") {
        try {
          if (method === "GET" && pathname === "/api/runner") {
            sendJson(res, 200, runnerState(opts.dataDir, runner));
            return;
          }
          if (method !== "POST") {
            sendJson(res, 405, { error: "That door does not take this method." });
            return;
          }
          const body = await readJsonBody(req, 4096);
          if (pathname === "/api/runner") {
            if (body.on === true) await runnerOn(opts.dataDir);
            else if (body.on === false) await runnerOff(opts.dataDir);
          } else if (pathname === "/api/runner/trust") {
            // Trust is given here or by the command line only, after the page showed the honest line.
            const field = typeof body.field === "string" ? body.field : undefined;
            if (body.off === true) takeTrustBack(opts.dataDir, field);
            else {
              const hours = body.hours === null || body.hours === undefined ? null : Number(body.hours);
              if (body.said !== "yes" || (!field && body.all !== true) || (hours !== null && !(Number.isInteger(hours) && hours > 0 && hours <= 720))) {
                sendJson(res, 400, { error: "Say which Field (or all), and yes to the line above." });
                return;
              }
              grantTrust(opts.dataDir, { ...(body.all === true ? { all: true } : { field }), sh: body.sh === true, forMs: hours ? hours * 3_600_000 : null });
            }
          } else {
            const answer = String(body.answer ?? "");
            // The page names a waiting Tink by its whole signature: never a prefix, never the first match.
            if (!["once", "always", "no"].includes(answer) || typeof body.id !== "string" || !/^[0-9a-f]{64}$/.test(body.id)) {
              sendJson(res, 400, { error: "Say once, always or no, and which (its whole signature)." });
              return;
            }
            if (answerPending(opts.dataDir, body.id, answer as RunnerAnswer, { whole: true }) !== "ok") {
              sendJson(res, 404, { error: "That is not waiting any more." });
              return;
            }
          }
          sendJson(res, 200, runnerState(opts.dataDir, runner));
        } catch (e) {
          sendJson(res, e instanceof CloudRefusal ? e.status : 400, { error: e instanceof Error ? e.message : "That could not be done." });
        }
        return;
      }

      if (method === "GET" && pathname === "/health") {
        sendJson(res, 200, { ok: true, brand: BRAND, version: VERSION });
        return;
      }

      if (method === "GET" && pathname === "/api/voice/status") {
        sendJson(res, 200, { online: true, runnerName: "This computer", ...speech.status() });
        return;
      }

      if (method === "POST" && pathname === "/api/voice/control") {
        const body = await readJsonBody(req, 32 * 1024);
        const action = typeof body.action === "string" ? body.action : "";
        if (action === "accept") {
          const st = await speech.accept();
          sendJson(res, 200, { ok: true, status: { online: true, runnerName: "This computer", ...st } });
          return;
        }
        if (action === "remove") {
          const st = await speech.removeModels();
          sendJson(res, 200, { ok: true, status: { online: true, runnerName: "This computer", ...st } });
          return;
        }
        if (action === "sample") {
          const wav = await speech.synthesizeSample({
            voice: typeof body.voice === "string" ? body.voice : undefined,
            language: typeof body.language === "string" ? body.language : undefined,
            speed: typeof body.speed === "number" ? body.speed : undefined,
          });
          sendJson(res, 200, { ok: true, wavBase64: wav.toString("base64") });
          return;
        }
        sendJson(res, 400, { error: "Unknown voice action" });
        return;
      }

      if (method === "GET" && pathname === "/api/events") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        });
        res.write(": connected\n\n");
        sseClients.add(res);
        req.on("close", () => {
          sseClients.delete(res);
        });
        return;
      }

      if ((method === "GET" || method === "HEAD") && pathname === "/api/browser-shot") {
        const rawUrl = urlObj.searchParams.get("url") || "";
        const normUrl = normalizeShotUrl(rawUrl, true);
        if (!normUrl) {
          res.writeHead(400, { "Cache-Control": "no-store" });
          res.end();
          return;
        }
        if (urlObj.searchParams.get("meta") === "1") {
          const forceReader = urlObj.searchParams.get("reader") === "1";
          const meta = method === "HEAD" ? null : await inspectBrowserTargetMeta(normUrl, { allowLocal: true, forceReader });
          const body = meta ? JSON.stringify(meta) : "";
          res.writeHead(200, {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
          });
          res.end(body);
          return;
        }
        const vpRaw = urlObj.searchParams.get("vp") || "desktop";
        const vp = vpRaw === "mobile" || vpRaw === "tablet" ? vpRaw : "desktop";
        const shotsDir = path.join(opts.dataDir, "browser-shots");
        const cacheFile = path.join(shotsDir, `${browserShotKeyHash(normUrl, vp)}.jpg`);
        let jpg: Buffer | null = null;
        try {
          const st = fs.statSync(cacheFile);
          if (st.isFile() && st.size >= 512 && Date.now() - st.mtimeMs < 86_400_000) {
            jpg = fs.readFileSync(cacheFile);
          }
        } catch {
          // cache miss
        }
        if (!jpg && method === "GET") {
          if (activeLocalShotCaptures >= 2) {
            res.writeHead(204, { "Cache-Control": "no-store" });
            res.end();
            return;
          }
          activeLocalShotCaptures++;
          try {
            jpg = await captureBrowserScreenshot(normUrl, vp, { allowLocal: true });
          } finally {
            activeLocalShotCaptures--;
          }
          if (jpg && jpg.byteLength >= 512) {
            try {
              fs.mkdirSync(shotsDir, { recursive: true });
              const tmp = `${cacheFile}.${process.pid}.tmp`;
              fs.writeFileSync(tmp, jpg);
              fs.renameSync(tmp, cacheFile);
              const all = fs.readdirSync(shotsDir).filter((f) => f.endsWith(".jpg"));
              if (all.length > 120) {
                const sorted = all
                  .map((f) => ({ f, t: fs.statSync(path.join(shotsDir, f)).mtimeMs }))
                  .sort((a, b) => a.t - b.t);
                for (const old of sorted.slice(0, all.length - 100)) {
                  try { fs.unlinkSync(path.join(shotsDir, old.f)); } catch {}
                }
              }
            } catch {
              // ignore cache write failure
            }
          }
        }
        if (!jpg) {
          res.writeHead(204, { "Cache-Control": "no-store" });
          res.end();
          return;
        }
        res.writeHead(200, {
          "Content-Type": "image/jpeg",
          "Content-Length": String(jpg.byteLength),
          "Cache-Control": "private, max-age=300",
          "X-Content-Type-Options": "nosniff",
        });
        res.end(method === "HEAD" ? undefined : jpg);
        return;
      }

      if ((method === "GET" || method === "HEAD") && pathname.startsWith("/api/pdf/")) {
        const rest = pathname.slice("/api/pdf/".length);
        const parts = rest.split("/").filter(Boolean);
        if (parts.length === 1) {
          let assetId: string;
          try {
            assetId = decodeURIComponent(parts[0]!);
          } catch {
            sendJson(res, 400, { error: "Invalid asset ID encoding" });
            return;
          }
          if (!assetId || assetId.includes("/") || assetId.includes("\\") || assetId.includes("..")) {
            sendJson(res, 400, { error: "Invalid asset ID" });
            return;
          }
          const manifest = await ensurePdfPreview(store, assetId);
          if (!manifest) {
            sendJson(res, 404, { error: "PDF preview unavailable" });
            return;
          }
          sendJson(res, 200, {
            assetId: manifest.assetId,
            pageCount: manifest.pageCount,
            renderedCount: manifest.renderedCount,
            pages: manifest.pages.map((p) => ({
              page: p.page,
              width: p.width,
              height: p.height,
              url: `/api/pdf/${encodeURIComponent(assetId)}/${encodeURIComponent(p.file)}`,
              text: p.text,
            })),
          });
          return;
        }
        if (parts.length === 2) {
          let assetId: string;
          let pageFile: string;
          try {
            assetId = decodeURIComponent(parts[0]!);
            pageFile = decodeURIComponent(parts[1]!);
          } catch {
            sendJson(res, 400, { error: "Invalid PDF page path" });
            return;
          }
          const png = readPdfPageImage(store, assetId, pageFile);
          if (!png) {
            sendJson(res, 404, { error: "PDF page not found" });
            return;
          }
          res.writeHead(200, {
            "Content-Type": "image/png",
            "Content-Length": png.byteLength,
            "Cache-Control": "public, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; img-src 'self'",
          });
          res.end(method === "HEAD" ? undefined : png);
          return;
        }
      }

      if ((method === "GET" || method === "HEAD") && pathname.startsWith("/assets/")) {
        const rawId = pathname.slice("/assets/".length);
        let assetId: string;
        try {
          assetId = decodeURIComponent(rawId);
        } catch {
          sendJson(res, 400, { error: "Invalid asset ID encoding" });
          return;
        }
        if (!assetId || assetId.includes("/") || assetId.includes("\\") || assetId.includes("..")) {
          sendJson(res, 400, { error: "Invalid asset ID" });
          return;
        }

        let asset: ReturnType<FieldStore["getAsset"]>;
        try {
          asset = store.getAsset(assetId);
        } catch {
          sendJson(res, 404, { error: "Asset not found" });
          return;
        }

        const total = asset.sizeBytes;
        const rangeHeader = req.headers.range;
        const isPdf = asset.mimeType === "application/pdf";
        const safeFilename = asset.name.replace(/"/g, "");
        const commonHeaders: Record<string, string | number> = {
          "Content-Type": asset.mimeType,
          "Accept-Ranges": "bytes",
          "Cache-Control": "public, max-age=31536000, immutable",
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": isPdf
            ? "frame-ancestors 'self'"
            : "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'",
          ...(isPdf
            ? { "Content-Disposition": `inline; filename="${safeFilename}"` }
            : asset.mimeType === "text/html"
              ? { "Content-Disposition": `attachment; filename="${safeFilename}"` }
              : {}),
        };

        if (rangeHeader && total > 0) {
          const parsed = parseByteRange(rangeHeader, total);
          if (parsed === "invalid") {
            res.writeHead(416, {
              ...commonHeaders,
              "Content-Range": `bytes */${total}`,
            });
            res.end();
            return;
          }
          const { start, end } = parsed;
          const chunk = asset.buffer.subarray(start, end + 1);
          res.writeHead(206, {
            ...commonHeaders,
            "Content-Range": `bytes ${start}-${end}/${total}`,
            "Content-Length": chunk.byteLength,
          });
          res.end(method === "HEAD" ? undefined : chunk);
          return;
        }

        res.writeHead(200, {
          ...commonHeaders,
          "Content-Length": total,
        });
        res.end(method === "HEAD" ? undefined : asset.buffer);
        return;
      }

      if (pathname === "/api/cloud" || pathname.startsWith("/api/cloud/")) {
        await handleCloudDoor(req, res, pathname, urlObj, store, opts.dataDir);
        return;
      }

      if (method === "POST" && pathname === "/api/sync") {
        const body = await readJsonBody(req);
        const fieldName = typeof body.field === "string" && body.field ? body.field : "main";
        const action = typeof body.action === "string" ? body.action : "sync";
        touchWebPresence(fieldName, `web:${action}`);
        if (action !== "get") {
          suppressFieldWatchUntilMs = Date.now() + 180;
        }
        const result = await handleAppSync(store, body as unknown as AppSyncRequest, {
          cwd,
          supervisor,
          onFieldChanged: action === "report_heights" ? undefined : broadcastUpdate,
        });
        sendJson(res, 200, { structuredContent: result });
        return;
      }

      if (method === "POST" && pathname === "/api/adopt") {
        const body = await readJsonBody(req);
        const fieldName = typeof body.field === "string" && body.field ? body.field : "main";
        touchWebPresence(fieldName, "web:adopt");
        const { snapshot, report } = await handleAppAdopt(
          store,
          body as unknown as AppAdoptRequest,
          cwd,
          broadcastUpdate,
          supervisor,
        );
        const structuredContent = report ? { ...snapshot, snapshot, report } : snapshot;
        sendJson(res, 200, { structuredContent, ...structuredContent });
        return;
      }

      if (method === "POST" && pathname === "/api/run") {
        const body = await readJsonBody(req);
        const fieldName = typeof body.field === "string" && body.field ? body.field : "main";
        const targetId = typeof body.targetId === "string" ? body.targetId : undefined;
        touchWebPresence(fieldName, "web:run");
        const report = await store.run(fieldName, { targetId, cwd });
        const readyAgentIds = report.pendingAgentSteps.map((s) => s.cardId);
        if (readyAgentIds.length > 0) {
          await store.reactToChange(fieldName, {
            changedCardIds: readyAgentIds,
            origin: "manual",
            cwd,
            supervisor,
          });
        }
        broadcastUpdate(fieldName);
        const snapshot = enrichWithRuntime(store, fieldName, supervisor);
        const structuredContent = { ...snapshot, snapshot, report };
        sendJson(res, 200, { structuredContent, ...structuredContent });
        return;
      }

      if (method === "POST" && pathname === "/api/upload") {
        const body = await readJsonBody(req);
        const fieldName = typeof body.field === "string" && body.field ? body.field : "main";
        const filename = typeof body.filename === "string" ? body.filename : "";
        const mimeType = typeof body.mimeType === "string" ? body.mimeType : "application/octet-stream";
        const base64Data = typeof body.base64Data === "string" ? body.base64Data : "";
        if (!filename || !base64Data) {
          sendJson(res, 400, { error: "upload requires filename and base64Data" });
          return;
        }
        touchWebPresence(fieldName, "web:upload");
        const buffer = Buffer.from(base64Data, "base64");
        if (body.backdrop === true) {
          const asset = store.uploadBackdrop(fieldName, {
            filename,
            mimeType,
            buffer,
            fit: BACKDROP_FITS.find((f) => f === body.fit),
          });
          broadcastUpdate(fieldName);
          const snapshot = enrichWithRuntime(store, fieldName, supervisor);
          const structuredContent = { ...snapshot, asset };
          sendJson(res, 200, { structuredContent, ...structuredContent });
          return;
        }
        const { card, asset } = store.uploadAsset(fieldName, {
          filename,
          mimeType,
          buffer,
          cardId: typeof body.cardId === "string" ? body.cardId : undefined,
          text: typeof body.text === "string" ? body.text : undefined,
          transcript: typeof body.transcript === "string" ? body.transcript : undefined,
          waveform: Array.isArray(body.waveform)
            ? body.waveform.filter((n): n is number => typeof n === "number")
            : undefined,
          durationSec: typeof body.durationSec === "number" ? body.durationSec : undefined,
          x: typeof body.x === "number" ? body.x : undefined,
          y: typeof body.y === "number" ? body.y : undefined,
          author: "user",
        });
        broadcastUpdate(fieldName);
        const snapshot = enrichWithRuntime(store, fieldName, supervisor);
        const structuredContent = { ...snapshot, card, asset };
        sendJson(res, 200, { structuredContent, ...structuredContent });
        return;
      }

      if (method === "POST" && pathname === "/api/unfurl") {
        const body = await readJsonBody(req);
        const fieldName = typeof body.field === "string" && body.field ? body.field : "main";
        const url = typeof body.url === "string" ? body.url.trim() : "";
        if (!url) {
          sendJson(res, 400, { error: "unfurl requires url" });
          return;
        }
        touchWebPresence(fieldName, "web:unfurl");
        const { card, unfurl } = await store.addLink(fieldName, {
          url,
          cardId: typeof body.cardId === "string" ? body.cardId : undefined,
          note: typeof body.note === "string" ? body.note : undefined,
          x: typeof body.x === "number" ? body.x : undefined,
          y: typeof body.y === "number" ? body.y : undefined,
          author: "user",
        });
        broadcastUpdate(fieldName);
        const snapshot = enrichWithRuntime(store, fieldName, supervisor);
        const structuredContent = { ...snapshot, card, unfurl };
        sendJson(res, 200, { structuredContent, ...structuredContent });
        return;
      }

      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      sendJson(res, 400, { error: message });
    }
  });

  const VOICE_CMDS = new Set(["reset", "vad", "config", "speak", "cancel"]);
  const writeWsFrame = (sock: net.Socket, opcode: number, payload: Buffer) => {
    if (sock.destroyed || !sock.writable) return;
    const len = payload.length;
    let header: Buffer;
    if (len < 126) {
      header = Buffer.alloc(2);
      header[0] = 0x80 | opcode;
      header[1] = len;
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | opcode;
      header[1] = 126;
      header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | opcode;
      header[1] = 127;
      header.writeBigUInt64BE(BigInt(len), 2);
    }
    sock.write(Buffer.concat([header, payload]));
  };
  const closeWs = (sock: net.Socket, code = 1000, reason = "") => {
    try {
      const rBuf = Buffer.from(reason.slice(0, 120), "utf8");
      const body = Buffer.alloc(2 + rBuf.length);
      body.writeUInt16BE(code, 0);
      rBuf.copy(body, 2);
      writeWsFrame(sock, 0x8, body);
    } catch {}
    try { sock.end(); } catch {}
  };

  server.on("upgrade", (req, socket, head) => {
    const netSock = socket as net.Socket;
    const reqUrl = new URL(req.url ?? "/", `http://127.0.0.1:${boundPort || port}`);
    const origin = String(req.headers.origin ?? "").toLowerCase();
    const own = ownHosts(boundPort || port);
    const originOk = !origin || [...own].some((h) => origin === `http://${h}`);
    const wsKey = req.headers["sec-websocket-key"];
    if (
      reqUrl.pathname !== "/api/voice/room" ||
      !hostIsOwn(req, boundPort || port) ||
      !originOk ||
      typeof wsKey !== "string" ||
      !wsKey
    ) {
      netSock.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      netSock.destroy();
      return;
    }
    const accept = createHash("sha1")
      .update(`${wsKey}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest("base64");
    netSock.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    if (speech.status().phase !== "ready") {
      closeWs(netSock, 1013, "Voice service is not ready yet");
      return;
    }
    const conv = (reqUrl.searchParams.get("conv") || "chat:main").slice(0, 160);
    const roomId = `p2-local-${createHash("sha256").update(conv).digest("hex").slice(0, 32)}`;
    voiceSockets.add(netSock);
    let upstream: ReturnType<typeof speech.openRoomUpstream> | null = null;
    const endBoth = (code = 1000, reason = "") => {
      voiceSockets.delete(netSock);
      try { upstream?.close(code, reason); } catch {}
      upstream = null;
      closeWs(netSock, code, reason);
    };
    try {
      upstream = speech.openRoomUpstream({
        roomId,
        conv,
        userId: "local",
        userName: "You",
        onText: (json) => writeWsFrame(netSock, 0x1, Buffer.from(json, "utf8")),
        onBinary: (buf) => writeWsFrame(netSock, 0x2, Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength)),
        onClose: (code, reason) => endBoth(code === 1005 || code === 1006 ? 1000 : code, reason),
      });
    } catch (e) {
      endBoth(1013, e instanceof Error ? e.message : "Voice service unavailable");
      return;
    }
    let buf: Buffer = head.length ? Buffer.from(head) : Buffer.alloc(0);
    let fragOp = 0;
    let fragChunks: Buffer[] = [];
    const pumpFrames = () => {
      while (buf.length >= 2) {
        const b0 = buf[0]!;
        const b1 = buf[1]!;
        const fin = Boolean(b0 & 0x80);
        const op = b0 & 0x0f;
        const masked = Boolean(b1 & 0x80);
        let len = b1 & 0x7f;
        let off = 2;
        if (len === 126) {
          if (buf.length < 4) return;
          len = buf.readUInt16BE(2);
          off = 4;
        } else if (len === 127) {
          if (buf.length < 10) return;
          len = Number(buf.readBigUInt64BE(2));
          off = 10;
        }
        if (len > 65_536) { endBoth(1009, "Frame too large"); return; }
        const total = off + (masked ? 4 : 0) + len;
        if (buf.length < total) return;
        const payload = Buffer.allocUnsafe(len);
        if (masked) {
          const mask = buf.subarray(off, off + 4);
          const data = buf.subarray(off + 4, total);
          for (let i = 0; i < len; i++) payload[i] = data[i]! ^ mask[i & 3]!;
        } else {
          buf.copy(payload, 0, off, total);
        }
        buf = buf.subarray(total);
        if (op === 0x8) { endBoth(1000, ""); return; }
        if (op === 0x9) { writeWsFrame(netSock, 0xa, payload); continue; }
        if (op === 0xa) continue;
        let finalOp = op;
        let finalPayload = payload;
        if (op === 0x0) {
          fragChunks.push(payload);
          if (!fin) continue;
          finalOp = fragOp;
          finalPayload = Buffer.concat(fragChunks);
          fragChunks = [];
          fragOp = 0;
        } else if (!fin) {
          fragOp = op;
          fragChunks = [payload];
          continue;
        }
        if (finalOp === 0x2) {
          upstream?.sendBinary(finalPayload);
        } else if (finalOp === 0x1) {
          const text = finalPayload.toString("utf8");
          try {
            const cmd = JSON.parse(text) as { type?: string; text?: unknown };
            if (cmd && typeof cmd.type === "string" && VOICE_CMDS.has(cmd.type)) {
              if (cmd.type !== "speak" || (typeof cmd.text === "string" && cmd.text.length <= 2000)) {
                upstream?.sendText(text);
              }
            }
          } catch {}
        }
      }
    };
    netSock.on("data", (chunk: Buffer) => {
      buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
      pumpFrames();
    });
    netSock.on("close", () => endBoth(1000, ""));
    netSock.on("error", () => endBoth(1011, ""));
    if (buf.length) pumpFrames();
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve();
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : port;
  boundPort = actualPort;
  const url = `http://127.0.0.1:${actualPort}`;

  const close = async (): Promise<void> => {
    runner.stop();
    for (const s of [...voiceSockets]) {
      try { s.destroy(); } catch {}
    }
    voiceSockets.clear();
    store.close();
    clearInterval(keepalive);
    if (fieldDebounce) clearTimeout(fieldDebounce);
    if (presenceDebounce) clearTimeout(presenceDebounce);
    for (const w of watchers) {
      try {
        w.close();
      } catch {
        // ignore
      }
    }
    for (const client of sseClients) {
      try {
        client.end();
      } catch {
        // ignore
      }
    }
    sseClients.clear();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  };

  return { port: actualPort, url, close };
}
