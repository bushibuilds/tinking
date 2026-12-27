import type {
  Box,
  CameraState,
  Card,
  EnrichedFieldSnapshot,
  Wire,
  WireKind,
} from "../types.js";
import { isDarkBackdrop } from "../types.js";
import type { ClientSpatialIndex } from "./spatial-index.js";

interface MacroPalette {
  wireColor: Record<WireKind, string>;
  text: string;
  muted: string;
  accent: string;
  warning: string;
  badgeBg: string;
}

const LIGHT_PALETTE: MacroPalette = {
  wireColor: {
    flow: "#2563eb",
    context: "#7c3aed",
    dep: "#b45309",
    yes: "#15803d",
    no: "#dc2626",
    loop: "#0e7490",
    watch: "#be185d",
  },
  text: "#1d1d1b",
  muted: "#6b6962",
  accent: "#1d4ed8",
  warning: "#b45309",
  badgeBg: "#fffefb",
};

const DARK_PALETTE: MacroPalette = {
  wireColor: {
    flow: "#60a5fa",
    context: "#a78bfa",
    dep: "#fbbf24",
    yes: "#4ade80",
    no: "#f87171",
    loop: "#22d3ee",
    watch: "#f472b6",
  },
  text: "#f2f1ec",
  muted: "#a5a39a",
  accent: "#60a5fa",
  warning: "#fbbf24",
  badgeBg: "#262624",
};

const WIRE_KIND_KEYS: WireKind[] = ["flow", "context", "dep", "yes", "no", "loop", "watch"];

export interface MacroDrawInput {
  snapshot: EnrichedFieldSnapshot;
  spatialIndex: ClientSpatialIndex;
  camera: CameraState;
  visibleBoxes: Box[];
  visibleCards: Card[];
  visibleWires: Wire[];
  promotedCardIds: Set<string>;
  selectedWireId: string | null;
  draftWire: { x1: number; y1: number; x2: number; y2: number } | null;
}

