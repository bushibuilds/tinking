import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

export type ShotViewport = "desktop" | "mobile" | "tablet";

export interface BrowserShotSpec {
  url: string;
  vp: ShotViewport;
}

const PRIVATE_HOST_RE =
  /^(?:localhost|localhost\.localdomain|ip6-localhost|ip6-loopback|.*\.local|.*\.internal|.*\.lan|.*\.home\.arpa)$/i;

export function isPrivateIp(ip: string): boolean {
  const raw = ip.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!raw) return true;
  if (raw.startsWith("::ffff:")) return isPrivateIp(raw.slice(7));
  if (net.isIPv4(raw)) {
    const p = raw.split(".").map((x) => Number(x));
    const [a, b] = p;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b! >= 16 && b! <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b! >= 64 && b! <= 127) return true;
    if (a! >= 224) return true;
    return false;
  }
  if (net.isIPv6(raw)) {
    if (raw === "::" || raw === "::1") return true;
    const head = raw.split(":")[0] || "";
    const n = parseInt(head, 16);
    if (!Number.isFinite(n)) return true;
    // fc00::/7 (ULA), fe80::/10 (link-local), ff00::/8 (multicast)
    if ((n & 0xfe00) === 0xfc00) return true;
    if ((n & 0xffc0) === 0xfe80) return true;
    if ((n & 0xff00) === 0xff00) return true;
    return false;
  }
  return true;
}

export function isPrivateOrLocalHost(hostname: string): boolean {
  const h = (hostname || "").trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!h) return true;
  if (PRIVATE_HOST_RE.test(h)) return true;
  if (net.isIP(h)) return isPrivateIp(h);
  if (!h.includes(".")) return true;
  return false;
}

