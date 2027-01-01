/**
 * Lazy-loaded client-side PDF page rasterizer for tinking.app (`__SITE__`).
 * Bundled as its own classic script (`/app/pdf.js`) with `/app/pdf.worker.js`
 * so `index.html` carries zero PDF.js bytes until a Field actually has a PDF card.
 */
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.min.mjs";

export interface ClientPdfPage {
  page: number;
  url: string;
  width: number;
  height: number;
  text: string;
}

export interface ClientPdfPreview {
  pageCount: number;
  pages: ClientPdfPage[];
}

declare global {
  interface Window {
    __TINKING_PDF_RENDER__?: (url: string, maxPages?: number, startPage?: number) => Promise<ClientPdfPreview | null>;
  }
}

// Use the self-hosted classic worker next to /app/pdf.js (allowed by worker-src 'self' blob:).
pdfjsLib.GlobalWorkerOptions.workerSrc = "/app/pdf.worker.js";

const isMobilePdfHost = (): boolean =>
  typeof window !== "undefined" &&
  (window.matchMedia("(pointer: coarse)").matches || (navigator.maxTouchPoints > 1 && window.innerWidth <= 900));

let sharedPdfWorker: InstanceType<typeof pdfjsLib.PDFWorker> | null = null;
let activePdfJobs = 0;
let workerIdleTimer: ReturnType<typeof setTimeout> | null = null;
let renderQueue: Promise<unknown> = Promise.resolve();

function acquirePdfWorker(): InstanceType<typeof pdfjsLib.PDFWorker> | undefined {
  activePdfJobs++;
  if (workerIdleTimer !== null) {
    clearTimeout(workerIdleTimer);
    workerIdleTimer = null;
  }
  try {
    if (!sharedPdfWorker) sharedPdfWorker = new pdfjsLib.PDFWorker();
    return sharedPdfWorker;
  } catch {
    return undefined;
  }
}

function releasePdfWorker(): void {
  activePdfJobs = Math.max(0, activePdfJobs - 1);
  if (activePdfJobs > 0 || !sharedPdfWorker) return;
  if (workerIdleTimer !== null) clearTimeout(workerIdleTimer);
  workerIdleTimer = setTimeout(() => {
    workerIdleTimer = null;
    if (activePdfJobs === 0 && sharedPdfWorker) {
      const w = sharedPdfWorker;
      sharedPdfWorker = null;
      try {
        w.destroy();
      } catch {
        // ignore
      }
    }
  }, isMobilePdfHost() ? 250 : 500);
}

function canvasToObjectUrl(canvas: HTMLCanvasElement, quality = 0.86): Promise<string> {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob === "function") {
      // Pages are pre-filled opaque #ffffff, so JPEG is 5-8x smaller in compressed Blob RAM than PNG.
      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(URL.createObjectURL(blob));
          } else {
            resolve(canvas.toDataURL("image/jpeg", quality));
          }
        },
        "image/jpeg",
        quality,
      );
    } else {
      resolve(canvas.toDataURL("image/jpeg", quality));
    }
  });
}

async function fetchPdfBytes(url: string): Promise<Uint8Array | null> {
  const isSameOrigin = (() => {
    try {
      return new URL(url, window.location.href).origin === window.location.origin;
    } catch {
      return url.startsWith("/") || url.startsWith("blob:");
    }
  })();
  try {
    const res = await fetch(url, isSameOrigin ? { credentials: "include" } : { mode: "cors" });
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    if (!buf || buf.byteLength < 8) return null;
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

async function renderPdfSerialized(url: string, maxPages?: number, startPage = 1): Promise<ClientPdfPreview | null> {
  const data = await fetchPdfBytes(url);
  if (!data) return null;
  const mobile = isMobilePdfHost();
  const targetWidth = mobile ? 460 : 900;
  const maxScale = mobile ? 1.35 : 2.0;
  const quality = mobile ? 0.8 : 0.86;
  const worker = acquirePdfWorker();
  let doc: Awaited<ReturnType<typeof pdfjsLib.getDocument>["promise"]> | null = null;
  try {
    const task = pdfjsLib.getDocument({
      data,
      worker,
      isEvalSupported: false,
      useSystemFonts: true,
    });
    doc = await task.promise;
    const total = doc.numPages || 0;
    if (total <= 0) return null;
    const first = Math.max(1, Math.floor(startPage || 1));
    if (first > total) return { pageCount: total, pages: [] };
    const budget = maxPages !== undefined ? Math.max(1, Math.floor(maxPages)) : mobile ? 10 : 24;
    const last = Math.min(total, first + budget - 1);
    const pages: ClientPdfPage[] = [];

    for (let i = first; i <= last; i++) {
      const page = await doc.getPage(i);
      const vp = page.getViewport({ scale: 1 });
      const outputScale = Math.min(maxScale, Math.max(1.0, targetWidth / Math.max(1, vp.width)));

      const canvas = document.createElement("canvas");
      const cw = Math.max(1, Math.round(vp.width * outputScale));
      const ch = Math.max(1, Math.round(vp.height * outputScale));
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        page.cleanup();
        continue;
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, cw, ch);

      await page.render({
        canvasContext: ctx,
        viewport: vp,
        canvas,
        transform: outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined,
      }).promise;
      const imgUrl = await canvasToObjectUrl(canvas, quality);

      let text = "";
      try {
        const tc = await page.getTextContent();
        const parts: string[] = [];
        for (const item of tc.items as Array<{ str?: string; hasEOL?: boolean }>) {
          if (typeof item.str === "string") {
            parts.push(item.str);
            if (item.hasEOL) parts.push("\n");
          }
        }
        text = parts
          .join(" ")
          .replace(/[ \t]{2,}/g, " ")
          .replace(/[ \t]+\n/g, "\n")
          .replace(/\n[ \t]+/g, "\n")
          .replace(/\n{3,}/g, "\n\n")
          .trim();
      } catch {
        // text extraction is optional
      }

      pages.push({
        page: i,
        url: imgUrl,
        width: cw,
        height: ch,
        text,
      });

      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();
      await new Promise((r) => setTimeout(r, 0));
    }

    return pages.length > 0 ? { pageCount: total, pages } : null;
  } catch {
    return null;
  } finally {
    if (doc) {
      try {
        await doc.destroy();
      } catch {
        // ignore
      }
    }
    releasePdfWorker();
  }
}

window.__TINKING_PDF_RENDER__ = (url: string, maxPages?: number, startPage = 1): Promise<ClientPdfPreview | null> => {
  const job = renderQueue.then(
    () => renderPdfSerialized(url, maxPages, startPage),
    () => renderPdfSerialized(url, maxPages, startPage),
  );
  renderQueue = job.catch(() => null);
  return job;
};