export class MacroCanvasRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private lastW = 0;
  private lastH = 0;
  private lastDpr = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable");
    this.ctx = ctx;
  }

  public show(visible: boolean): void {
    this.canvas.style.display = visible ? "block" : "none";
  }

  private isDarkTheme(): boolean {
    const attr = document.documentElement.getAttribute("data-theme");
    if (attr === "dark") return true;
    if (attr === "light") return false;
    return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ?? false;
  }

  public draw(input: MacroDrawInput): void {
    const {
      snapshot,
      spatialIndex,
      camera,
      visibleBoxes,
      visibleCards,
      visibleWires,
      promotedCardIds,
      selectedWireId,
      draftWire,
    } = input;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = this.canvas.clientWidth || window.innerWidth;
    const cssH = this.canvas.clientHeight || window.innerHeight;
    if (cssW !== this.lastW || cssH !== this.lastH || dpr !== this.lastDpr) {
      this.canvas.width = Math.max(1, Math.round(cssW * dpr));
      this.canvas.height = Math.max(1, Math.round(cssH * dpr));
      this.lastW = cssW;
      this.lastH = cssH;
      this.lastDpr = dpr;
    }

    const ctx = this.ctx;
    const bd = snapshot.doc.backdrop?.color;
    const pal = (bd ? isDarkBackdrop(bd) : this.isDarkTheme()) ? DARK_PALETTE : LIGHT_PALETTE;
    const zoom = camera.zoom;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * camera.x, dpr * camera.y);

    // 1. Boxes: open boxes show title on the Field; collapsed boxes draw a compact card stack
    for (let i = 0; i < visibleBoxes.length; i++) {
      const b = visibleBoxes[i];
      if (b.collapsed) {
        ctx.save();
        ctx.globalAlpha = 0.16;
        ctx.fillStyle = pal.text;
        ctx.fillRect(b.x, b.y, b.w, b.h);
        ctx.globalAlpha = 0.35;
        ctx.strokeStyle = pal.text;
        ctx.lineWidth = Math.max(1 / zoom, 1.5);
        ctx.strokeRect(b.x, b.y, b.w, b.h);
        ctx.restore();
      }
      if (b.w * zoom >= (b.collapsed ? 24 : 48)) {
        ctx.fillStyle = pal.text;
        ctx.font = `600 ${Math.max(11, Math.min(18, 12 / zoom))}px system-ui, -apple-system, sans-serif`;
        const prefix = b.collapsed ? "▸ " : "";
        ctx.fillText(`${prefix}${(b.title || "Box").slice(0, 30)}`, b.x + 10, b.y + 20);
      }
    }

    // 2. Wires — Batched by WireKind (<= 7 stroke() calls total!)
    const fastStraightWires = visibleWires.length > 4000 && zoom < 0.08;
    const wiresByKind: Record<WireKind, Wire[]> = {
      flow: [],
      context: [],
      dep: [],
      yes: [],
      no: [],
      loop: [],
      watch: [],
    };
    let selectedWire: Wire | null = null;

    for (let i = 0; i < visibleWires.length; i++) {
      const w = visibleWires[i];
      if (w.id === selectedWireId) {
        selectedWire = w;
        continue;
      }
      const bucket = wiresByKind[w.kind] || wiresByKind.flow;
      bucket.push(w);
    }

    ctx.lineWidth = Math.max(1.1, Math.min(2.4, 1.8 / zoom));
    for (let k = 0; k < WIRE_KIND_KEYS.length; k++) {
      const kind = WIRE_KIND_KEYS[k];
      const list = wiresByKind[kind];
      if (list.length === 0) continue;

      ctx.beginPath();
      ctx.strokeStyle = pal.wireColor[kind];
      for (let i = 0; i < list.length; i++) {
        const curve = spatialIndex.wireCurveById.get(list[i].id);
        if (!curve) continue;
        ctx.moveTo(curve.p0.x, curve.p0.y);
        if (fastStraightWires) {
          ctx.lineTo(curve.p3.x, curve.p3.y);
        } else if (curve.routed && curve.pts) {
          for (const p of curve.pts) ctx.lineTo(p.x, p.y);
        } else {
          ctx.bezierCurveTo(
            curve.p1.x,
            curve.p1.y,
            curve.p2.x,
            curve.p2.y,
            curve.p3.x,
            curve.p3.y,
          );
        }
      }
      ctx.stroke();
    }

    // Selected wire halo + crisp arrow + badge
    if (selectedWire) {
      const curve = spatialIndex.wireCurveById.get(selectedWire.id);
      if (curve) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(curve.p0.x, curve.p0.y);
        if (curve.routed && curve.pts) for (const p of curve.pts) ctx.lineTo(p.x, p.y);
        else ctx.bezierCurveTo(curve.p1.x, curve.p1.y, curve.p2.x, curve.p2.y, curve.p3.x, curve.p3.y);
        ctx.strokeStyle = pal.accent;
        ctx.globalAlpha = 0.25;
        ctx.lineWidth = 8 / zoom;
        ctx.stroke();

        ctx.globalAlpha = 1;
        ctx.lineWidth = 2.6 / zoom;
        ctx.stroke();

        // Midpoint badge (shown only for the selected wire)
        const label = selectedWire.label ? `${selectedWire.kind} · ${selectedWire.label.slice(0, 24)}` : selectedWire.kind;
        const fs = Math.max(11, Math.min(18, 11.5 / zoom));
        ctx.font = `600 ${fs}px system-ui, -apple-system, sans-serif`;
        const bw = Math.max(54 / Math.max(0.4, zoom), ctx.measureText(label).width + 16 / zoom);
        const bh = Math.max(18 / Math.max(0.4, zoom), fs * 1.6);
        ctx.fillStyle = pal.badgeBg;
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 1.5 / zoom;
        ctx.fillRect(curve.mid.x - bw / 2, curve.mid.y - bh / 2, bw, bh);
        ctx.strokeRect(curve.mid.x - bw / 2, curve.mid.y - bh / 2, bw, bh);
        ctx.fillStyle = pal.text;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, curve.mid.x, curve.mid.y);
        ctx.restore();
      }
    }

    // Draft wire preview
    if (draftWire) {
      const dx = Math.max(40, Math.abs(draftWire.x2 - draftWire.x1) * 0.4);
      ctx.save();
      ctx.beginPath();
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 2.2 / zoom;
      ctx.moveTo(draftWire.x1, draftWire.y1);
      ctx.bezierCurveTo(
        draftWire.x1 + dx,
        draftWire.y1,
        draftWire.x2 - dx,
        draftWire.y2,
        draftWire.x2,
        draftWire.y2,
      );
      ctx.stroke();
      ctx.restore();
    }

    // 3. Cards: no wash, no frame; a faint block of ink where each Tink stands (one fill for all)
    ctx.beginPath();
    for (let i = 0; i < visibleCards.length; i++) {
      const c = visibleCards[i];
      if (promotedCardIds.has(c.id)) continue;
      const r = spatialIndex.cardRectById.get(c.id);
      ctx.rect(c.x, c.y, c.w, r ? r.h : c.h || 98);
    }
    ctx.globalAlpha = 0.1;
    ctx.fillStyle = pal.text;
    ctx.fill();
    ctx.globalAlpha = 1;

    // Medium overview titles (capped to <= 800 visible titles for < 2ms text budget)
    if (zoom >= 0.075) {
      let titlesDrawn = 0;
      const fontSize = Math.max(11, Math.min(14, 12.5));
      ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
      ctx.textBaseline = "top";

      for (let i = 0; i < visibleCards.length && titlesDrawn < 800; i++) {
        const c = visibleCards[i];
        if (promotedCardIds.has(c.id)) continue;
        if (c.w * zoom < 18) continue;

        const parsed = snapshot.parsed[c.id];
        const title = (parsed?.title || c.text.split("\n")[0] || "").slice(0, 28);
        if (!title) continue;

        ctx.fillStyle = pal.text;
        ctx.fillText(title, c.x + 10, c.y + 10, Math.max(20, c.w - 20));
        titlesDrawn++;
      }
    }

    // Freehand Field ink strokes
    const strokes = snapshot.doc.strokes;
    if (strokes && strokes.length > 0) {
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (let i = 0; i < strokes.length; i++) {
        const s = strokes[i];
        if (!s.pts || s.pts.length < 2) continue;
        const isDef = s.c === "#1e1e1c" || s.c === "#1d1d1b";
        ctx.strokeStyle = isDef ? pal.text : s.c;
        ctx.lineWidth = Math.max(1 / zoom, s.w || 4);
        ctx.beginPath();
        ctx.moveTo(s.pts[0], s.pts[1]);
        for (let j = 2; j + 1 < s.pts.length; j += 2) {
          ctx.lineTo(s.pts[j], s.pts[j + 1]);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