export function normalizeShotUrl(raw: string, allowLocal = false): string {
  const s = (raw || "").trim().replace(/^[<"']+|[>"']+$/g, "").trim();
  if (!s || /^(?:javascript|data|vbscript|file|blob):/i.test(s)) return "";
  let candidate = s.startsWith("//") ? `https:${s}` : s;
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?(?:[/?#]|$)/i.test(candidate)) {
      if (!allowLocal) return "";
      candidate = `http://${candidate}`;
    } else if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?(?:[/?#]|$)/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return "";
    }
  }
  try {
    const u = new URL(candidate);
    if (u.username || u.password) return "";
    if (!allowLocal) {
      if (u.protocol !== "https:") return "";
      if (isPrivateOrLocalHost(u.hostname)) return "";
      return u.toString();
    }
    if (u.protocol === "https:" || u.protocol === "http:") return u.toString();
    return "";
  } catch {
    return "";
  }
}

export function extractPublicBrowserSpec(text: string, allowLocal = false): BrowserShotSpec | null {
  const first = (text || "").trimStart().split(/\r?\n/)[0]?.trim() || "";
  const m = first.match(/^\/(?:browser|preview|site|iframe)(?:\s+\[([^\]]*)\])?(?:\s+(.*))?$/i);
  if (!m) return null;
  const opts = (m[1] || "").toLowerCase();
  const vp: ShotViewport = opts.includes("mobile") ? "mobile" : opts.includes("tablet") ? "tablet" : "desktop";
  const rest = (m[2] || "").trim();
  const secondLine = (text || "").trimStart().split(/\r?\n/)[1]?.trim() || "";
  const url = normalizeShotUrl(rest, allowLocal) || normalizeShotUrl(secondLine, allowLocal);
  return url ? { url, vp } : null;
}

export function browserShotKeyHash(url: string, vp: string): string {
  const cleanVp = vp === "mobile" || vp === "tablet" ? vp : "desktop";
  return createHash("sha256").update(`${cleanVp}|${url}`).digest("hex").slice(0, 32);
}

export async function assertSafeTargetUrl(rawUrl: string, allowLocal: boolean): Promise<string> {
  const norm = normalizeShotUrl(rawUrl, allowLocal);
  if (!norm) throw new Error("Refused browser screenshot URL");
  if (allowLocal) return norm;
  const u = new URL(norm);
  if (isPrivateOrLocalHost(u.hostname)) throw new Error("Refused private browser screenshot host");
  const addrs = await lookup(u.hostname, { all: true });
  if (!addrs.length) throw new Error("Could not resolve host");
  for (const a of addrs) {
    if (isPrivateIp(a.address)) throw new Error("Refused private resolved IP");
  }
  return norm;
}

export function findLocalChromiumBinary(): string | null {
  const envBin = process.env.TINKING_CHROME || process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH;
  if (envBin && fs.existsSync(envBin)) return envBin;
  const candidates =
    process.platform === "darwin"
      ? [
          "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
          "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
          "/Applications/Chromium.app/Contents/MacOS/Chromium",
          "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        ]
      : process.platform === "win32"
        ? [
            "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
            "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
            "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
          ]
        : [
            "/usr/bin/brave-browser",
            "/usr/bin/google-chrome",
            "/usr/bin/chromium",
            "/usr/bin/chromium-browser",
          ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

interface CdpClient {
  send(method: string, params?: Record<string, unknown>, sessionId?: string): Promise<Record<string, unknown>>;
  on(method: string, fn: (params: Record<string, unknown>, sessionId?: string) => void): () => void;
  close(): void;
}

function connectCdp(wsUrl: string): Promise<CdpClient> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let nextId = 0;
    const pending = new Map<number, { res: (v: Record<string, unknown>) => void; rej: (e: Error) => void }>();
    const listeners = new Map<string, Set<(p: Record<string, unknown>, sid?: string) => void>>();

    ws.addEventListener("open", () => {
      resolve({
        send(method, params = {}, sessionId) {
          const id = ++nextId;
          return new Promise((res, rej) => {
            pending.set(id, { res, rej });
            const payload: Record<string, unknown> = { id, method, params };
            if (sessionId) payload.sessionId = sessionId;
            try {
              ws.send(JSON.stringify(payload));
            } catch (e) {
              pending.delete(id);
              rej(e instanceof Error ? e : new Error(String(e)));
            }
          });
        },
        on(method, fn) {
          let set = listeners.get(method);
          if (!set) {
            set = new Set();
            listeners.set(method, set);
          }
          set.add(fn);
          return () => {
            set?.delete(fn);
          };
        },
        close() {
          try {
            ws.close();
          } catch {
            // ignore
          }
        },
      });
    }, { once: true });

    ws.addEventListener("error", () => reject(new Error("CDP WebSocket error")), { once: true });
    ws.addEventListener("close", () => {
      for (const { rej } of pending.values()) rej(new Error("CDP closed"));
      pending.clear();
    });
    ws.addEventListener("message", (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as {
          id?: number;
          result?: Record<string, unknown>;
          error?: { message?: string };
          method?: string;
          params?: Record<string, unknown>;
          sessionId?: string;
        };
        if (msg.id && pending.has(msg.id)) {
          const p = pending.get(msg.id)!;
          pending.delete(msg.id);
          if (msg.error) p.rej(new Error(msg.error.message || "CDP error"));
          else p.res(msg.result || {});
        } else if (msg.method) {
          const set = listeners.get(msg.method);
          if (set) {
            for (const fn of set) fn(msg.params || {}, msg.sessionId);
          }
        }
      } catch {
        // ignore malformed frame
      }
    });
  });
}

interface WarmBrowser {
  proc: ChildProcess;
  cdp: CdpClient;
  dir: string;
  allowLocal: boolean;
}

let warm: WarmBrowser | null = null;
let warmIdleTimer: ReturnType<typeof setTimeout> | null = null;
let captureChain: Promise<unknown> = Promise.resolve();
let exitHookBound = false;

function closeWarmBrowser(): void {
  if (warmIdleTimer) {
    clearTimeout(warmIdleTimer);
    warmIdleTimer = null;
  }
  const cur = warm;
  warm = null;
  if (!cur) return;
  try {
    cur.cdp.close();
  } catch {
    // ignore
  }
  try {
    cur.proc.kill("SIGKILL");
  } catch {
    // ignore
  }
  try {
    fs.rmSync(cur.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // ignore
  }
}

function bumpWarmIdle(): void {
  if (warmIdleTimer) clearTimeout(warmIdleTimer);
  warmIdleTimer = setTimeout(closeWarmBrowser, 8000);
  warmIdleTimer.unref?.();
}

async function ensureWarmBrowser(allowLocal: boolean): Promise<WarmBrowser | null> {
  if (!exitHookBound) {
    exitHookBound = true;
    process.on("exit", closeWarmBrowser);
  }
  if (warm && warm.allowLocal === allowLocal && warm.proc.exitCode === null && !warm.proc.killed) {
    bumpWarmIdle();
    return warm;
  }
  closeWarmBrowser();
  const bin = findLocalChromiumBinary();
  if (!bin) return null;

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tinking-bshot-"));
  const args = [
    "--headless=new",
    "--hide-scrollbars",
    "--mute-audio",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--disable-sync",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-default-apps",
    "--disable-popup-blocking",
    "--remote-debugging-port=0",
    `--user-data-dir=${dir}`,
  ];
  if (!allowLocal) {
    args.push(
      "--proxy-bypass-list=<-loopback>",
      "--host-resolver-rules=MAP localhost ~NOTFOUND,MAP *.local ~NOTFOUND,MAP *.internal ~NOTFOUND",
    );
  }
  args.push("about:blank");

  const proc = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
  try {
    const wsUrl = await new Promise<string>((resolve, reject) => {
      let buf = "";
      const timer = setTimeout(() => reject(new Error("Headless browser launch timeout")), 10_000);
      const onData = (chunk: Buffer) => {
        buf += chunk.toString();
        const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (m) {
          clearTimeout(timer);
          proc.stderr?.off("data", onData);
          resolve(m[1]!);
        }
      };
      proc.stderr?.on("data", onData);
      proc.once("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`Browser exited (${code})`));
      });
    });
    const cdp = await connectCdp(wsUrl);
    warm = { proc, cdp, dir, allowLocal };
    proc.once("exit", () => {
      if (warm?.proc === proc) closeWarmBrowser();
    });
    bumpWarmIdle();
    return warm;
  } catch {
    try {
      proc.kill("SIGKILL");
    } catch {
      // ignore
    }
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // ignore
    }
    return null;
  }
}

