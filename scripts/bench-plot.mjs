import * as esbuild from "esbuild";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { performance } from "node:perf_hooks";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "docs/bench");
fs.mkdirSync(outDir, { recursive: true });

// Bundle engine + ClientSpatialIndex on-the-fly so bench-plot.mjs runs directly under Node ESM
const tmpWork = fs.mkdtempSync(path.join(os.tmpdir(), "tinking-bench-"));
const engineBundlePath = path.join(tmpWork, "engine.mjs");
const spatialIndexBundlePath = path.join(tmpWork, "spatial-index.mjs");

await Promise.all([
  esbuild.build({
    entryPoints: [path.join(root, "src/engine/index.ts")],
    bundle: true,
    format: "esm",
    platform: "node",
    target: ["node20"],
    outfile: engineBundlePath,
    // the engine reads these build constants; without them the bundle fails on load
    define: { __SITE__: "false", __SITE_ABOUT__: '"/"' },
  }),
  esbuild.build({
    entryPoints: [path.join(root, "src/ui/spatial-index.ts")],
    bundle: true,
    format: "esm",
    platform: "node",
    target: ["node20"],
    outfile: spatialIndexBundlePath,
    define: { __SITE__: "false", __SITE_ABOUT__: '"/"' },
  }),
]);

const engine = await import(pathToFileURL(engineBundlePath).href);
const { ClientSpatialIndex } = await import(pathToFileURL(spatialIndexBundlePath).href);
const { FieldStore, syncBoxMembership } = engine;

// ---------------------------------------------------------------------------
// Benchmark A: Spatial Bulk Save & Box Containment Scaling (100 .. 30,000 cards)
// ---------------------------------------------------------------------------
function makeSpatialDoc(cardCount) {
  const now = new Date().toISOString();
  const boxes = [];
  const boxCols = 5;
  for (let i = 0; i < 20; i++) {
    boxes.push({
      id: `box-${i}`,
      title: `Region ${i}`,
      x: (i % boxCols) * 1000,
      y: Math.floor(i / boxCols) * 800,
      w: 850,
      h: 650,
      color: "sky",
      locked: false,
      author: "user",
    });
  }

  const cards = new Array(cardCount);
  for (let i = 0; i < cardCount; i++) {
    const col = i % 100;
    const row = Math.floor(i / 100);
    cards[i] = {
      id: `c-${i}`,
      x: (col * 55) % 4900,
      y: (row * 40) % 3100,
      w: 240,
      h: 96,
      text: `Card #${i} [[bench]]`,
      color: "paper",
      boxId: null,
      locked: false,
      author: "user",
      adoptedHash: null,
      status: "idle",
      lastOutput: null,
      lastRunAt: null,
      createdAt: now,
      updatedAt: now,
    };
  }

  return {
    version: 1,
    name: `spatial-${cardCount}`,
    updatedAt: now,
    camera: { x: 0, y: 0, zoom: 1 },
    boxes,
    cards,
    wires: [],
  };
}

const spatialSizes = [100, 1000, 5000, 15000, 30000];
const spatialResults = [];

// Warmup JIT
{
  const warmStore = new FieldStore(path.join(tmpWork, "warm-spatial"));
  const warmDoc = makeSpatialDoc(500);
  syncBoxMembership(warmDoc);
  warmStore.save(warmDoc, false);
}

for (const n of spatialSizes) {
  const storeDir = path.join(tmpWork, `spatial-${n}`);
  const store = new FieldStore(storeDir);
  const doc = makeSpatialDoc(n);

  const t0 = performance.now();
  syncBoxMembership(doc);
  const tSync = performance.now();
  store.save(doc, false);
  const tSave = performance.now();

  const syncMs = +(tSync - t0).toFixed(2);
  const saveMs = +(tSave - tSync).toFixed(2);
  const totalMs = +(tSave - t0).toFixed(2);
  const assignedCount = doc.cards.filter((c) => c.boxId !== null).length;

  spatialResults.push({
    cards: n,
    syncMs,
    saveMs,
    totalMs,
    assignedCount,
    cardsPerSec: Math.round((n / Math.max(totalMs, 0.01)) * 1000),
  });
}

// ---------------------------------------------------------------------------
// Benchmark B: Multi-Wave Deterministic /compute + ? DAG Throughput
// 10, 100, 1,000, 10,000 records through filter | sort | group | ?
// ---------------------------------------------------------------------------
function makeRecordsCsv(recordCount) {
  const services = ["auth", "billing", "search", "ingest", "edge", "notify", "ledger", "cache"];
  const lines = new Array(recordCount + 1);
  lines[0] = "id,service,errors,latency_ms";
  for (let i = 0; i < recordCount; i++) {
    const svc = services[i % services.length];
    const errors = (i * 7) % 25;
    const latency = 20 + ((i * 31) % 480);
    lines[i + 1] = `${i},${svc},${errors},${latency}`;
  }
  return lines.join("\n");
}

