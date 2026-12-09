// Measures what a page costs while nobody touches it: main-thread time and frames over a few seconds.
import { spawn } from "node:child_process"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const [url, secs = "6"] = process.argv.slice(2), port = 9333 + Math.floor(Math.random() * 500);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "perf-"));
const b = spawn("/Applications/Brave Browser.app/Contents/MacOS/Brave Browser", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, "--window-size=1440,900", "--no-first-run", "--enable-gpu", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let tabs; for (let i = 0; i < 40 && !tabs; i++) { await sleep(250); tabs = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).catch(() => null); }
  const ws = new WebSocket(tabs.find((t) => t.type === "page").webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const wait = new Map(); ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && wait.has(d.id)) { wait.get(d.id)(d.result ?? d.error); wait.delete(d.id); } };
  const cdp = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  await cdp("Performance.enable"); await cdp("Page.enable"); await cdp("Page.navigate", { url }); await sleep(7000);
  const m = async () => Object.fromEntries((await cdp("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
  const a = await m();
  const fr = await cdp("Runtime.evaluate", { awaitPromise: true, returnByValue: true, expression: `new Promise(r=>{let n=0,worst=0,last=performance.now();const t0=last;const f=(t)=>{n++;worst=Math.max(worst,t-last);last=t;t-t0<${secs}*1000?requestAnimationFrame(f):r({frames:n,worstMs:Math.round(worst),cards:document.querySelectorAll('[data-card-id]').length,canvases:document.querySelectorAll('canvas').length})};requestAnimationFrame(f)})` });
  const z = await m(), d = (k) => Math.round((z[k] - a[k]) * 1000);
  console.log(JSON.stringify({ ...fr.result.value, idleSecs: +secs, taskMs: d("TaskDuration"), scriptMs: d("ScriptDuration"), layoutMs: d("LayoutDuration"), styleMs: d("RecalcStyleDuration"), nodes: z.Nodes, heapMB: Math.round(z.JSHeapUsedSize / 1e6) }));
} finally { b.kill(); }