async function captureOnce(
  rawUrl: string,
  vp: ShotViewport,
  allowLocal: boolean,
  timeoutMs: number,
): Promise<Buffer | null> {
  let targetUrl: string;
  try {
    targetUrl = await assertSafeTargetUrl(rawUrl, allowLocal);
  } catch {
    return null;
  }
  const b = await ensureWarmBrowser(allowLocal);
  if (!b) return null;

  let browserContextId: string | undefined;
  let targetId: string | undefined;
  const unsubs: Array<() => void> = [];
  try {
    const ctxRes = await b.cdp.send("Target.createBrowserContext", { disposeOnDetach: true });
    browserContextId = typeof ctxRes.browserContextId === "string" ? ctxRes.browserContextId : undefined;
    const tRes = await b.cdp.send("Target.createTarget", {
      url: "about:blank",
      ...(browserContextId ? { browserContextId } : {}),
    });
    targetId = typeof tRes.targetId === "string" ? tRes.targetId : undefined;
    if (!targetId) return null;

    const aRes = await b.cdp.send("Target.attachToTarget", { targetId, flatten: true });
    const sessionId = typeof aRes.sessionId === "string" ? aRes.sessionId : undefined;
    if (!sessionId) return null;

    const send = (method: string, params: Record<string, unknown> = {}) => b.cdp.send(method, params, sessionId);
    await send("Page.enable");
    try {
      await send("Browser.setDownloadBehavior", {
        behavior: "deny",
        ...(browserContextId ? { browserContextId } : {}),
      });
    } catch {
      // optional on older builds
    }

    unsubs.push(
      b.cdp.on("Page.javascriptDialogOpening", (_p, sid) => {
        if (sid === sessionId) void send("Page.handleJavaScriptDialog", { accept: false }).catch(() => {});
      }),
    );

    const metrics =
      vp === "mobile"
        ? { width: 390, height: 844, deviceScaleFactor: 1.5, mobile: true }
        : vp === "tablet"
          ? { width: 768, height: 1024, deviceScaleFactor: 1, mobile: true }
          : { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false };
    await send("Emulation.setDeviceMetricsOverride", metrics);
    if (vp === "mobile") {
      await send("Emulation.setUserAgentOverride", {
        userAgent:
          "Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1",
      });
    }

    let loadDone!: () => void;
    const loaded = new Promise<void>((r) => {
      loadDone = r;
    });
    unsubs.push(
      b.cdp.on("Page.loadEventFired", (_p, sid) => {
        if (sid === sessionId) loadDone();
      }),
    );

    await send("Page.navigate", { url: targetUrl });
    await Promise.race([
      loaded,
      new Promise<void>((r) => setTimeout(r, Math.max(2500, timeoutMs - 1500))),
    ]);
    await new Promise<void>((r) => setTimeout(r, 750));

    const shot = await Promise.race([
      send("Page.captureScreenshot", {
        format: "jpeg",
        quality: 76,
        captureBeyondViewport: false,
        fromSurface: true,
      }),
      new Promise<Record<string, unknown>>((_res, rej) => setTimeout(() => rej(new Error("capture timeout")), 4000)),
    ]);
    const b64 = typeof shot.data === "string" ? shot.data : "";
    if (!b64) return null;
    const buf = Buffer.from(b64, "base64");
    return buf.byteLength >= 512 ? buf : null;
  } catch {
    return null;
  } finally {
    for (const u of unsubs) u();
    if (targetId) await b.cdp.send("Target.closeTarget", { targetId }).catch(() => {});
    if (browserContextId) await b.cdp.send("Target.disposeBrowserContext", { browserContextId }).catch(() => {});
    bumpWarmIdle();
  }
}

