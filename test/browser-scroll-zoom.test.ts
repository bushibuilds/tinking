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

      await send("Target.closeTarget", { targetId });
    });
  },
);
