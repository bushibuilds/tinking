// Real headless browser tests for:
// 1. /browser Tink hover-scroll & overscroll isolation (never yanks the Field) + Lock toggle
// 2. Field wheel-pan shielding (.wheel-panning disables iframe pointer-events during Field pans)
// 3. Trackpad pinch-zoom protection over fixed HUD chrome (#phone-dock, #pill-top-left)
// 4. Self-healing pinch-out escape when visualViewport.scale > 1.01 (never traps zoomed UI)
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

async function openBrowser(profile: string): Promise<{ proc: ChildProcess; wsUrl: string }> {
  const proc = spawn(
    BROWSER!,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--window-size=1280,860",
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

describe(
  "/browser Tink scrolling isolation & page pinch-zoom protection",
  { skip: BROWSER ? false : "no Chromium-family browser found (set TINKING_TEST_BROWSER)" },
  () => {
    let tmp = "";
    let browser: ChildProcess | null = null;
    let srv: Awaited<ReturnType<typeof startWebServer>> | null = null;
    let embedSrv: http.Server | null = null;
    let embedUrl = "";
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
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-browser-ux-"));
      embedSrv = http.createServer((_req, res) => {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end("<!doctype html><html><body style='height:3000px;margin:0;padding:16px'><h1>Tall Page</h1></body></html>");
      });
      await new Promise<void>((r) => embedSrv!.listen(0, "127.0.0.1", r));
      const addr = embedSrv.address() as { port: number };
      embedUrl = `http://127.0.0.1:${addr.port}/`;

      const store = new FieldStore(tmp);
      store.putCard("bux", {
        text: `/browser ${embedUrl}`,
        x: 120,
        y: 120,
        w: 520,
        h: 420,
      });
      // Build a minimal valid 3-page PDF (valid PDF 1.4 with 3 tall Letter pages)
      const pdfObj = [
        "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        "2 0 obj << /Type /Pages /Kids [3 0 R 4 0 R 5 0 R] /Count 3 >> endobj\n",
        "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >> endobj\n",
        "4 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >> endobj\n",
        "5 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >> endobj\n",
      ];
      let pdfBody = "%PDF-1.4\n";
      const offsets: number[] = [];
      for (const o of pdfObj) {
        offsets.push(Buffer.byteLength(pdfBody, "utf8"));
        pdfBody += o;
      }
      const xrefStart = Buffer.byteLength(pdfBody, "utf8");
      pdfBody += `xref\n0 ${pdfObj.length + 1}\n0000000000 65535 f \n`;
      for (const off of offsets) pdfBody += `${String(off).padStart(10, "0")} 00000 n \n`;
      pdfBody += `trailer << /Size ${pdfObj.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
      const pdfUploaded = store.uploadAsset("bux", {
        filename: "Protocol_3Pages.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from(pdfBody, "utf8"),
        x: 680,
        y: 120,
      });
      // Mark the PDF card height-resized (.user-resized-h) so we also verify single-scroller layout & pinned header
      store.putCard("bux", {
        id: pdfUploaded.card.id,
        text: pdfUploaded.card.text,
        x: 680,
        y: 120,
        w: 420,
        h: 340,
        meta: { ...(pdfUploaded.card.meta || {}), userResizedH: true },
      });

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
      fs.rmSync(tmp, { recursive: true, force: true });
    });

    it("keeps unselected /browser wheel & overscroll isolated from Field pan, shields iframe during Field wheel-pan, and locks/escapes page pinch-zoom", async () => {
      const { targetId } = await send("Target.createTarget", { url: "about:blank" });
      const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
      await send("Page.enable", {}, sessionId);
      await send("Page.navigate", { url: `${srv!.url}/?field=bux` }, sessionId);
      const js = async <T = any>(expression: string): Promise<T> =>
        (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId)).result?.value;

      // Wait for browser card & iframe to mount
      let ready = false;
      for (let i = 0; i < 60; i++) {
        await sleep(100);
        ready = await js<boolean>(`Boolean(document.querySelector(".field-card.is-browser-card .fw-browser-iframe"))`);
        if (ready) break;
      }
      assert.ok(ready, "browser card mounted");

      // 1. Desktop unselected /browser card: shield is hidden so hover-scroll hits iframe directly,
      //    and wheel events on .fw-browser-stage (including overscroll chaining) NEVER pan the Field.
      const scrollIsolation = await js<{
        selected: boolean;
        shieldDisplay: string;
        camBefore: string;
        camAfterBrowserWheel: string;
        camAfterLockWheel: string;
        lockedAttr: string | null;
      }>(`(async () => {
        const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const card = document.querySelector(".field-card.is-browser-card");
        const stage = card.querySelector(".fw-browser-stage");
        const shield = card.querySelector(".fw-browser-shield");
        const world = document.getElementById("world");
        const lockBtn = card.querySelector(".fw-browser-lock-btn");
        await raf();
        const camBefore = world.style.transform;
        stage.dispatchEvent(new WheelEvent("wheel", { deltaY: 180, bubbles: true, cancelable: true, clientX: 300, clientY: 300 }));
        await raf();
        const camAfterBrowserWheel = world.style.transform;
        lockBtn.click();
        const lockedAttr = lockBtn.getAttribute("aria-pressed");
        stage.dispatchEvent(new WheelEvent("wheel", { deltaY: 180, bubbles: true, cancelable: true, clientX: 300, clientY: 300 }));
        await raf();
        const camAfterLockWheel = world.style.transform;
        lockBtn.click();
        return {
          selected: card.classList.contains("selected"),
          shieldDisplay: getComputedStyle(shield).display,
          camBefore,
          camAfterBrowserWheel,
          camAfterLockWheel,
          lockedAttr,
        };
      })()`);

      assert.equal(scrollIsolation.selected, false, "card starts unselected");
      assert.equal(scrollIsolation.shieldDisplay, "none", "shield is hidden by default on desktop pointer so hover-scroll works on frame 1");
      assert.equal(scrollIsolation.camAfterBrowserWheel, scrollIsolation.camBefore, "wheel over unlocked /browser stage must NOT pan Field");
      assert.equal(scrollIsolation.lockedAttr, "true", "Lock button toggles aria-pressed=true");
      assert.notEqual(scrollIsolation.camAfterLockWheel, scrollIsolation.camBefore, "wheel over locked /browser card pans Field as requested");

      // 2. Active Field wheel-pan adds .wheel-panning so iframe gets pointer-events: none mid-pan, then restores auto
      const wheelPanShield = await js<{
        duringClass: boolean;
        duringPE: string;
        afterClass: boolean;
        afterPE: string;
      }>(`(async () => {
        const vp = document.getElementById("canvas-viewport");
        const iframe = document.querySelector(".fw-browser-iframe");
        vp.dispatchEvent(new WheelEvent("wheel", { deltaX: 30, deltaY: 40, bubbles: true, cancelable: true, clientX: 40, clientY: 40 }));
        const duringClass = vp.classList.contains("wheel-panning");
        const duringPE = getComputedStyle(iframe).pointerEvents;
        await new Promise((r) => setTimeout(r, 320));
        const afterClass = vp.classList.contains("wheel-panning");
        const afterPE = getComputedStyle(iframe).pointerEvents;
        return { duringClass, duringPE, afterClass, afterPE };
      })()`);
      assert.equal(wheelPanShield.duringClass, true, "Field wheel-pan adds .wheel-panning");
      assert.equal(wheelPanShield.duringPE, "none", "iframe pointer-events is none during active Field wheel-pan");
      assert.equal(wheelPanShield.afterClass, false, ".wheel-panning clears after wheel-pan settles");
      assert.equal(wheelPanShield.afterPE, "auto", "iframe pointer-events restores to auto after Field pan settles");

      // 3. Trackpad pinch (ctrlKey wheel) over HUD pills (#phone-dock / #pill-top-left) is prevented and zooms Field
      const hudPinch = await js<{
        dockPrevented: boolean;
        topPrevented: boolean;
        zoomBefore: string;
        zoomAfter: string;
        vvScale: number;
      }>(`(async () => {
        const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const zoomEl = document.getElementById("zoom-readout");
        await raf();
        const zoomBefore = zoomEl.textContent;
        const dock = document.getElementById("phone-dock") || document.getElementById("pill-bottom-right");
        const top = document.getElementById("pill-top-left");
        const ev1 = new WheelEvent("wheel", { ctrlKey: true, deltaY: -18, bubbles: true, cancelable: true, clientX: 500, clientY: 820 });
        dock.dispatchEvent(ev1);
        const ev2 = new WheelEvent("wheel", { ctrlKey: true, deltaY: -18, bubbles: true, cancelable: true, clientX: 120, clientY: 24 });
        top.dispatchEvent(ev2);
        await raf();
        return {
          dockPrevented: ev1.defaultPrevented,
          topPrevented: ev2.defaultPrevented,
          zoomBefore,
          zoomAfter: zoomEl.textContent,
          vvScale: window.visualViewport.scale,
        };
      })()`);
      assert.equal(hudPinch.dockPrevented, true, "pinch over bottom dock must be preventDefault()ed");
      assert.equal(hudPinch.topPrevented, true, "pinch over top bar must be preventDefault()ed");
      assert.notEqual(hudPinch.zoomAfter, hudPinch.zoomBefore, "pinch over HUD chrome smoothly zooms the Field");
      assert.equal(hudPinch.vvScale, 1, "visualViewport.scale stays 1");

      // 4. Self-healing pinch-out escape when visualViewport.scale > 1.01
      const escapePinch = await js<{
        pinchOutPrevented: boolean;
        pinchInPrevented: boolean;
        zoomBeforeOut: string;
        zoomAfterOut: string;
      }>(`(async () => {
        const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const vv = window.visualViewport;
        const origDesc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(vv), "scale");
        Object.defineProperty(vv, "scale", { configurable: true, get: () => 1.5 });
        try {
          const vp = document.getElementById("canvas-viewport");
          const zoomEl = document.getElementById("zoom-readout");
          await raf();
          const zoomBeforeOut = zoomEl.textContent;
          const outEv = new WheelEvent("wheel", { ctrlKey: true, deltaY: 16, bubbles: true, cancelable: true, clientX: 400, clientY: 400 });
          vp.dispatchEvent(outEv);
          await raf();
          const zoomAfterOut = zoomEl.textContent;
          const inEv = new WheelEvent("wheel", { ctrlKey: true, deltaY: -16, bubbles: true, cancelable: true, clientX: 400, clientY: 400 });
          vp.dispatchEvent(inEv);
          return {
            pinchOutPrevented: outEv.defaultPrevented,
            pinchInPrevented: inEv.defaultPrevented,
            zoomBeforeOut,
            zoomAfterOut,
          };
        } finally {
          if (origDesc) Object.defineProperty(vv, "scale", origDesc);
          else delete vv.scale;
        }
      })()`);
      assert.equal(escapePinch.pinchOutPrevented, false, "pinch-out when visualViewport.scale > 1 must NOT be preventDefault()ed so browser un-zooms");
      assert.equal(escapePinch.zoomAfterOut, escapePinch.zoomBeforeOut, "pinch-out when visualViewport is zoomed must NOT shrink Field camera.zoom");
      assert.equal(escapePinch.pinchInPrevented, true, "pinch-in when visualViewport.scale > 1 MUST still be preventDefault()ed");

      // 5. PDF viewer (.fw-pdf-viewer / .fw-pdf-pages): trackpad (0,0) touchdown + micro-jitter at scrollTop=0,
      //    boundary overscroll isolation, zoomed-out (<48%) scrolling, and .user-resized-h single-scroller layout
      let pdfReady = false;
      for (let i = 0; i < 60; i++) {
        await sleep(150);
        pdfReady = await js<boolean>(`(() => {
          const p = document.querySelector(".fw-pdf-viewer .fw-pdf-pages");
          if (!p) return false;
          // If the host lacks a PDF rasterizer, populate synthetic pages inside .fw-pdf-pages so scroll physics still test cleanly
          if (p.querySelectorAll(".fw-pdf-page-card").length === 0 && !/rendering/i.test(p.textContent || "")) {
            p.innerHTML = [1, 2, 3].map((n) => '<div class="fw-pdf-page-card" style="height:480px">Page ' + n + '</div>').join("");
          }
          return p.scrollHeight > p.clientHeight + 100;
        })()`);
        if (pdfReady) break;
      }
      assert.ok(pdfReady, "multi-page PDF viewer mounted and overflows vertically");

      const pdfScroll = await js<{
        bodyOverflowY: string;
        pagesOverflowY: string;
        scrollAfterTouchdownAndDown: number;
        camStableOnTouchdown: boolean;
        camStableAtBottomOverscroll: boolean;
        camStableAtTopOverscroll: boolean;
        zoomedOutScrollDelta: number;
        zoomedOutOverflowY: string;
      }>(`(async () => {
        const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const viewer = document.querySelector(".fw-pdf-viewer");
        const card = viewer.closest(".field-card");
        const cardBody = card.querySelector(".card-body");
        const pages = viewer.querySelector(".fw-pdf-pages");
        const world = document.getElementById("world");
        const vp = document.getElementById("canvas-viewport");
        pages.scrollTop = 0;
        await raf();
        const r = pages.getBoundingClientRect();
        const cx = Math.round(r.left + r.width / 2);
        const cy = Math.round(r.top + r.height / 2);
        const cam0 = world.style.transform;

        // Simulate macOS trackpad touchdown: (0,0) probe -> -1px fingertip jitter at scrollTop=0 -> +120px scroll down
        pages.dispatchEvent(new WheelEvent("wheel", { deltaX: 0, deltaY: 0, bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
        pages.dispatchEvent(new WheelEvent("wheel", { deltaX: 0.4, deltaY: -1, bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
        pages.dispatchEvent(new WheelEvent("wheel", { deltaX: 0, deltaY: 120, bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
        await raf();
        const scrollAfterTouchdownAndDown = pages.scrollTop;
        const camStableOnTouchdown = world.style.transform === cam0;

        // Scroll to very bottom, wait past 450ms gesture window, then overscroll downward again — Field must NOT move!
        pages.dispatchEvent(new WheelEvent("wheel", { deltaX: 0, deltaY: 5000, bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
        await new Promise((res) => setTimeout(res, 500));
        const camAtBottom = world.style.transform;
        pages.dispatchEvent(new WheelEvent("wheel", { deltaX: 0, deltaY: 220, bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
        await raf();
        const camStableAtBottomOverscroll = world.style.transform === camAtBottom;

        // Scroll back to top, wait past 450ms, then overscroll upward — Field must NOT move!
        pages.dispatchEvent(new WheelEvent("wheel", { deltaX: 0, deltaY: -5000, bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
        await new Promise((res) => setTimeout(res, 500));
        const camAtTop = world.style.transform;
        pages.dispatchEvent(new WheelEvent("wheel", { deltaX: 0, deltaY: -220, bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
        await raf();
        const camStableAtTopOverscroll = world.style.transform === camAtTop;

        // Zoom out below 48% (~40%) and verify PDF still scrolls smoothly with zoom compensation
        for (let i = 0; i < 8; i++) {
          vp.dispatchEvent(new WheelEvent("wheel", { ctrlKey: true, deltaY: 24, bubbles: true, cancelable: true, clientX: 500, clientY: 400 }));
        }
        await raf();
        pages.scrollTop = 0;
        const zoomedOutOverflowY = getComputedStyle(pages).overflowY;
        pages.dispatchEvent(new WheelEvent("wheel", { deltaX: 0, deltaY: 60, bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
        await raf();
        const zoomedOutScrollDelta = pages.scrollTop;

        return {
          bodyOverflowY: getComputedStyle(cardBody).overflowY,
          pagesOverflowY: getComputedStyle(pages).overflowY,
          scrollAfterTouchdownAndDown,
          camStableOnTouchdown,
          camStableAtBottomOverscroll,
          camStableAtTopOverscroll,
          zoomedOutScrollDelta,
          zoomedOutOverflowY,
        };
      })()`);

      assert.equal(pdfScroll.bodyOverflowY, "hidden", "height-resized PDF card-body hides outer overflow so .fw-pdf-pages is the single scroller");
      assert.equal(pdfScroll.pagesOverflowY, "auto", ".fw-pdf-pages stays overflow-y: auto");
      assert.ok(pdfScroll.scrollAfterTouchdownAndDown > 60, `PDF scrolled cleanly after (0,0) touchdown + micro-jitter (got ${pdfScroll.scrollAfterTouchdownAndDown})`);
      assert.equal(pdfScroll.camStableOnTouchdown, true, "Field camera did NOT move on PDF touchdown + scroll");
      assert.equal(pdfScroll.camStableAtBottomOverscroll, true, "Field camera did NOT yank when overscrolling bottom of PDF");
      assert.equal(pdfScroll.camStableAtTopOverscroll, true, "Field camera did NOT yank when overscrolling top of PDF");
      assert.notEqual(pdfScroll.zoomedOutOverflowY, "hidden", "PDF stays scrollable on desktop even when zoomed below 48%");
      assert.ok(pdfScroll.zoomedOutScrollDelta > 60, `PDF scrolls with zoom compensation when zoomed out (got ${pdfScroll.zoomedOutScrollDelta})`);

      await send("Target.closeTarget", { targetId });
    });
  },
);