const dagSizes = [10, 100, 1000, 10000];
const dagResults = [];

// Warmup JIT
{
  const warmDir = path.join(tmpWork, "warm-dag");
  const warmStore = new FieldStore(warmDir);
  warmStore.batch("w", {
    author: "user",
    cards: [
      { id: "d1", text: `/data\n${makeRecordsCsv(50)}` },
      { id: "c1", text: "/compute filter errors > 5 | sort -latency_ms | group service sum errors" },
      { id: "q1", text: "? count > 0" },
    ],
    wires: [
      { fromId: "d1", toId: "c1", kind: "flow" },
      { fromId: "c1", toId: "q1", kind: "flow" },
    ],
  });
  await warmStore.run("w", { cwd: warmDir });
}

for (const n of dagSizes) {
  const storeDir = path.join(tmpWork, `dag-${n}`);
  const store = new FieldStore(storeDir);
  const csv = makeRecordsCsv(n);
  store.batch(`dag-${n}`, {
    author: "user",
    cards: [
      { id: "d1", text: `/data\n${csv}` },
      {
        id: "c1",
        text: "/compute filter errors > 5 | sort -latency_ms | group service sum errors",
      },
      { id: "q1", text: "? count > 0" },
      { id: "yes1", text: "/compute count" },
      { id: "no1", text: "/compute calc 0" },
    ],
    wires: [
      { fromId: "d1", toId: "c1", kind: "flow" },
      { fromId: "c1", toId: "q1", kind: "flow" },
      { fromId: "q1", toId: "yes1", kind: "yes" },
      { fromId: "q1", toId: "no1", kind: "no" },
    ],
  });

  const t0 = performance.now();
  const report = await store.run(`dag-${n}`, { cwd: storeDir });
  const t1 = performance.now();
  const totalMs = +(t1 - t0).toFixed(2);

  dagResults.push({
    records: n,
    totalMs,
    waves: report.wavesExecuted,
    recordsPerSec: Math.round((n / Math.max(totalMs, 0.01)) * 1000),
    yesBranchOutput: report.outputs["yes1"],
  });
}

// ---------------------------------------------------------------------------
// Benchmark C: 50,000-Card + 50,000-Wire Infinite Canvas Spatial Index
// ---------------------------------------------------------------------------
const galaxyCount = 50_000;
const galaxyCols = Math.ceil(Math.sqrt(galaxyCount));
const galaxyNow = new Date().toISOString();
const galaxyCards = new Array(galaxyCount);
const galaxyWires = new Array(galaxyCount);
for (let i = 0; i < galaxyCount; i++) {
  galaxyCards[i] = {
    id: `g_${i}`,
    x: (i % galaxyCols) * 340,
    y: Math.floor(i / galaxyCols) * 190,
    w: 248,
    h: 98,
    text: `Galaxy #${i}`,
    color: "paper",
    boxId: null,
    locked: false,
    author: "user",
    adoptedHash: null,
    status: "idle",
    lastOutput: null,
    lastRunAt: null,
    createdAt: galaxyNow,
    updatedAt: galaxyNow,
  };
  galaxyWires[i] = {
    id: `gw_${i}`,
    fromId: `g_${i}`,
    toId: `g_${(i + 1) % galaxyCount}`,
    kind: "flow",
    label: "",
    author: "user",
    armedHash: null,
  };
}
const galaxyDoc = {
  version: 1,
  revision: 1,
  name: "galaxy50k",
  updatedAt: galaxyNow,
  camera: { x: 0, y: 0, zoom: 1 },
  boxes: [],
  cards: galaxyCards,
  wires: galaxyWires,
};
const spatialIndex = new ClientSpatialIndex();
const tIdx0 = performance.now();
spatialIndex.rebuild(galaxyDoc, new Map());
const indexRebuildMs = +(performance.now() - tIdx0).toFixed(2);

const tQ0 = performance.now();
for (let f = 0; f < 120; f++) {
  const minX = f * 480;
  const minY = (f % 20) * 320;
  spatialIndex.queryViewport(minX, minY, minX + 1440, minY + 900);
}
const avgViewportQueryMs = +((performance.now() - tQ0) / 120).toFixed(4);

