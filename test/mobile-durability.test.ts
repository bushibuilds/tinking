// iPhone Safari durability & WebKit Jetsam memory budget test (simulates Opensource Medical++):
// - 10 massive /browser cards (1400x1000) + 8 binary .STL 3D models + 17 notes = 35 heavy cards on 390x844 @3x DPR
// - Verifies WebKit CoreAnimation layer budget (<= 6.0 screens) at both arrival and zoomed-out 0.08 whole-board view
// - Verifies 0 live <iframe>s at mobile boot + strict LRU cap of 1 live <iframe> on tap
// - Verifies 0 live WebGL2 contexts at mobile rest + crisp non-blank 3D poster pixels + strict LRU cap of 1 on touch
// - Verifies O(1) selection without rebuilding heavy card DOM nodes
// - Verifies visibilitychange/pagehide parks live mobile iframes & WebGL2 contexts
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore } from "../src/engine/index.js";
import { startWebServer } from "../src/mcp/web.js";
import { needBrowser } from "./support/loud-skip.js";

const ROOT = path.resolve(import.meta.dirname, "../..");
const BROWSER = needBrowser(
  [
    process.env.TINKING_TEST_BROWSER || "",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/chromium",
    "/usr/bin/google-chrome",
  ].find((p) => p && fs.existsSync(p)),
  import.meta.url,
);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Build a valid binary STL cube (12 triangles) whose header starts with "solid Cube" (SolidWorks style). */
function makeBinaryStlCube(size = 20): Buffer {
  const s = size / 2;
  const tris: Array<[number, number, number, number, number, number, number, number, number]> = [
    [-s, -s, s, s, -s, s, s, s, s],
    [-s, -s, s, s, s, s, -s, s, s],
    [-s, -s, -s, -s, s, -s, s, s, -s],
    [-s, -s, -s, s, s, -s, s, -s, -s],
    [-s, s, -s, -s, s, s, s, s, s],
    [-s, s, -s, s, s, s, s, s, -s],
    [-s, -s, -s, s, -s, -s, s, -s, s],
    [-s, -s, -s, s, -s, s, -s, -s, s],
    [s, -s, -s, s, s, -s, s, s, s],
    [s, -s, -s, s, s, s, s, -s, s],
    [-s, -s, -s, -s, -s, s, -s, s, s],
    [-s, -s, -s, -s, s, s, -s, s, -s],
  ];
  const buf = Buffer.alloc(84 + tris.length * 50);
  buf.write("solid Cube binary CAD mesh", 0, "ascii");
  buf.writeUInt32LE(tris.length, 80);
  let off = 84;
  for (const t of tris) {
    // normal left zero to exercise cross-product recomputation
    for (let i = 0; i < 9; i++) buf.writeFloatLE(t[i]!, off + 12 + i * 4);
    off += 50;
  }
  return buf;
}

