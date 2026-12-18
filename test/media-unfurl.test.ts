import { describe, it } from "node:test";
import assert from "node:assert/strict";
import dns from "node:dns";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  FieldStore,
  isSafePublicIp,
  unfurlUrl,
  compileSubgraph,
  parseCard,
} from "../src/engine/index.js";
import { startWebServer } from "../src/mcp/web.js";

const repoRoot = path.resolve(import.meta.dirname, "../..");

describe("SSRF guard & rich link unfurling (media.ts)", () => {
  it("blocks private, loopback, link-local, and IPv6-mapped IPv4 addresses", async () => {
    assert.equal(isSafePublicIp("93.184.216.34"), true);
    assert.equal(isSafePublicIp("127.0.0.1"), false);
    assert.equal(isSafePublicIp("10.0.0.1"), false);
    assert.equal(isSafePublicIp("172.16.0.5"), false);
    assert.equal(isSafePublicIp("192.168.1.10"), false);
    assert.equal(isSafePublicIp("169.254.169.254"), false);
    assert.equal(isSafePublicIp("::1"), false);
    assert.equal(isSafePublicIp("::ffff:127.0.0.1"), false);
    assert.equal(isSafePublicIp("fe80::1"), false);
    assert.equal(isSafePublicIp("fc00::1"), false);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-ssrf-"));
    try {
      const blockedUrls = [
        "http://127.0.0.1/secret",
        "http://169.254.169.254/latest/meta-data/",
        "http://localhost:8080/admin",
        "http://[::ffff:127.0.0.1]/internal",
        "file:///etc/passwd",
      ];
      for (const u of blockedUrls) {
        await assert.rejects(
          () => unfurlUrl(tmpDir, u),
          `Expected SSRF rejection for ${u}`
        );
      }

      // Redirect from public IP to cloud metadata IP must be rejected
      const redirectFetch: typeof fetch = async () =>
        new Response(null, {
          status: 302,
          headers: { location: "http://169.254.169.254/latest/meta-data/" },
        });

      await assert.rejects(
        () => unfurlUrl(tmpDir, "https://93.184.216.34/redirect", redirectFetch),
        "Expected SSRF rejection on redirect to private IP"
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("a special preview's fetch checks every redirect: one to a private address is never followed (C-O4)", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-ssrf-hop-"));
    const realLookup = dns.promises.lookup;
    (dns.promises as { lookup: unknown }).lookup = async () => [{ address: "93.184.216.34", family: 4 }];
    const asked: string[] = [];
    // As fetch does: with redirect "follow" it asks the next address itself, unchecked.
    const hopFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      asked.push(url);
      if (url.includes("nominatim")) {
        if (init?.redirect === "follow") return (asked.push("http://127.0.0.1:9/geo"), new Response("[]", { status: 200 }));
        return new Response(null, { status: 302, headers: { location: "http://127.0.0.1:9/geo" } });
      }
      return new Response("<html><head><title>x</title></head></html>", { status: 200, headers: { "content-type": "text/html" } });
    };
    try {
      await unfurlUrl(tmpDir, "https://www.openstreetmap.org/search?query=Lisbon", hopFetch).catch(() => null);
      assert.ok(asked.some((u) => u.includes("nominatim")), asked.join(" "));
      assert.equal(asked.filter((u) => u.includes("127.0.0.1")).length, 0, asked.join(" "));
    } finally {
      (dns.promises as { lookup: unknown }).lookup = realLookup;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("unfurls OpenGraph HTML (with cached thumbnail), direct PNG/SVG image, and MP4 video", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-unfurl-"));
    const tinySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="#38bdf8"/></svg>`;
    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const fakeMp4 = Buffer.alloc(512, 0x42);

    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith("/article")) {
        return new Response(
          `<!doctype html><html><head>
            <meta property="og:title" content="Spatial Systems Guide" />
            <meta property="og:description" content="Plain-text cards with deterministic pipelines." />
            <meta property="og:site_name" content="Tinking Docs" />
            <meta property="og:image" content="/thumb.svg" />
          </head><body>Hello</body></html>`,
          { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }
        );
      }
      if (url.endsWith("/thumb.svg")) {
        return new Response(tinySvg, {
          status: 200,
          headers: { "content-type": "image/svg+xml" },
        });
      }
      if (url.endsWith("/photo.png")) {
        return new Response(fakePng, {
          status: 200,
          headers: { "content-type": "image/png" },
        });
      }
      if (url.endsWith("/demo.mp4")) {
        return new Response(fakeMp4, {
          status: 200,
          headers: { "content-type": "video/mp4" },
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    try {
      const page = await unfurlUrl(tmpDir, "https://93.184.216.34/article", mockFetch);
      assert.equal(page.kind, "webpage");
      assert.equal(page.title, "Spatial Systems Guide");
      assert.equal(page.siteName, "Tinking Docs");
      assert.ok(page.description?.includes("Plain-text cards"));
      assert.ok(page.previewAssetId, "og:image thumbnail should be cached as previewAssetId");

      const img = await unfurlUrl(tmpDir, "https://93.184.216.34/photo.png", mockFetch);
      assert.equal(img.kind, "image");
      assert.ok(img.previewAssetId);

      const vid = await unfurlUrl(tmpDir, "https://93.184.216.34/demo.mp4", mockFetch);
      assert.equal(vid.kind, "video");
      assert.ok(vid.previewAssetId);
      assert.equal(vid.remoteMediaUrl, "https://93.184.216.34/demo.mp4");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("unfurls a long page from its first bytes instead of refusing it", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-unfurl-long-"));
    const head = `<!doctype html><html><head><meta property="og:title" content="Lisbon" /><meta property="og:description" content="Capital of Portugal." /></head><body>`;
    const body = "<p>" + "x".repeat(1400 * 1024) + "</p></body></html>";
    const longFetch: typeof fetch = async () =>
      new Response(head + body, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "content-length": String(head.length + body.length) } });
    try {
      const page = await unfurlUrl(tmpDir, "https://93.184.216.34/wiki/Lisbon", longFetch);
      assert.equal(page.kind, "webpage");
      assert.equal(page.title, "Lisbon");
      assert.equal(page.description, "Capital of Portugal.");
      // The same page as application/xhtml+xml unfolds too.
      const xhtmlFetch: typeof fetch = async () =>
        new Response(head + body, { status: 200, headers: { "content-type": "application/xhtml+xml" } });
      assert.equal((await unfurlUrl(tmpDir, "https://93.184.216.34/wiki/Lisbon.xhtml", xhtmlFetch)).title, "Lisbon");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("refuses an over-size response that is not HTML/media (a 3 MB archive), while unfurling a 3 MB PDF inline", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-unfurl-bin-"));
    const blob = new Uint8Array(3 * 1024 * 1024).fill(0x25);
    try {
      for (const headers of [
        { "content-type": "application/zip", "content-length": String(blob.byteLength) },
        { "content-type": "application/zip" },
        {} as Record<string, string>,
      ]) {
        const zipFetch: typeof fetch = async () => new Response(blob, { status: 200, headers });
        await assert.rejects(unfurlUrl(tmpDir, "https://93.184.216.34/archive.zip", zipFetch), /exceeds maximum allowed size/, JSON.stringify(headers));
      }

      const pdfFetch: typeof fetch = async () =>
        new Response(blob, {
          status: 200,
          headers: { "content-type": "application/pdf", "content-length": String(blob.byteLength) },
        });
      const pdf = await unfurlUrl(tmpDir, "https://93.184.216.34/report.pdf", pdfFetch);
      assert.equal(pdf.kind, "pdf");
      assert.equal(pdf.mimeType, "application/pdf");
      assert.ok(pdf.previewAssetId?.endsWith(".pdf"));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Local attachments, textExcerpt -> /compute & compileSubgraph, and HTTP 206 byte ranges", () => {
  it("attaches image, video, and document files and flows textExcerpt into /compute and compileSubgraph", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-attach-"));
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-work-"));
    try {
      const store = new FieldStore(tmpDir);
      const csvPath = path.join(workDir, "metrics.csv");
      fs.writeFileSync(csvPath, "service,errors\nauth,3\nbilling,12\n", "utf8");
      const mdPath = path.join(workDir, "notes.md");
      fs.writeFileSync(mdPath, "# Runbook\nAlways verify SLO before rollout.\n", "utf8");

      // Attach CSV to a /data card and wire to /compute
      const dataCard = store.attachFile("media-flow", {
        filePath: "metrics.csv",
        workspaceDir: workDir,
        text: "/data\n",
        author: "user",
      });
      assert.equal(dataCard.meta?.attachments?.length, 1);
      assert.equal(dataCard.meta?.attachments?.[0].kind, "document");
      assert.ok(dataCard.meta?.attachments?.[0].textExcerpt?.includes("billing,12"));

      const compCard = store.putCard("media-flow", {
        id: "c_sum",
        text: "/compute sum errors",
        author: "user",
      });
      store.putWire("media-flow", {
        fromId: dataCard.id,
        toId: compCard.id,
        kind: "flow",
        author: "user",
      });

      const report = await store.run("media-flow", { cwd: workDir });
      assert.equal(report.outputs["c_sum"], 15);

      // Upload image & video buffers + attach markdown doc -> compileSubgraph
      const noteCard = store.attachFile("media-flow", {
        filePath: "notes.md",
        workspaceDir: workDir,
        text: "Runbook reference",
        author: "user",
      });
      const { asset: imgAsset } = store.uploadAsset("media-flow", {
        filename: "diagram.png",
        mimeType: "image/png",
        buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        cardId: noteCard.id,
        author: "user",
      });
      assert.equal(imgAsset.kind, "image");

      const agentCard = store.putCard("media-flow", {
        id: "a_rev",
        text: "/claude-code Review attached diagram and runbook https://93.184.216.34/spec",
        author: "user",
      });
      const parsedAgent = parseCard(agentCard.text);
      assert.equal(parsedAgent.targetHarness, "claude");
      assert.deepEqual(parsedAgent.urls, ["https://93.184.216.34/spec"]);

      store.putWire("media-flow", {
        fromId: noteCard.id,
        toId: agentCard.id,
        kind: "context",
        author: "user",
      });

      const doc = store.load("media-flow");
      const step = compileSubgraph(doc, agentCard.id, { totalErrors: 15 }, 1);
      assert.equal(step.targetHarness, "claude");
      assert.ok(step.promptEnvelope.includes("Always verify SLO before rollout"));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  });

  it("serves uploaded video assets via /assets/:id with HTTP 206 Partial Content byte ranges", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-range-"));
    process.env.TINKING_APP_HTML = path.join(repoRoot, "dist/canvas.html");
    const srv = await startWebServer({ dataDir: tmpDir, port: 0, cwd: tmpDir });
    try {
      const payload = Buffer.alloc(1024);
      for (let i = 0; i < payload.length; i++) payload[i] = i % 251;

      const uploadRes = await fetch(`${srv.url}/api/upload`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          field: "video-test",
          filename: "clip.mp4",
          mimeType: "video/mp4",
          base64Data: payload.toString("base64"),
        }),
      });
      assert.equal(uploadRes.status, 200);
      const uploadJson = (await uploadRes.json()) as Record<string, any>;
      const assetId: string = uploadJson.asset?.assetId;
      assert.ok(assetId, "Expected assetId from /api/upload");

      // Request byte range 0-127
      const rangeRes = await fetch(`${srv.url}/assets/${encodeURIComponent(assetId)}`, {
        headers: { Range: "bytes=0-127" },
      });
      assert.equal(rangeRes.status, 206);
      assert.equal(rangeRes.headers.get("accept-ranges"), "bytes");
      assert.equal(rangeRes.headers.get("content-range"), "bytes 0-127/1024");
      const slice = Buffer.from(await rangeRes.arrayBuffer());
      assert.equal(slice.byteLength, 128);
      assert.deepEqual(slice, payload.subarray(0, 128));

      // Path traversal attempt on /assets/ must fail
      const badRes = await fetch(`${srv.url}/assets/${encodeURIComponent("../../etc/passwd")}`);
      assert.ok(badRes.status === 400 || badRes.status === 404);
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