const dragTarget = spatialIndex.cardById.get("g_25000");
const tD0 = performance.now();
for (let f = 0; f < 120; f++) {
  dragTarget.x += 4;
  dragTarget.y += 2;
  spatialIndex.updateCardPosition(dragTarget, dragTarget.h);
  spatialIndex.wiresByNodeId.get(dragTarget.id);
}
const avgDragFrameMs = +((performance.now() - tD0) / 120).toFixed(4);

const infiniteCanvas = {
  cards: galaxyCount,
  wires: galaxyCount,
  rebuildMs: indexRebuildMs,
  avgViewportQueryMs,
  viewportQueryFps: Math.round(1000 / Math.max(avgViewportQueryMs, 0.001)),
  avgDragFrameMs,
  dragFps: Math.round(1000 / Math.max(avgDragFrameMs, 0.001)),
};

const summary = {
  generatedAt: new Date().toISOString(),
  nodeVersion: process.version,
  platform: `${process.platform}-${process.arch}`,
  spatial: spatialResults,
  dag: dagResults,
  infiniteCanvas,
};

fs.writeFileSync(path.join(outDir, "results.json"), JSON.stringify(summary, null, 2), "utf8");

// ---------------------------------------------------------------------------
// Render Publication-Grade Dark-Themed SVG Chart
// ---------------------------------------------------------------------------
function fmtNum(n) {
  return n.toLocaleString("en-US");
}