export function captureBrowserScreenshot(
  rawUrl: string,
  vp: ShotViewport = "desktop",
  opts: { allowLocal?: boolean; timeoutMs?: number } = {},
): Promise<Buffer | null> {
  const allowLocal = opts.allowLocal === true;
  const timeoutMs = opts.timeoutMs ?? 7500;
  const run = captureChain.then(
    () => captureOnce(rawUrl, vp, allowLocal, timeoutMs),
    () => captureOnce(rawUrl, vp, allowLocal, timeoutMs),
  );
  captureChain = run.catch(() => null);
  return run;
}

export interface BrowserTargetMeta {
  ok: boolean;
  url: string;
  finalUrl?: string;
  frameable: boolean;
  reason?: string;
  title?: string;
  description?: string;
  headings?: string[];
  paragraphs?: string[];
  links?: Array<{ label: string; url: string }>;
}

const metaCache = new Map<string, { at: number; data: BrowserTargetMeta }>();
const META_TTL_MS = 300_000;

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&mdash;/gi, "—")
    .replace(/&ndash;/gi, "–")
    .replace(/&hellip;/gi, "…")
    .replace(/&#(\d+);/g, (_m, n) => {
      const cp = Number(n);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hx) => {
      const cp = parseInt(hx, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    });
}

function stripTagsClean(raw: string): string {
  return decodeHtmlEntities(raw.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function detectFrameBlock(headers: Headers, allowLocal: boolean): { frameable: boolean; reason?: string } {
  const xfo = (headers.get("x-frame-options") || "").trim().toLowerCase();
  if (/\b(?:deny|sameorigin|allow-from)\b/.test(xfo)) {
    return { frameable: false, reason: "x-frame-options" };
  }
  const csp = headers.get("content-security-policy") || "";
  if (csp) {
    const re = /(?:^|[;,])\s*frame-ancestors\s+([^;,]+)/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(csp)) !== null) {
      const tokens = m[1]!
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);
      const allows = tokens.some(
        (t) =>
          t === "*" ||
          t === "https:" ||
          t === "https://*" ||
          t === "https://tinking.app" ||
          t === "tinking.app" ||
          t === "*.tinking.app" ||
          (allowLocal && (t === "http:" || t.includes("127.0.0.1") || t.includes("localhost"))),
      );
      if (!allows) return { frameable: false, reason: "csp-frame-ancestors" };
    }
  }
  return { frameable: true };
}

function extractReaderFromHtml(
  html: string,
  finalUrl: string,
  allowLocal: boolean,
): Pick<BrowserTargetMeta, "title" | "description" | "headings" | "paragraphs" | "links"> {
  const metaTags = html.match(/<meta\s+[^>]{1,600}>/gi) || [];
  let title = "";
  let description = "";
  for (const tag of metaTags) {
    const key = /\b(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase() || "";
    const content = /\bcontent\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.trim() || "";
    if (!content) continue;
    if (!title && (key === "og:title" || key === "twitter:title")) title = decodeHtmlEntities(content).slice(0, 160);
    if (!description && (key === "og:description" || key === "description" || key === "twitter:description")) {
      description = decodeHtmlEntities(content).slice(0, 320);
    }
  }
  if (!title) {
    const tm = /<title\b[^>]*>([\s\S]{1,400}?)<\/title>/i.exec(html);
    if (tm) title = stripTagsClean(tm[1]!).slice(0, 160);
  }

  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|svg|noscript|template|nav|header|footer|aside|dialog)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");
  const mainMatch = /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(cleaned) || /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(cleaned);
  const primary = mainMatch && stripTagsClean(mainMatch[1]!).length >= 160 ? mainMatch[1]! : cleaned;

  const scanSection = (src: string) => {
    const headings: string[] = [];
    const seenH = new Set<string>();
    const hRe = /<h[1-3]\b[^>]*>([\s\S]{1,800}?)<\/h[1-3]>/gi;
    let hm: RegExpExecArray | null;
    while ((hm = hRe.exec(src)) !== null && headings.length < 10) {
      const t = stripTagsClean(hm[1]!).slice(0, 140);
      if (t.length >= 3 && !seenH.has(t)) {
        seenH.add(t);
        headings.push(t);
      }
    }

    const paragraphs: string[] = [];
    const seenP = new Set<string>();
    let totalChars = 0;
    const pRe = /<(?:p|li|blockquote)\b[^>]*>([\s\S]{1,2000}?)<\/(?:p|li|blockquote)>/gi;
    let pm: RegExpExecArray | null;
    while ((pm = pRe.exec(src)) !== null && paragraphs.length < 14 && totalChars < 4000) {
      const t = stripTagsClean(pm[1]!).slice(0, 420);
      if (t.length >= 28 && !seenP.has(t)) {
        seenP.add(t);
        paragraphs.push(t);
        totalChars += t.length;
      }
    }

    const links: Array<{ label: string; url: string }> = [];
    const seenL = new Set<string>();
    const baseNoHash = finalUrl.split("#")[0];
    const aRe = /<a\b[^>]*\bhref\s*=\s*(?:"([^"]{1,600})"|'([^']{1,600})')[^>]*>([\s\S]{1,400}?)<\/a>/gi;
    let am: RegExpExecArray | null;
    while ((am = aRe.exec(src)) !== null && links.length < 16) {
      const rawHref = (am[1] || am[2] || "").trim();
      if (!rawHref || rawHref.startsWith("#") || /^(?:javascript|mailto|tel|data):/i.test(rawHref)) continue;
      let resolved = "";
      try {
        resolved = normalizeShotUrl(new URL(rawHref, finalUrl).toString(), allowLocal);
      } catch {
        continue;
      }
      if (!resolved || resolved.split("#")[0] === baseNoHash || seenL.has(resolved)) continue;
      const label = stripTagsClean(am[3]!).slice(0, 90);
      if (label.length < 2) continue;
      seenL.add(resolved);
      links.push({ label, url: resolved });
    }
    return { headings, paragraphs, links };
  };

  let extracted = scanSection(primary);
  if (primary !== cleaned && extracted.paragraphs.length < 2 && extracted.links.length < 2) {
    extracted = scanSection(cleaned);
  }
  const { headings, paragraphs, links } = extracted;

  return {
    ...(title ? { title } : {}),
    ...(description ? { description } : {}),
    headings,
    paragraphs,
    links,
  };
}

