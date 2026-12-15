// `tinking web` serves publishing's own script at /publish.js (dist/publish.js, next to the page),
// and its guard refuses a foreign Host there like everywhere else.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { startWebServer } from "../src/mcp/web.js";

const repoRoot = path.resolve(import.meta.dirname, "../..");
const PORT = Number(process.env.PUBLISH_JS_PORT) || 7464;

function get(pathname: string, host: string): Promise<{ status: number; type: string; cache: string; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: PORT, path: pathname, headers: { host }, agent: false }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => resolve({
        status: res.statusCode ?? 0,
        type: String(res.headers["content-type"] ?? ""),
        cache: String(res.headers["cache-control"] ?? ""),
        body: Buffer.concat(chunks).toString("utf8"),
      }));
    });
    req.on("error", reject);
    req.end();
  });
}

describe("GET /publish.js", () => {
  it("answers dist/publish.js as JavaScript, and 403 for a foreign Host", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-publish-js-"));
    process.env.TINKING_APP_HTML = path.join(repoRoot, "dist/canvas.html");
    const srv = await startWebServer({ dataDir: tmp, port: PORT, cwd: tmp });
    try {
      const file = fs.readFileSync(path.join(repoRoot, "dist/publish.js"), "utf8");
      const ok = await get("/publish.js", `127.0.0.1:${PORT}`);
      assert.equal(ok.status, 200);
      assert.equal(ok.type, "text/javascript; charset=utf-8");
      assert.equal(ok.cache, "no-store");
      assert.equal(ok.body, file);
      assert.ok(ok.body.includes("Publish this thought"));
      const foreign = await get("/publish.js", `evil.example:${PORT}`);
      assert.equal(foreign.status, 403);
      assert.ok(!foreign.body.includes("Publish this thought"));
    } finally {
      await srv.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("answers 404 when the file is not there", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-publish-js-"));
    fs.writeFileSync(path.join(tmp, "canvas.html"), "<!doctype html>");
    process.env.TINKING_APP_HTML = path.join(tmp, "canvas.html");
    const srv = await startWebServer({ dataDir: path.join(tmp, "data"), port: PORT, cwd: tmp });
    try {
      assert.equal((await get("/publish.js", `127.0.0.1:${PORT}`)).status, 404);
    } finally {
      await srv.close();
      process.env.TINKING_APP_HTML = path.join(repoRoot, "dist/canvas.html");
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