function renderSvg() {
  const W = 1280;
  const H = 640;

  // Panel A geometry (Left)
  const pA = { x: 48, y: 112, w: 576, h: 436 };
  const plotA = { x: pA.x + 68, y: pA.y + 70, w: pA.w - 96, h: pA.h - 130 };
  const maxSpatialMs = Math.max(1000, ...spatialResults.map((r) => r.totalMs * 1.15));

  const axIdx = (idx) => plotA.x + (idx / (spatialResults.length - 1)) * plotA.w;
  const ay = (ms) => plotA.y + plotA.h - (ms / maxSpatialMs) * plotA.h;

  const spatialPoints = spatialResults.map((r, i) => `${axIdx(i).toFixed(1)},${ay(r.totalMs).toFixed(1)}`).join(" ");
  const spatialArea = `${plotA.x},${plotA.y + plotA.h} ${spatialPoints} ${axIdx(spatialResults.length - 1).toFixed(1)},${plotA.y + plotA.h}`;
  const budgetY = ay(1000);
  const res30k = spatialResults[spatialResults.length - 1];

  // Panel B geometry (Right)
  const pB = { x: 656, y: 112, w: 576, h: 436 };
  const plotB = { x: pB.x + 68, y: pB.y + 62, w: pB.w - 96, h: pB.h - 122 };
  const maxDagMs = Math.max(50, ...dagResults.map((r) => r.totalMs * 1.25));
  const by = (ms) => plotB.y + plotB.h - (ms / maxDagMs) * plotB.h;

  const yTicksA = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(maxSpatialMs * t));
  const yTicksB = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(maxDagMs * t));

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#090d16"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
    <linearGradient id="cyanArea" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.02"/>
    </linearGradient>
    <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#a78bfa"/>
      <stop offset="100%" stop-color="#6366f1"/>
    </linearGradient>
    <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="3" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
  </defs>

  <style>
    .sans { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; }
    .mono { font-family: "SF Mono", ui-monospace, Menlo, Consolas, monospace; }
    .title { fill: #f8fafc; font-size: 24px; font-weight: 700; letter-spacing: -0.4px; }
    .subtitle { fill: #94a3b8; font-size: 13px; font-weight: 400; }
    .panel-title { fill: #e2e8f0; font-size: 15px; font-weight: 600; }
    .panel-sub { fill: #64748b; font-size: 11.5px; }
    .axis-label { fill: #94a3b8; font-size: 11px; }
    .val-label { fill: #f1f5f9; font-size: 11.5px; font-weight: 600; }
    .badge-text { fill: #34d399; font-size: 12px; font-weight: 700; }
    .footer { fill: #64748b; font-size: 11px; }
  </style>

  <!-- Background -->
  <rect width="${W}" height="${H}" fill="url(#bgGrad)"/>

  <!-- Header -->
  <text x="48" y="52" class="sans title">Tinking Engine — Performance &amp; Scaling Benchmarks</text>
  <text x="48" y="76" class="sans subtitle">Clean-sheet spatial containment, atomic persistence, and zero-eval multi-wave /compute + ? DAG execution</text>

  <!-- Hero Pill -->
  <rect x="752" y="30" width="480" height="48" rx="10" fill="#064e3b" fill-opacity="0.45" stroke="#10b981" stroke-opacity="0.6"/>
  <text x="992" y="51" text-anchor="middle" class="mono badge-text">30k save: ${res30k.totalMs} ms (&lt; 1,000 ms)</text>
  <text x="992" y="68" text-anchor="middle" class="mono" fill="#a7f3d0" font-size="11">50k canvas: query ${infiniteCanvas.avgViewportQueryMs}ms · drag ${infiniteCanvas.avgDragFrameMs}ms</text>

  <!-- Panel A: Spatial Bulk Save & Box Containment -->
  <rect x="${pA.x}" y="${pA.y}" width="${pA.w}" height="${pA.h}" rx="14" fill="#111827" stroke="#1e293b" stroke-width="1.2"/>
  <text x="${pA.x + 22}" y="${pA.y + 30}" class="sans panel-title">A. Spatial Bulk Save &amp; Box Containment Scaling</text>
  <text x="${pA.x + 22}" y="${pA.y + 48}" class="sans panel-sub">syncBoxMembership + atomic JSON write (20 Boxes, 100 → 30,000 Cards)</text>

  <!-- Gridlines A -->
  ${yTicksA
    .map((tick) => {
      const y = ay(tick).toFixed(1);
      return `<line x1="${plotA.x}" y1="${y}" x2="${plotA.x + plotA.w}" y2="${y}" stroke="#1e293b" stroke-width="1"/>
  <text x="${plotA.x - 10}" y="${(+y + 4).toFixed(1)}" text-anchor="end" class="mono axis-label">${tick}ms</text>`;
    })
    .join("\n  ")}

  <!-- 1,000 ms Budget Line -->
  <line x1="${plotA.x}" y1="${budgetY.toFixed(1)}" x2="${plotA.x + plotA.w}" y2="${budgetY.toFixed(1)}" stroke="#f59e0b" stroke-width="1.5" stroke-dasharray="6 5"/>
  <text x="${(plotA.x + plotA.w - 4).toFixed(1)}" y="${(budgetY + 16).toFixed(1)}" text-anchor="end" class="mono" fill="#fbbf24" font-size="11">1,000 ms target budget</text>

  <!-- Area & Line A -->
  <polygon points="${spatialArea}" fill="url(#cyanArea)"/>
  <polyline points="${spatialPoints}" fill="none" stroke="#38bdf8" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" filter="url(#glow)"/>

  <!-- Data points A -->
  ${spatialResults
    .map((r, i) => {
      const cx = axIdx(i).toFixed(1);
      const cy = ay(r.totalMs).toFixed(1);
      const labelY = Math.max(plotA.y + 14, +cy - 14).toFixed(1);
      const anchor = i === 0 ? "start" : i === spatialResults.length - 1 ? "end" : "middle";
      const labelX = i === 0 ? (+cx - 4).toFixed(1) : i === spatialResults.length - 1 ? (+cx + 4).toFixed(1) : cx;
      return `<circle cx="${cx}" cy="${cy}" r="5" fill="#0ea5e9" stroke="#e0f2fe" stroke-width="2"/>
  <text x="${labelX}" y="${labelY}" text-anchor="${anchor}" class="mono val-label">${r.totalMs}ms</text>
  <text x="${cx}" y="${(plotA.y + plotA.h + 22).toFixed(1)}" text-anchor="middle" class="mono axis-label">${r.cards >= 1000 ? `${r.cards / 1000}k` : r.cards}</text>`;
    })
    .join("\n  ")}

  <text x="${plotA.x + plotA.w / 2}" y="${pA.y + pA.h - 14}" text-anchor="middle" class="sans axis-label">Cards on Field (with 20 Spatial Boxes)</text>

  <!-- Panel B: Multi-Wave DAG Throughput -->
  <rect x="${pB.x}" y="${pB.y}" width="${pB.w}" height="${pB.h}" rx="14" fill="#111827" stroke="#1e293b" stroke-width="1.2"/>
  <text x="${pB.x + 22}" y="${pB.y + 30}" class="sans panel-title">B. Multi-Wave /compute + ? DAG Throughput</text>
  <text x="${pB.x + 22}" y="${pB.y + 48}" class="sans panel-sub">End-to-end FieldStore.run(): /data → filter | sort | group → ? → yes/no</text>

  <!-- Gridlines B -->
  ${yTicksB
    .map((tick) => {
      const y = by(tick).toFixed(1);
      return `<line x1="${plotB.x}" y1="${y}" x2="${plotB.x + plotB.w}" y2="${y}" stroke="#1e293b" stroke-width="1"/>
  <text x="${plotB.x - 10}" y="${(+y + 4).toFixed(1)}" text-anchor="end" class="mono axis-label">${tick}ms</text>`;
    })
    .join("\n  ")}

  <!-- Bars B -->
  ${dagResults
    .map((r, i) => {
      const slotW = plotB.w / dagResults.length;
      const barW = Math.min(72, slotW * 0.56);
      const bx = plotB.x + i * slotW + (slotW - barW) / 2;
      const topY = by(r.totalMs);
      const barH = Math.max(3, plotB.y + plotB.h - topY);
      const midX = (bx + barW / 2).toFixed(1);
      return `<rect x="${bx.toFixed(1)}" y="${topY.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="6" fill="url(#barGrad)"/>
  <text x="${midX}" y="${Math.max(plotB.y + 14, topY - 10).toFixed(1)}" text-anchor="middle" class="mono val-label">${r.totalMs}ms</text>
  <text x="${midX}" y="${(plotB.y + plotB.h + 22).toFixed(1)}" text-anchor="middle" class="mono axis-label">${fmtNum(r.records)}</text>
  <text x="${midX}" y="${(plotB.y + plotB.h + 38).toFixed(1)}" text-anchor="middle" class="mono" fill="#64748b" font-size="10">${fmtNum(r.recordsPerSec)}/s</text>`;
    })
    .join("\n  ")}

  <text x="${plotB.x + plotB.w / 2}" y="${pB.y + pB.h - 6}" text-anchor="middle" class="sans axis-label">Input Records Processed Across 4 DAG Waves</text>

  <!-- Footer -->
  <text x="48" y="${H - 26}" class="mono footer">Node ${process.version} · ${process.platform}/${process.arch} · Generated ${summary.generatedAt}</text>
  <text x="${W - 48}" y="${H - 26}" text-anchor="end" class="mono footer">docs/bench/performance.svg · Tinking v0.6.0</text>
</svg>`;

  return svg;
}

const svgPath = path.join(outDir, "performance.svg");
fs.writeFileSync(svgPath, renderSvg(), "utf8");
console.log(`Wrote ${svgPath}`);

// Attempt PNG conversion (macOS qlmanage / rsvg-convert / sips fallback)
const pngPath = path.join(outDir, "performance.png");
let pngCreated = false;

try {
  execFileSync("rsvg-convert", ["-w", "1280", "-h", "640", "-o", pngPath, svgPath], {
    stdio: "ignore",
  });
  pngCreated = fs.existsSync(pngPath);
} catch {
  // rsvg-convert not installed; try macOS qlmanage
  try {
    execFileSync("qlmanage", ["-t", "-s", "1280", "-o", outDir, svgPath], {
      stdio: "ignore",
    });
    const qlOut = path.join(outDir, "performance.svg.png");
    if (fs.existsSync(qlOut)) {
      fs.renameSync(qlOut, pngPath);
      pngCreated = true;
    }
  } catch {
    // Ignore if headless/non-macOS
  }
}

if (pngCreated) {
  console.log(`Wrote ${pngPath}`);
} else {
  console.log("PNG renderer unavailable; SVG chart generated cleanly.");
}

// Print summary table
console.log("\n=== Spatial Bulk Save & Box Containment ===");
for (const r of spatialResults) {
  console.log(
    `  ${String(r.cards).padStart(6)} cards | sync: ${String(r.syncMs).padStart(6)}ms | save: ${String(r.saveMs).padStart(6)}ms | total: ${String(r.totalMs).padStart(7)}ms | ${fmtNum(r.cardsPerSec)} cards/s`
  );
}

console.log("\n=== Multi-Wave /compute + ? DAG Throughput ===");
for (const r of dagResults) {
  console.log(
    `  ${String(r.records).padStart(6)} rows  | waves: ${r.waves} | total: ${String(r.totalMs).padStart(7)}ms | ${fmtNum(r.recordsPerSec)} rows/s`
  );
}

console.log("\n=== 50,000-Card + 50,000-Wire Infinite Canvas Spatial Index ===");
console.log(
  `  rebuild: ${infiniteCanvas.rebuildMs}ms | avg viewport query: ${infiniteCanvas.avgViewportQueryMs}ms (${fmtNum(infiniteCanvas.viewportQueryFps)} FPS) | avg drag frame: ${infiniteCanvas.avgDragFrameMs}ms (${fmtNum(infiniteCanvas.dragFps)} FPS)`
);

fs.rmSync(tmpWork, { recursive: true, force: true });
