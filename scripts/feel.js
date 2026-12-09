(async () => {
  const vp = document.getElementById("canvas-viewport"), world = document.getElementById("world");
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), frame = () => new Promise((r) => requestAnimationFrame(r));
  const zoomNow = () => new DOMMatrix(getComputedStyle(world).transform).a;
  const wheel = (dx, dy, zoom) => vp.dispatchEvent(new WheelEvent("wheel", { deltaX: dx, deltaY: dy, ctrlKey: !!zoom, clientX: innerWidth / 2, clientY: innerHeight / 2, bubbles: true, cancelable: true }));
  let script = 0; const raf0 = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf0((t) => { const a = performance.now(); try { cb(t); } finally { script += performance.now() - a; } });
  const zoomTo = async (z) => { for (let i = 0; i < 200 && Math.abs(Math.log(zoomNow() / z)) > 0.03; i++) { wheel(0, zoomNow() > z ? 2 : -2, true); await frame(); } await sleep(500); };
  const run = async (name, n, step) => {
    await sleep(400); const d = []; let last = await frame(); const t0 = performance.now(); let busy = 0; script = 0;
    for (let i = 0; i < n; i++) { const a = performance.now(); step(i); busy += performance.now() - a; const t = await frame(); d.push(t - last); last = t; }
    const secs = (performance.now() - t0) / 1000; d.sort((a, b) => a - b);
    window.__last = name; return { name, fps: Math.round(n / secs), p50: +d[n >> 1].toFixed(1), p95: +d[Math.floor(n * 0.95)].toFixed(1), max: Math.round(d[n - 1]), slow: d.filter((x) => x > 20).length, handlerMs: +(busy / n).toFixed(2), rafScriptMs: +(script / n).toFixed(2), cards: document.querySelectorAll("#card-layer [data-card-id]").length, zoom: +zoomNow().toFixed(2) };
  };
  const out = [];
  [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Fit")?.click(); await sleep(1200);
  for (let i = 0; i < 300 && Math.abs(Math.log(zoomNow() / 0.8)) > 0.03; i++) { wheel(0, zoomNow() > 0.8 ? 2 : -2, true); await frame(); } await sleep(800);
  if (window.__only) {
    out.push(await run("zoom 0.8-1.6", 120, (i) => wheel(0, i % 40 < 20 ? -3 : 3, true)));
    out.push(await run("zoom 0.8-0.4", 120, (i) => wheel(0, i % 40 < 20 ? 3 : -3, true)));
  } else {
  out.push(await run("idle", 120, () => {}));
  out.push(await run("pan", 240, (i) => wheel(i % 120 < 60 ? 16 : -16, i % 80 < 40 ? 24 : -24)));
  out.push(await run("zoom 0.8-1.6", 160, (i) => wheel(0, i % 40 < 20 ? -3 : 3, true)));
  out.push(await run("zoom 0.8-0.4", 160, (i) => wheel(0, i % 40 < 20 ? 3 : -3, true)));
  }
  await zoomTo(0.4);
  out.push(await run("zoom 0.4-0.13", 160, (i) => wheel(0, i % 40 < 20 ? 5 : -5, true)));
  if (window.__only) { window.__bench = JSON.stringify(out); return; }
  await zoomTo(0.8);
  const el = [...document.querySelectorAll("#card-layer [data-card-id]")].find((e) => { const r = e.getBoundingClientRect(); return r.left > 120 && r.top > 140 && r.right < innerWidth - 200 && r.bottom < innerHeight - 100; });
  if (el) {
    const r = el.getBoundingClientRect(), x = r.left + 30, y = r.top + 10, pe = (type, px, py, buttons) => (document.elementFromPoint(x, y) || el).dispatchEvent(new PointerEvent(type, { clientX: px, clientY: py, pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0, buttons, bubbles: true, cancelable: true }));
    try { pe("pointerdown", x, y, 1); } catch (e) {}
    out.push(await run("drag", 180, (i) => { try { window.dispatchEvent(new PointerEvent("pointermove", { clientX: x + Math.sin(i / 12) * 200, clientY: y + Math.cos(i / 9) * 110, pointerId: 1, pointerType: "mouse", isPrimary: true, buttons: 1, bubbles: true })); vp.dispatchEvent(new PointerEvent("pointermove", { clientX: x + Math.sin(i / 12) * 200, clientY: y + Math.cos(i / 9) * 110, pointerId: 1, pointerType: "mouse", isPrimary: true, buttons: 1, bubbles: true })); } catch (e) {} }));
    try { vp.dispatchEvent(new PointerEvent("pointerup", { clientX: x, clientY: y, pointerId: 1, bubbles: true })); window.dispatchEvent(new PointerEvent("pointerup", { clientX: x, clientY: y, pointerId: 1, bubbles: true })); } catch (e) {}
  }
  window.__bench = JSON.stringify(out);
})().catch((e) => { window.__bench = JSON.stringify({ error: String(e) }); });
