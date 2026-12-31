// The 3D viewer (glb-viewer.ts, ~15 KB) is in the site's page, but not in the app's page
// (dist/canvas.html, which has a size cap): there scripts/build.mjs swaps the import below for an empty
// stand-in, builds the viewer as its own classic script, and the app's server hands it over when a 3D
// Tink is first drawn (GET /glb.js, or app_get_asset "tinking:glb.js" inside an AI tool's window).
// The script is run inline, which every page that runs this one already allows.
import type { AttachmentItem } from "../types.js";
import * as bundled from "./glb-viewer.js";

export type GlbViewer = Pick<typeof bundled, "renderGlbModelSegment" | "buildTinkMascotGlb">;

/** The name the viewer's own script (dist/glb.js) gives itself on the page. */
export const GLB_GLOBAL = "__tinkGlb";

let viewer: GlbViewer | null = typeof bundled.renderGlbModelSegment === "function" ? bundled : null;
let source: (() => Promise<string>) | null = null;
let loading: Promise<GlbViewer> | null = null;

/** Where the viewer's script comes from (set by the app once it knows how it reaches its server). */
export function setGlbSource(fn: () => Promise<string>): void {
  source = fn;
}

export function loadGlbViewer(): Promise<GlbViewer> {
  if (viewer) return Promise.resolve(viewer);
  loading ??= (async () => {
    const g = globalThis as unknown as Record<string, GlbViewer | undefined>;
    if (!g[GLB_GLOBAL]) {
      if (__SITE__) {
        await new Promise<void>((resolve, reject) => {
          const s = document.createElement("script");
          s.src = "/app/glb.js";
          s.async = true;
          s.onload = () => resolve();
          s.onerror = () => reject(new Error("glb.js load failed"));
          document.head.appendChild(s);
        });
      } else {
        const code = source ? await source() : "";
        if (!code) throw new Error("no 3D viewer here");
        const s = document.createElement("script");
        s.textContent = code;
        document.head.appendChild(s);
        s.remove();
      }
    }
    const v = g[GLB_GLOBAL];
    if (!v || typeof v.renderGlbModelSegment !== "function") throw new Error("the 3D viewer did not start");
    return (viewer = v);
  })().catch((e: unknown) => {
    loading = null;
    throw e;
  });
  return loading;
}

/** A 3D Tink's model: drawn at once when the viewer is here, else a place for it until it arrives. */
export function renderGlbModelSegment(att: AttachmentItem, assetUrl: string | null, cardId?: string): HTMLElement {
  if (viewer) return viewer.renderGlbModelSegment(att, assetUrl, cardId);
  const wrap = document.createElement("div");
  wrap.className = "fw-media fw-glb-card";
  const stage = document.createElement("div");
  stage.className = "fw-glb-stage";
  const status = document.createElement("div");
  status.className = "fw-glb-status";
  status.textContent = "Loading 3D viewer…";
  stage.appendChild(status);
  wrap.appendChild(stage);
  loadGlbViewer().then(
    (v) => {
      if (wrap.isConnected) wrap.replaceWith(v.renderGlbModelSegment(att, assetUrl, cardId));
    },
    () => {
      status.textContent = `3D model · ${att.name} (the 3D view is not available here)`;
    },
  );
  return wrap;
}
