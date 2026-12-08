import { execFile } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { promisify } from "node:util";
import type { FieldStore } from "../engine/index.js";

const execFileAsync = promisify(execFile);

export interface PdfRenderedPageMeta {
  page: number;
  width: number;
  height: number;
  file: string;
  text: string;
}

export interface PdfPreviewManifest {
  assetId: string;
  pageCount: number;
  renderedCount: number;
  pages: PdfRenderedPageMeta[];
}

const MAX_RENDER_PAGES = 36;

const SWIFT_PDF_RENDER_SOURCE = `import Foundation
import PDFKit
import AppKit

guard CommandLine.arguments.count >= 3 else {
  fputs("Usage: tk-pdf-preview <pdfPath> <outDir>\\n", stderr)
  exit(1)
}
let pdfPath = CommandLine.arguments[1]
let outDir = CommandLine.arguments[2]
guard let doc = PDFDocument(url: URL(fileURLWithPath: pdfPath)) else {
  fputs("Failed to open PDF\\n", stderr)
  exit(2)
}
try FileManager.default.createDirectory(atPath: outDir, withIntermediateDirectories: true)
var pages: [[String: Any]] = []
let limit = min(doc.pageCount, ${MAX_RENDER_PAGES})
for i in 0..<limit {
  guard let page = doc.page(at: i) else { continue }
  let bounds = page.bounds(for: .mediaBox)
  let targetW: CGFloat = 960
  let scale = targetW / max(bounds.width, 1)
  let targetH = max(round(bounds.height * scale), 1)
  let img = page.thumbnail(of: NSSize(width: targetW, height: targetH), for: .mediaBox)
  let file = "page-\\(i + 1).png"
  if let tiff = img.tiffRepresentation,
     let rep = NSBitmapImageRep(data: tiff),
     let png = rep.representation(using: .png, properties: [:]) {
    try png.write(to: URL(fileURLWithPath: (outDir as NSString).appendingPathComponent(file)))
  }
  pages.append([
    "page": i + 1,
    "width": Int(round(bounds.width)),
    "height": Int(round(bounds.height)),
    "file": file,
    "text": page.string ?? ""
  ])
}
let out: [String: Any] = [
  "pageCount": doc.pageCount,
  "renderedCount": pages.count,
  "pages": pages
]
let jsonData = try JSONSerialization.data(withJSONObject: out)
let manifestPath = (outDir as NSString).appendingPathComponent("manifest.json")
try jsonData.write(to: URL(fileURLWithPath: manifestPath), options: .atomic)
`;

const inFlight = new Map<string, Promise<PdfPreviewManifest | null>>();
let helperBinaryPromise: Promise<string | null> | null = null;

function sanitizeCacheKey(assetId: string): string {
  const base = path.basename(assetId).replace(/[^a-zA-Z0-9._-]/g, "_");
  if (!base || base.includes("..")) {
    throw new Error(`Invalid PDF assetId: ${assetId}`);
  }
  return base;
}

async function ensureMacPdfHelperBinary(dataDir: string): Promise<string | null> {
  if (process.platform !== "darwin") return null;
  if (helperBinaryPromise) return helperBinaryPromise;

  helperBinaryPromise = (async () => {
    try {
      const binDir = path.join(path.resolve(dataDir), ".bin");
      fs.mkdirSync(binDir, { recursive: true });
      const srcPath = path.join(binDir, "tk-pdf-preview-v1.swift");
      const binPath = path.join(binDir, "tk-pdf-preview-v1");
      if (fs.existsSync(binPath)) {
        return binPath;
      }
      fs.writeFileSync(srcPath, SWIFT_PDF_RENDER_SOURCE, "utf8");
      const tmpBin = `${binPath}.${process.pid}.tmp`;
      await execFileAsync("/usr/bin/swiftc", ["-O", srcPath, "-o", tmpBin], {
        timeout: 25_000,
      });
      fs.renameSync(tmpBin, binPath);
      return binPath;
    } catch {
      helperBinaryPromise = null;
      return null;
    }
  })();

  return helperBinaryPromise;
}

