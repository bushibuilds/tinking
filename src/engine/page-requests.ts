// The page's requests (app_sync, app_adopt_and_arm, app_run_ui, app_upload_asset, app_put_asset,
// app_unfurl) answered by an engine with no computer under it: the engine inside the page (site
// build) and a Field that lives in the cloud. One place, so both answer with the same code.
import { Bytes, createHash } from "./host-browser.js";
import { sanitizeFilename, storeAssetBuffer } from "./media.js";
import type { FieldStore } from "./runtime.js";
import { BACKDROP_FITS } from "../types.js";
import {
  enrichWithRuntime,
  handleAppAdopt,
  handleAppSync,
  type AppAdoptRequest,
  type AppSyncRequest,
} from "../mcp/sync.js";

const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === "number" ? v : undefined);

function b64(s: string): Bytes {
  const bin = atob(s);
  const out = new Bytes(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** The shape of a file's id: the first ten hex of its bytes' SHA-256, then its file-safe name. */
export const ASSET_ID = /^([0-9a-f]{10})-([A-Za-z0-9_-][A-Za-z0-9._-]{0,99})$/;

export interface PageRequestOptions {
  dataDir: string;
  /** restore_hello: a fresh hello Field; its id. */
  seedHello?: () => Promise<string>;
  /** app_upload_asset with no base64Data: the file's bytes, already kept elsewhere under `assetId`. */
  bytesOf?: (assetId: string) => Promise<Uint8Array | null>;
}

export async function handlePageRequest(store: FieldStore, tool: string, body: Record<string, unknown>, opts: PageRequestOptions): Promise<unknown> {
  const field = str(body.field) || "main";
  const snap = (f: string) => enrichWithRuntime(store, f);
  switch (tool) {
    case "app_sync": {
      if (body.action === "restore_hello") {
        if (!opts.seedHello) throw new Error("No hello Field here.");
        const id = await opts.seedHello();
        return { structuredContent: { ...snap(id), field: id } };
      }
      const result = await handleAppSync(store, body as unknown as AppSyncRequest, { cwd: "/" });
      return { structuredContent: result };
    }
    case "app_adopt_and_arm": {
      const { snapshot, report } = await handleAppAdopt(store, body as unknown as AppAdoptRequest, "/");
      return { structuredContent: report ? { ...snapshot, snapshot, report } : snapshot };
    }
    case "app_run_ui": {
      const report = await store.run(field, { targetId: str(body.targetId), cwd: "/" });
      const snapshot = snap(field);
      return { structuredContent: { ...snapshot, snapshot, report } };
    }
    case "app_upload_asset": {
      let buffer: Uint8Array | null = null;
      const kept = str(body.assetId);
      if (kept !== undefined && opts.bytesOf) {
        const m = ASSET_ID.exec(kept);
        buffer = m ? await opts.bytesOf(kept) : null;
        if (!buffer || createHash("sha256").update(buffer).digest("hex").slice(0, 10) !== m![1]) throw new Error("That file is not here. Send it again.");
      } else buffer = b64(str(body.base64Data) || "");
      if (body.backdrop === true) {
        const asset = store.uploadBackdrop(field, {
          filename: str(body.filename) || "background",
          mimeType: str(body.mimeType) || "",
          buffer: new Bytes(buffer) as unknown as Buffer,
          fit: BACKDROP_FITS.find((f) => f === body.fit),
        });
        return { structuredContent: { ...snap(field), asset } };
      }
      const { card, asset } = store.uploadAsset(field, {
        filename: str(body.filename) || "file",
        mimeType: str(body.mimeType) || "application/octet-stream",
        buffer: new Bytes(buffer) as unknown as Buffer,
        cardId: str(body.cardId),
        text: str(body.text),
        transcript: str(body.transcript),
        waveform: Array.isArray(body.waveform) ? body.waveform.filter((n): n is number => typeof n === "number") : undefined,
        durationSec: num(body.durationSec),
        x: num(body.x),
        y: num(body.y),
        author: "user",
      });
      return { structuredContent: { ...snap(field), card, asset } };
    }
    case "app_put_asset": {
      // A file of a shared Field being made yours: kept only under the id its bytes give.
      const id = str(body.assetId) || "";
      const bytes = body.bytes;
      const m = ASSET_ID.exec(id);
      if (!m || !(bytes instanceof Uint8Array) || sanitizeFilename(m[2]!) !== m[2]) throw new Error("app_put_asset needs an asset id and its bytes");
      if (createHash("sha256").update(bytes).digest("hex").slice(0, 10) !== m[1]) {
        throw new Error(`The file is not the one its id names (${id}).`);
      }
      storeAssetBuffer(opts.dataDir, m[2]!, "application/octet-stream", new Bytes(bytes) as unknown as Buffer);
      return { structuredContent: { assetId: id } };
    }
    case "app_unfurl": {
      // No request leaves the engine: a link stays a link in the card's text.
      const url = str(body.url) || "";
      if (!str(body.cardId) && url) {
        const note = str(body.note);
        store.putCard(field, { text: note ? `${note}\n${url}` : url, x: num(body.x), y: num(body.y), author: "user" });
      }
      return { structuredContent: snap(field) };
    }
    default:
      throw new Error(`Not available in the browser: ${tool}`);
  }
}
