import * as fs from "node:fs";
import * as http from "node:http";
import * as path from "node:path";
import { BRAND, VERSION } from "../constants.js";
import { FieldStore } from "../engine/index.js";
import {
  type AppAdoptRequest,
  type AppSyncRequest,
  handleAppAdopt,
  handleAppSync,
  readCanvasHtml,
} from "./server.js";

export interface WebServerHandle {
  port: number;
  url: string;
  close: () => Promise<void>;
}

const MAX_BODY_BYTES = 5 * 1024 * 1024;

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error("Request body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw) as Record<string, unknown>);
      } catch (err) {
        reject(new Error(`Invalid JSON body: ${err instanceof Error ? err.message : String(err)}`));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(payload);
}

export async function startWebServer(opts: {
  dataDir: string;
  port?: number;
  cwd?: string;
}): Promise<WebServerHandle> {
  const port = opts.port ?? 7420;
  const cwd = opts.cwd ?? process.cwd();
  const store = new FieldStore(opts.dataDir);
  const fieldsDir = path.join(opts.dataDir, "fields");
  fs.mkdirSync(fieldsDir, { recursive: true });

  const sseClients = new Set<http.ServerResponse>();

  const broadcastUpdate = (fieldName: string) => {
    const frame = `event: update\ndata: ${JSON.stringify({ field: fieldName, ts: Date.now() })}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(frame);
      } catch {
        sseClients.delete(client);
      }
    }
  };

  // Watch fields directory for external edits (e.g. from `fieldwork mcp`)
  let watcher: fs.FSWatcher | null = null;
  let debounceTimer: NodeJS.Timeout | null = null;
  let lastChangedField = "main";
  try {
    watcher = fs.watch(fieldsDir, (_eventType, filename) => {
      if (!filename || !filename.endsWith(".field.json")) return;
      lastChangedField = filename.replace(/\.field\.json$/, "");
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        broadcastUpdate(lastChangedField);
      }, 60);
    });
  } catch {
    // Ignore watcher failures on restricted filesystems
  }

  const keepalive = setInterval(() => {
    for (const client of sseClients) {
      try {
        client.write(": ping\n\n");
      } catch {
        sseClients.delete(client);
      }
    }
  }, 20_000);
  keepalive.unref();

  const server = http.createServer(async (req, res) => {
    try {
      const method = req.method ?? "GET";
      const urlObj = new URL(req.url ?? "/", "http://127.0.0.1");
      const pathname = urlObj.pathname;

      if (method === "GET" && (pathname === "/" || pathname === "/index.html")) {
        const html = readCanvasHtml();
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        });
        res.end(html);
        return;
      }

      if (method === "GET" && pathname === "/health") {
        sendJson(res, 200, { ok: true, brand: BRAND, version: VERSION });
        return;
      }

      if (method === "GET" && pathname === "/api/events") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        });
        res.write(": connected\n\n");
        sseClients.add(res);
        req.on("close", () => {
          sseClients.delete(res);
        });
        return;
      }

      if (method === "POST" && pathname === "/api/sync") {
        const body = await readJsonBody(req);
        const snapshot = handleAppSync(
          store,
          body as unknown as AppSyncRequest,
          broadcastUpdate,
        );
        sendJson(res, 200, { structuredContent: snapshot, ...snapshot });
        return;
      }

      if (method === "POST" && pathname === "/api/adopt") {
        const body = await readJsonBody(req);
        const { snapshot, report } = await handleAppAdopt(
          store,
          body as unknown as AppAdoptRequest,
          cwd,
          broadcastUpdate,
        );
        const structuredContent = report ? { ...snapshot, snapshot, report } : snapshot;
        sendJson(res, 200, { structuredContent, ...structuredContent });
        return;
      }

      if (method === "POST" && pathname === "/api/run") {
        const body = await readJsonBody(req);
        const fieldName = typeof body.field === "string" && body.field ? body.field : "main";
        const targetId = typeof body.targetId === "string" ? body.targetId : undefined;
        const report = await store.run(fieldName, { targetId, cwd });
        broadcastUpdate(fieldName);
        const snapshot = store.enrich(store.load(fieldName));
        const structuredContent = { ...snapshot, snapshot, report };
        sendJson(res, 200, { structuredContent, ...structuredContent });
        return;
      }

      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      sendJson(res, 400, { error: message });
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve();
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : port;
  const url = `http://127.0.0.1:${actualPort}`;

  const close = async (): Promise<void> => {
    clearInterval(keepalive);
    if (debounceTimer) clearTimeout(debounceTimer);
    if (watcher) {
      try {
        watcher.close();
      } catch {
        // ignore
      }
    }
    for (const client of sseClients) {
      try {
        client.end();
      } catch {
        // ignore
      }
    }
    sseClients.clear();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  };

  return { port: actualPort, url, close };
}