async function renderViaPdftoppm(pdfPath: string, outDir: string): Promise<boolean> {
  try {
    fs.mkdirSync(outDir, { recursive: true });
    const prefix = path.join(outDir, "page");
    await execFileAsync("pdftoppm", ["-png", "-r", "130", "-l", String(MAX_RENDER_PAGES), pdfPath, prefix], {
      timeout: 20_000,
    });
    const pngs = fs
      .readdirSync(outDir)
      .filter((f) => /^page-\d+\.png$/i.test(f))
      .sort((a, b) => {
        const na = parseInt(a.replace(/\D+/g, ""), 10) || 0;
        const nb = parseInt(b.replace(/\D+/g, ""), 10) || 0;
        return na - nb;
      });
    if (pngs.length === 0) return false;
    const pages: PdfRenderedPageMeta[] = pngs.map((f, idx) => {
      const canonical = `page-${idx + 1}.png`;
      if (f !== canonical) {
        try {
          fs.renameSync(path.join(outDir, f), path.join(outDir, canonical));
        } catch {
          // keep original if rename failed
        }
      }
      return {
        page: idx + 1,
        width: 612,
        height: 792,
        file: fs.existsSync(path.join(outDir, canonical)) ? canonical : f,
        text: "",
      };
    });
    const manifest = {
      pageCount: pages.length,
      renderedCount: pages.length,
      pages,
    };
    fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(manifest), "utf8");
    return true;
  } catch {
    return false;
  }
}

export function getPdfCacheDir(dataDir: string, assetId: string): string {
  return path.join(path.resolve(dataDir), "pdf-cache", sanitizeCacheKey(assetId));
}

export async function ensurePdfPreview(
  store: Pick<FieldStore, "getAsset">,
  assetId: string,
): Promise<PdfPreviewManifest | null> {
  const safeKey = sanitizeCacheKey(assetId);
  const existingJob = inFlight.get(safeKey);
  if (existingJob) return existingJob;

  const job = (async (): Promise<PdfPreviewManifest | null> => {
    let asset: ReturnType<FieldStore["getAsset"]>;
    try {
      asset = store.getAsset(assetId);
    } catch {
      return null;
    }
    if (asset.mimeType !== "application/pdf" && !/\.pdf$/i.test(asset.name)) {
      return null;
    }
    const dataDir = path.dirname(path.dirname(asset.filePath));

    const outDir = getPdfCacheDir(dataDir, assetId);
    const manifestPath = path.join(outDir, "manifest.json");
    if (fs.existsSync(manifestPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as Omit<
          PdfPreviewManifest,
          "assetId"
        >;
        if (Array.isArray(parsed.pages) && parsed.pages.length > 0) {
          return { assetId, ...parsed };
        }
      } catch {
        // Re-render on corrupt cache
      }
    }

    // 1. macOS native PDFKit helper (compiled once, ~40ms thereafter; crisp pages + exact per-page text)
    if (process.platform === "darwin") {
      const helperBin = await ensureMacPdfHelperBinary(dataDir);
      if (helperBin) {
        try {
          await execFileAsync(helperBin, [asset.filePath, outDir], { timeout: 20_000 });
        } catch {
          // fall through
        }
      } else {
        try {
          await execFileAsync("/usr/bin/swift", ["-e", SWIFT_PDF_RENDER_SOURCE, asset.filePath, outDir], {
            timeout: 25_000,
          });
        } catch {
          // fall through
        }
      }
    }

    // 2. Cross-platform pdftoppm fallback
    if (!fs.existsSync(manifestPath)) {
      await renderViaPdftoppm(asset.filePath, outDir);
    }

    if (!fs.existsSync(manifestPath)) {
      return null;
    }

    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as Omit<
        PdfPreviewManifest,
        "assetId"
      >;
      return { assetId, ...parsed };
    } catch {
      return null;
    }
  })().finally(() => {
    inFlight.delete(safeKey);
  });

  inFlight.set(safeKey, job);
  return job;
}

export function readPdfPageImage(
  store: Pick<FieldStore, "getAsset">,
  assetId: string,
  pageFile: string,
): Buffer | null {
  if (!/^page-\d+\.png$/.test(pageFile)) return null;
  let dataDir: string;
  try {
    dataDir = path.dirname(path.dirname(store.getAsset(assetId).filePath));
  } catch {
    return null;
  }
  const dir = getPdfCacheDir(dataDir, assetId);
  const target = path.join(dir, pageFile);
  if (!fs.existsSync(target)) return null;
  return fs.readFileSync(target);
}