export async function inspectBrowserTargetMeta(
  rawUrl: string,
  opts: { allowLocal?: boolean; timeoutMs?: number; forceReader?: boolean } = {},
): Promise<BrowserTargetMeta> {
  const allowLocal = opts.allowLocal === true;
  const timeoutMs = opts.timeoutMs ?? 3500;
  const forceReader = opts.forceReader === true;
  let targetUrl = "";
  try {
    targetUrl = await assertSafeTargetUrl(rawUrl, allowLocal);
  } catch {
    return { ok: false, url: rawUrl, frameable: true };
  }
  const uObj = new URL(targetUrl);
  const isLocal = isPrivateOrLocalHost(uObj.hostname);
  const cacheKey = `${targetUrl}|${forceReader ? 1 : 0}`;
  if (!isLocal) {
    const hit = metaCache.get(cacheKey);
    if (hit && Date.now() - hit.at < META_TTL_MS) return hit.data;
  }

  try {
    const res = await fetch(targetUrl, {
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
        "user-agent": "TinkingPreview/1.0 (+https://tinking.app)",
      },
    });
    const finalUrl = await assertSafeTargetUrl(res.url || targetUrl, allowLocal).catch(() => "");
    if (!finalUrl) return { ok: false, url: targetUrl, frameable: true };

    const fb = detectFrameBlock(res.headers, allowLocal);
    const out: BrowserTargetMeta = {
      ok: true,
      url: targetUrl,
      finalUrl,
      frameable: fb.frameable,
      ...(fb.reason ? { reason: fb.reason } : {}),
    };
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if ((!fb.frameable || forceReader) && (ct.includes("text/html") || ct.includes("application/xhtml"))) {
      const reader = res.body?.getReader();
      if (reader) {
        const chunks: Uint8Array[] = [];
        let total = 0;
        while (total < 262_144) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          total += value.byteLength;
        }
        void reader.cancel().catch(() => {});
        const buf = new Uint8Array(total);
        let off = 0;
        for (const c of chunks) {
          buf.set(c, off);
          off += c.byteLength;
        }
        const html = new TextDecoder("utf-8", { fatal: false }).decode(buf);
        Object.assign(out, extractReaderFromHtml(html, finalUrl, allowLocal));
      }
    } else {
      void res.body?.cancel().catch(() => {});
    }
    if (!isLocal) {
      metaCache.set(cacheKey, { at: Date.now(), data: out });
      if (metaCache.size > 96) {
        const oldest = metaCache.keys().next().value;
        if (oldest) metaCache.delete(oldest);
      }
    }
    return out;
  } catch {
    return { ok: false, url: targetUrl, frameable: true };
  }
}