async function openBrowser(profile: string): Promise<{ proc: ChildProcess; wsUrl: string }> {
  const proc = spawn(
    BROWSER!,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-webgl",
      "--ignore-gpu-blocklist",
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  const file = path.join(profile, "DevToolsActivePort");
  for (let i = 0; i < 120; i++) {
    await sleep(250);
    const lines = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n") : [];
    if (lines[1]) return { proc, wsUrl: `ws://127.0.0.1:${lines[0].trim()}${lines[1].trim()}` };
  }
  proc.kill();
  throw new Error("the browser did not open its debugging port");
}

// Same WebKit CoreAnimation layer budget model as test/phone-wall.test.ts (CONTRACT section 53)
const WEBKIT_SCREENS_EXPR = `(() => {
  const d = devicePixelRatio, W = innerWidth, H = innerHeight;
  let bytes = W * H * d * d * 4;
  for (const el of document.querySelectorAll("body *")) {
    const c = getComputedStyle(el);
    if (c.display === "none") continue;
    const layer = /transform|opacity|filter/.test(c.willChange) || c.transform.startsWith("matrix3d") || (c.backdropFilter || "none") !== "none" || /^(VIDEO|IFRAME)$/.test(el.tagName) || c.position === "fixed" ||
      (/auto|scroll/.test(c.overflowY + c.overflowX) && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)) ||
      (el.getAnimations && el.getAnimations().some((a) => a.playState === "running"));
    if (!layer) continue;
    let l = 1e9, t = 1e9, r = -1e9, b = -1e9;
    for (const x of [el, ...el.querySelectorAll("*")]) { const q = x.getBoundingClientRect(); if (q.width || q.height) { l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom); } }
    const vw = Math.max(0, Math.min(r, W) - Math.max(l, 0)), vh = Math.max(0, Math.min(b, H) - Math.max(t, 0));
    let s = 1;
    for (let x = el; x; x = x.parentElement) { const m = getComputedStyle(x).transform; if (m !== "none") { const k = new DOMMatrix(m); s *= Math.hypot(k.a, k.b); } }
    bytes += (vw / s) * (vh / s) * d * d * 4;
  }
  return +(bytes / (W * H * d * d * 4)).toFixed(2);
})()`;

describe(
  "mobile durability under Opensource Medical++ load (10 /browser + 8 .STL + 17 notes on iPhone @3x)",
  { skip: BROWSER ? false : "no Chromium-family browser found (set TINKING_TEST_BROWSER)" },
  () => {
    let tmp = "";
    let browser: ChildProcess | null = null;
    let srv: Awaited<ReturnType<typeof startWebServer>> | null = null;
    let embedSrv: http.Server | null = null;
    let embedBase = "";
    let ws: WebSocket;
    let n = 0;
    const waiting = new Map<number, (m: { result?: any; error?: { message: string } }) => void>();
    const send = (method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<any> =>
      new Promise((resolve, reject) => {
        const id = ++n;
        waiting.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result ?? {})));
        ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
      });

    before(async () => {
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-mobile-dur-"));
      embedSrv = http.createServer((req, res) => {
        if (req.url === "/blocked") {
          res.writeHead(200, { "content-type": "text/html; charset=utf-8", "x-frame-options": "DENY" });
          res.end(
            `<!doctype html><html><head><title>OpenAPS Test</title></head><body><h1>Artificial Pancreas</h1><p>Open source loop reference implementation for automated insulin dosing.</p><a href="/subpage">Read docs</a></body></html>`,
          );
          return;
        }
        if (req.url === "/subpage") {
          res.writeHead(200, { "content-type": "text/html; charset=utf-8", "x-frame-options": "DENY" });
          res.end(
            `<!doctype html><html><head><title>OpenAPS Docs</title></head><body><h1>Documentation</h1><p>Detailed closed-loop setup and sensor calibration documentation.</p></body></html>`,
          );
          return;
        }
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(`<!doctype html><html><body><h1>Page ${req.url}</h1></body></html>`);
      });
      await new Promise<void>((r) => embedSrv!.listen(0, "127.0.0.1", r));
      embedBase = `http://127.0.0.1:${(embedSrv.address() as { port: number }).port}`;

      const store = new FieldStore(tmp);
      // 10 massive /browser cards (1400x1000 each — #9 points at X-Frame-Options: DENY endpoint)
      for (let i = 0; i < 10; i++) {
        store.putCard("stress", {
          text: `/browser ${embedBase}${i === 9 ? "/blocked" : `/site-${i}`}`,
          x: (i % 5) * 1500,
          y: Math.floor(i / 5) * 1100,
          w: 1400,
          h: 1000,
        });
      }
      // 8 binary .STL 3D models (previously 8 simultaneous WebGL2 MSAA contexts + 480fps rAF loops!)
      const stlBuf = makeBinaryStlCube(24);
      for (let i = 0; i < 8; i++) {
        store.uploadAsset("stress", {
          filename: `Part_${i}.STL`,
          mimeType: "application/octet-stream",
          buffer: stlBuf,
          x: (i % 4) * 380,
          y: 2300 + Math.floor(i / 4) * 320,
        });
      }
      // 17 regular notes
      for (let i = 0; i < 17; i++) {
        store.putCard("stress", {
          text: `Clinical note ${i}`,
          x: (i % 6) * 320,
          y: 3000 + Math.floor(i / 6) * 180,
          w: 260,
          h: 110,
        });
      }

      process.env.TINKING_APP_HTML = path.join(ROOT, "dist/canvas.html");
      srv = await startWebServer({ dataDir: tmp, port: 0, cwd: tmp });
      const opened = await openBrowser(path.join(tmp, "profile"));
      browser = opened.proc;
      ws = new WebSocket(opened.wsUrl);
      await new Promise((r) => (ws.onopen = r));
      ws.onmessage = (e) => {
        const m = JSON.parse(String(e.data));
        if (m.id && waiting.has(m.id)) {
          waiting.get(m.id)!(m);
          waiting.delete(m.id);
        }
      };
    });

    after(async () => {
      try {
        await send("Browser.close");
      } catch {
        // already gone
      }
      if (browser && browser.exitCode === null) await Promise.race([new Promise((r) => browser!.once("exit", r)), sleep(3000)]);
      if (browser && browser.exitCode === null) browser.kill();
      ws?.close();
      await srv?.close();
      await new Promise<void>((r) => (embedSrv ? embedSrv.close(() => r()) : r()));
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    });

    it("enforces zero boot iframes, 1-iframe & 1-WebGL2 mobile LRU caps, non-blank 3D posters, O(1) selection, and <= 6 WebKit screens", async () => {
      const { targetId } = await send("Target.createTarget", { url: "about:blank" });
      const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
      await send("Page.enable", {}, sessionId);
      await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 3, mobile: true }, sessionId);
      await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 }, sessionId);
      await send("Emulation.setUserAgentOverride", {
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
        platform: "iPhone",
      }, sessionId);
      await send("Page.navigate", { url: `${srv!.url}/?field=stress` }, sessionId);
      const js = async <T = any>(expression: string): Promise<T> =>
        (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId)).result?.value;

      // Wait for all 35 cards & all 8 .STL posters to render
      let boot: any = null;
      for (let i = 0; i < 80; i++) {
        await sleep(200);
        boot = await js(`(() => {
          const cards = document.querySelectorAll(".field-card").length;
          const iframes = document.querySelectorAll("iframe.fw-browser-iframe").length;
          const facades = document.querySelectorAll(".fw-browser-facade").length;
          const posters = [...document.querySelectorAll(".fw-glb-poster")].filter((im) => !im.hidden && im.complete && im.naturalWidth > 0).length;
          const activeCanvases = [...document.querySelectorAll("canvas.fw-glb-canvas")].filter((c) => c.width > 1).length;
          const metas = [...document.querySelectorAll(".fw-glb-meta")].filter((m) => !m.hidden && m.textContent.includes("tris")).length;
          return { cards, iframes, facades, posters, activeCanvases, metas };
        })()`);
        if (boot && boot.cards === 35 && boot.posters === 8 && boot.metas === 8) break;
      }

      assert.equal(boot.cards, 35, "all 35 cards mounted");
      assert.equal(boot.iframes, 0, "mobile boot mounts ZERO live /browser iframes");
      assert.equal(boot.facades, 10, "all 10 /browser cards show lightweight zero-RAM facade");
      assert.equal(boot.posters, 8, "all 8 .STL cards rendered crisp 3D posters");
      assert.equal(boot.activeCanvases, 0, "mobile rest holds ZERO live WebGL2 contexts on cards");

      // Verify poster has real non-transparent rendered 3D pixels (not blank SwiftShader readback)
      const nonEmptyPixels = await js<number>(`(() => {
        const im = document.querySelector(".fw-glb-poster");
        const c = document.createElement("canvas");
        c.width = im.naturalWidth;
        c.height = im.naturalHeight;
        const ctx = c.getContext("2d");
        ctx.drawImage(im, 0, 0);
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        let opaque = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i] > 20) opaque++;
        return opaque;
      })()`);
      assert.ok(nonEmptyPixels > 500, `3D poster image must contain rendered mesh pixels (got ${nonEmptyPixels})`);

      // Zoom all the way out to 0.08 (all 35 cards visible at once) and verify WebKit CoreAnimation layer budget <= 6.0 screens!
      await js(`window.dispatchEvent(new CustomEvent("tinking:camera", { detail: { x: 20, y: 80, zoom: 0.08 } }))`);
      await sleep(250);
      const screensZoomedOut = await js<number>(WEBKIT_SCREENS_EXPR);
      assert.ok(screensZoomedOut <= 6.0, `whole-board WebKit layer budget must stay <= 6.0 screens (got ${screensZoomedOut})`);

      // Zoom IN past 100% (1.35x) on mobile: .flat MUST stay true so WebKit never promotes #world/#card-layer into giant Metal tiles!
      await js(`window.dispatchEvent(new CustomEvent("tinking:camera", { detail: { x: 20, y: 80, zoom: 1.35 } }))`);
      await sleep(250);
      const zoomedIn = await js<{ flat: boolean; screens: number }>(`({
        flat: document.getElementById("canvas-viewport").classList.contains("flat"),
        screens: (${WEBKIT_SCREENS_EXPR}),
      })`);
      assert.equal(zoomedIn.flat, true, "mobile viewport must keep .flat enabled even when zoomed in to 135%");
      assert.ok(zoomedIn.screens <= 6.0, `zoomed-in mobile WebKit layer budget must stay <= 6.0 screens (got ${zoomedIn.screens})`);

      // At mobile fitted zoom (0.35, where #card-layer.far is active), waking a /browser card MUST select it,
      // hide .fw-browser-shield, and give its live iframe pointer-events: auto!
      await js(`window.dispatchEvent(new CustomEvent("tinking:camera", { detail: { x: 20, y: 80, zoom: 0.35 } }))`);
      await sleep(200);
      const farTouch = await js<{ far: boolean; selected: boolean; liveCls: boolean; pe: string; shieldDisp: string }>(`(() => {
        const wake = document.querySelector(".fw-browser-wake-btn");
        const card = wake.closest(".field-card");
        wake.click();
        const iframe = card.querySelector("iframe.fw-browser-iframe");
        const shield = card.querySelector(".fw-browser-shield");
        const out = {
          far: document.getElementById("card-layer").classList.contains("far"),
          selected: card.classList.contains("selected"),
          liveCls: card.classList.contains("is-browser-live"),
          pe: iframe ? getComputedStyle(iframe).pointerEvents : "missing",
          shieldDisp: shield ? getComputedStyle(shield).display : "missing",
        };
        window.dispatchEvent(new Event("pagehide"));
        return out;
      })()`);
      assert.equal(farTouch.far, true, "zoom 0.35 on mobile activates #card-layer.far");
      assert.equal(farTouch.selected, true, "waking a /browser card selects it in-place");
      assert.equal(farTouch.liveCls, true, "waking a /browser card marks it .is-browser-live");
      assert.equal(farTouch.pe, "auto", "awakened mobile /browser iframe must receive touches even when #card-layer.far is active");
      assert.equal(farTouch.shieldDisp, "none", "awakened mobile /browser shield must hide immediately");

      // Frame-blocked site (X-Frame-Options: DENY) auto-upgrades into Interactive Reader with working link navigation + Back button!
      const readerTest = await js<{ hasReader: boolean; hasTitle: boolean; hasHeading: boolean; subTitle: boolean; backEnabled: boolean }>(`(async () => {
        const blockedCard = [...document.querySelectorAll(".field-card.is-browser-card")].find((el) =>
          (el.querySelector(".fw-browser-url")?.value || "").includes("/blocked")
        );
        blockedCard.querySelector(".fw-browser-wake-btn").click();
        let reader = null;
        for (let i = 0; i < 40; i++) {
          await new Promise((r) => setTimeout(r, 100));
          reader = blockedCard.querySelector(".fw-browser-reader");
          if (reader) break;
        }
        const txt1 = reader ? reader.textContent || "" : "";
        const linkBtn = reader ? [...reader.querySelectorAll(".fw-browser-reader-link")].find((b) => b.textContent.includes("Read docs")) : null;
        if (linkBtn) linkBtn.click();
        let txt2 = "";
        for (let i = 0; i < 40; i++) {
          await new Promise((r) => setTimeout(r, 100));
          const r2 = blockedCard.querySelector(".fw-browser-reader");
          if (r2 && (r2.textContent || "").includes("OpenAPS Docs")) {
            txt2 = r2.textContent || "";
            break;
          }
        }
        const backBtn = blockedCard.querySelector('.fw-browser-btn[aria-label="Back"]');
        const out = {
          hasReader: Boolean(reader),
          hasTitle: txt1.includes("OpenAPS Test"),
          hasHeading: txt1.includes("Artificial Pancreas"),
          subTitle: txt2.includes("OpenAPS Docs"),
          backEnabled: Boolean(backBtn && !backBtn.disabled),
        };
        window.dispatchEvent(new Event("pagehide"));
        return out;
      })()`);
      assert.equal(readerTest.hasReader, true, "X-Frame-Options: DENY /browser card upgrades into .fw-browser-reader");
      assert.equal(readerTest.hasTitle, true, "Interactive Reader renders extracted page title");
      assert.equal(readerTest.hasHeading, true, "Interactive Reader renders extracted heading");
      assert.equal(readerTest.subTitle, true, "Clicking a Reader link navigates /browser to the target page");
      assert.equal(readerTest.backEnabled, true, "Navigating via Reader link pushes to /browser Back history");

      // Return to whole-board view (zoom 0.08) so all /browser and .STL cards are on-screen for LRU & rotation tests
      await js(`window.dispatchEvent(new CustomEvent("tinking:camera", { detail: { x: 20, y: 80, zoom: 0.08 } }))`);
      await sleep(200);

      // Tap "Live page" on Browser #1, then Browser #2 -> strictly capped at 1 live iframe on mobile!
      // Also verify dragging across .fw-browser-facade does NOT wake an iframe, while tapping directly on .fw-browser-facade DOES!
      const browserLru = await js<{ afterDrag: number; afterDirectTap: number; after1: number; after2: number; afterPageHide: number }>(`(() => {
        const fac0 = document.querySelector(".fw-browser-facade");
        const r0 = fac0.getBoundingClientRect();
        const cx = r0.left + r0.width * 0.5, cy = r0.top + r0.height * 0.5;
        fac0.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 11, button: 0, clientX: cx, clientY: cy, bubbles: true }));
        window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 11, button: 0, clientX: cx + 40, clientY: cy + 20, bubbles: true }));
        window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 11, button: 0, clientX: cx + 40, clientY: cy + 20, bubbles: true }));
        const afterDrag = document.querySelectorAll("iframe.fw-browser-iframe").length;

        fac0.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 12, button: 0, clientX: cx, clientY: cy, bubbles: true }));
        window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 12, button: 0, clientX: cx + 2, clientY: cy + 1, bubbles: true }));
        const afterDirectTap = document.querySelectorAll("iframe.fw-browser-iframe").length;
        window.dispatchEvent(new Event("pagehide"));

        const wakes = [...document.querySelectorAll(".fw-browser-wake-btn")];
        wakes[0].click();
        const after1 = document.querySelectorAll("iframe.fw-browser-iframe").length;
        const wakes2 = [...document.querySelectorAll(".fw-browser-wake-btn")];
        wakes2[0].click();
        const after2 = document.querySelectorAll("iframe.fw-browser-iframe").length;
        window.dispatchEvent(new Event("pagehide"));
        const afterPageHide = document.querySelectorAll("iframe.fw-browser-iframe").length;
        return { afterDrag, afterDirectTap, after1, after2, afterPageHide };
      })()`);
      assert.equal(browserLru.afterDrag, 0, "dragging across a browser screenshot pans instead of waking iframe");
      assert.equal(browserLru.afterDirectTap, 1, "tapping directly on a browser screenshot replaces it with live iframe");
      assert.equal(browserLru.after1, 1, "tapping Live page wakes Browser #1");
      assert.equal(browserLru.after2, 1, "waking Browser #2 automatically parks Browser #1 (mobile cap = 1)");
      assert.equal(browserLru.afterPageHide, 0, "pagehide parks live mobile iframes to prevent iOS background Jetsam kill");

      // Cancel any overview zoom-in animation triggered by browserLru so all .STL cards are on-screen for rotation tests
      await js(`window.dispatchEvent(new CustomEvent("tinking:camera", { detail: { x: 20, y: 80, zoom: 0.08 } }))`);
      await sleep(200);

      // Touch STL #1, drag-rotate it, release, wait 2.6s for idle park -> poster MUST stay opaque & capture rotated pose!
      const glRotatePark = await js<{
        beforeOpaque: number;
        beforeHash: number;
        activeDuringDrag: number;
        activeAfterPark: number;
        posterHiddenAfterPark: boolean;
        afterOpaque: number;
        afterHash: number;
      }>(`(async () => {
        const inspectImg = (im) => {
          const c = document.createElement("canvas");
          c.width = im.naturalWidth || 1;
          c.height = im.naturalHeight || 1;
          const ctx = c.getContext("2d");
          ctx.drawImage(im, 0, 0);
          const d = ctx.getImageData(0, 0, c.width, c.height).data;
          let opaque = 0, hash = 2166136261;
          for (let i = 0; i < d.length; i += 4) {
            if (d[i + 3] > 20) opaque++;
            if ((i & 63) === 0) hash = Math.imul(hash ^ (d[i] + d[i + 1] + d[i + 2] + d[i + 3]), 16777619) >>> 0;
          }
          return { opaque, hash };
        };
        const stage = document.querySelector(".fw-glb-stage");
        const poster = stage.querySelector(".fw-glb-poster");
        const before = inspectImg(poster);
        stage.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 21, clientX: 100, clientY: 100, bubbles: true }));
        stage.dispatchEvent(new PointerEvent("pointermove", { pointerId: 21, clientX: 195, clientY: 145, bubbles: true }));
        await new Promise((r) => setTimeout(r, 80));
        const activeDuringDrag = [...document.querySelectorAll("canvas.fw-glb-canvas")].filter((c) => c.width > 1).length;
        stage.dispatchEvent(new PointerEvent("pointerup", { pointerId: 21, clientX: 195, clientY: 145, bubbles: true }));
        await new Promise((r) => setTimeout(r, 2600));
        const activeAfterPark = [...document.querySelectorAll("canvas.fw-glb-canvas")].filter((c) => c.width > 1).length;
        const after = inspectImg(poster);
        return {
          beforeOpaque: before.opaque,
          beforeHash: before.hash,
          activeDuringDrag,
          activeAfterPark,
          posterHiddenAfterPark: poster.hidden,
          afterOpaque: after.opaque,
          afterHash: after.hash,
        };
      })()`);
      assert.equal(glRotatePark.activeDuringDrag, 1, "touching & rotating STL wakes 1 live WebGL2 canvas");
      assert.equal(glRotatePark.activeAfterPark, 0, "STL parks WebGL2 context back to 0 after idle timeout");
      assert.equal(glRotatePark.posterHiddenAfterPark, false, "STL poster is shown again after idle park");
      assert.ok(glRotatePark.afterOpaque > 500, `STL poster must remain opaque after mobile interaction park (got ${glRotatePark.afterOpaque})`);
      assert.notEqual(glRotatePark.afterHash, glRotatePark.beforeHash, "STL parked poster must reflect the rotated camera pose");

      // Touch STL #1, then STL #2 -> strictly capped at 1 live WebGL2 context on mobile, and O(1) selection preserves DOM!
      const glLru = await js<{ after1: number; after2: number; afterPageHide: number; sameNodeOnSelect: boolean }>(`(() => {
        const stages = [...document.querySelectorAll(".fw-glb-stage")];
        const card0 = stages[0].closest(".field-card");
        stages[0].dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, clientX: 100, clientY: 100, bubbles: true }));
        stages[0].dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, clientX: 100, clientY: 100, bubbles: true }));
        const after1 = [...document.querySelectorAll("canvas.fw-glb-canvas")].filter((c) => c.width > 1).length;
        stages[1].dispatchEvent(new PointerEvent("pointerdown", { pointerId: 2, clientX: 150, clientY: 150, bubbles: true }));
        stages[1].dispatchEvent(new PointerEvent("pointerup", { pointerId: 2, clientX: 150, clientY: 150, bubbles: true }));
        const after2 = [...document.querySelectorAll("canvas.fw-glb-canvas")].filter((c) => c.width > 1).length;
        // Verify selecting card0 does NOT rebuild its DOM element
        const cardId = card0.dataset.cardId;
        const badge = card0.querySelector(".fw-glb-badge");
        badge.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 3, clientX: 100, clientY: 100, bubbles: true }));
        badge.dispatchEvent(new PointerEvent("pointerup", { pointerId: 3, clientX: 100, clientY: 100, bubbles: true }));
        const sameNodeOnSelect = document.querySelector('[data-card-id="' + cardId + '"]') === card0;
        window.dispatchEvent(new Event("pagehide"));
        const afterPageHide = [...document.querySelectorAll("canvas.fw-glb-canvas")].filter((c) => c.width > 1).length;
        return { after1, after2, afterPageHide, sameNodeOnSelect };
      })()`);
      assert.equal(glLru.after1, 1, "touching STL #1 wakes 1 live WebGL2 context");
      assert.equal(glLru.after2, 1, "touching STL #2 parks STL #1 (mobile WebGL2 cap = 1)");
      assert.equal(glLru.sameNodeOnSelect, true, "selecting a 3D Tink updates classes in-place without rebuilding DOM");
      assert.equal(glLru.afterPageHide, 0, "pagehide parks live mobile WebGL2 contexts");

      await send("Target.closeTarget", { targetId });
    });
  },
);
