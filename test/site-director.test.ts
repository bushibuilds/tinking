// Fixes from the director's review of the site recordings (A1 to A4, A7).
// No test here dispatches a real AI harness: every AI card names a fake adapter.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  DispatchSupervisor,
  FieldStore,
  registerHarnessAdapter,
  unregisterHarnessAdapter,
  type HarnessRunParams,
} from "../src/engine/index.js";
import { parseFieldFile, parseTrustedAssets } from "../src/engine/runtime.js";
import { handleAppSync } from "../src/mcp/server.js";
import { effectiveAgentDefaults, formatInlineMarkdown, isFileTokenLine, isQuietWire } from "../src/ui/render.js";
import { nextTinkState, tinkStateFor } from "../src/ui/tink.js";
import type { Card, EnrichedFieldSnapshot, FieldDocument } from "../src/types.js";

function withTemp(fn: (store: FieldStore, supervisor: DispatchSupervisor, dir: string) => void | Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-director-"));
  const store = new FieldStore(dir);
  const supervisor = new DispatchSupervisor(store, { defaultCwd: dir });
  return Promise.resolve()
    .then(() => fn(store, supervisor, dir))
    .finally(() => fs.rmSync(dir, { recursive: true, force: true }));
}

function card(doc: FieldDocument, id: string): Card {
  const c = doc.cards.find((x) => x.id === id);
  assert.ok(c, `card ${id} missing`);
  return c;
}

// ---------------------------------------------------------------------------
describe("A1. A picture card's face never shows its file token", () => {
  const token = "[[file:assets/0123456789-rooftops.webp]]";
  it("a line holding only the token is not drawn as text", () => {
    assert.equal(isFileTokenLine(token), true);
    assert.equal(isFileTokenLine(`  ${token}  `), true);
    assert.equal(isFileTokenLine(`${token} ${token}`), true);
    assert.equal(isFileTokenLine("**Drop a picture**"), false);
    assert.equal(isFileTokenLine("[[tag]]"), false, "a plain tag line is text");
  });
  it("inline, the token is removed and other [[tags]] stay", () => {
    const html = formatInlineMarkdown(`See ${token} and [[lisbon]]`);
    assert.ok(!html.includes("file:assets"), html);
    assert.ok(html.includes("[[lisbon]]"), html);
  });
  it("the stored text keeps the token", async () => {
    await withTemp(async (store) => {
      store.putCard("p", { id: "a", text: "hi" });
      const { card: c } = store.uploadAsset("p", {
        filename: "pic.png",
        mimeType: "image/png",
        buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]),
        x: 0,
        y: 0,
        author: "user",
      });
      assert.match(c.text, /\[\[file:assets\/[0-9a-f]{10}-pic\.png\]\]/);
    });
  });
});

// ---------------------------------------------------------------------------
describe("A2. A line between plain cards is just a line", () => {
  const doc = { cards: ["n1", "n2", "r", "ai", "d"].map((id) => ({ id })) as unknown as Card[] };
  const parsed = { n1: { kind: "idea" }, n2: { kind: "idea" }, r: { kind: "result" }, ai: { kind: "agent" }, d: { kind: "data" } } as const;
  const w = (fromId: string, toId: string, kind = "flow", label = "") => ({ fromId, toId, kind, label }) as never;
  it("unlabelled flow between notes, pictures, links or results: quiet", () => {
    assert.equal(isQuietWire(w("n1", "n2"), doc, parsed), true);
    assert.equal(isQuietWire(w("n1", "r"), doc, parsed), true);
    assert.equal(isQuietWire(w("n1", "n2", "flow", "   "), doc, parsed), true);
  });
  it("a card that does something at either end, a label, another kind, or a box end: badge", () => {
    assert.equal(isQuietWire(w("n1", "ai"), doc, parsed), false);
    assert.equal(isQuietWire(w("d", "n1"), doc, parsed), false);
    assert.equal(isQuietWire(w("n1", "n2", "flow", "then"), doc, parsed), false);
    assert.equal(isQuietWire(w("n1", "n2", "context"), doc, parsed), false);
    assert.equal(isQuietWire(w("n1", "n2", "watch"), doc, parsed), false);
    assert.equal(isQuietWire(w("box1", "n2"), doc, parsed), false);
  });
  it("hovered or selected, the badge shows again (stylesheet)", () => {
    const css = fs.readFileSync(path.join(import.meta.dirname, "../../src/ui/template.html"), "utf8");
    assert.match(css, /\.wire-group\.is-quiet:not\(:hover\):not\(\.selected\) \.wire-badge-group\{visibility:hidden\}/);
  });
});

// ---------------------------------------------------------------------------
describe("A3. The AI editor names the effective default", () => {
  const entry = { id: "claude", defaultModel: "sonnet", defaultEffort: "medium" };
  it("the Field's default wins over the harness's", () => {
    assert.deepEqual(effectiveAgentDefaults(entry, { claude: { effort: "low" } }), { model: "sonnet", effort: "low" });
    assert.deepEqual(effectiveAgentDefaults(entry, { claude: { model: "opus" } }), { model: "opus", effort: "medium" });
    assert.deepEqual(effectiveAgentDefaults(entry, { codex: { effort: "high" } }), { model: "sonnet", effort: "medium" });
    assert.deepEqual(effectiveAgentDefaults(entry), { model: "sonnet", effort: "medium" });
  });
});

// ---------------------------------------------------------------------------
describe("A4. A follow-up reports running, never ran or STALE, until its answer lands", () => {
  it("auto-run paused: send goes straight to queued/running, ran only after the turn", async () => {
    const id = "mock-follow";
    const calls: HarnessRunParams[] = [];
    const gates: Array<() => void> = [];
    registerHarnessAdapter({
      id,
      aliases: [],
      name: id,
      available: true,
      defaultModel: "m1",
      models: [{ id: "m1", label: "M1" }],
      efforts: ["low"],
      defaultEffort: "low",
      run: async (p) => {
        calls.push(p);
        await new Promise<void>((r) => gates.push(r));
        return { output: `answer ${calls.length}`, sessionId: p.sessionId, durationMs: 1, costUsd: 0 };
      },
    });
    try {
      await withTemp(async (store, supervisor, dir) => {
        const ctx = { cwd: dir, supervisor };
        store.putCard("f", { id: "a", text: `/ai [harness=${id}] Two days in Lisbon?` });
        store.setAutoDispatchPaused("f", true);
        await handleAppSync(store, { action: "run_card", field: "f", cardId: "a" }, ctx);
        while (gates.length < 1) await new Promise((r) => setTimeout(r, 5));
        gates.shift()!();
        await supervisor.waitForIdle("f");
        const first = card(store.loadReadOnly("f"), "a");
        assert.equal(first.status, "ran");
        const firstRunAt = first.lastRunAt;

        const res = (await handleAppSync(
          store,
          { action: "follow_up", field: "f", cardId: "a", followUp: "And if it rains?" },
          ctx,
        )) as EnrichedFieldSnapshot;
        const sent = card(res.doc, "a");
        assert.ok(sent.status === "queued" || sent.status === "running", `after send: ${sent.status}`);
        assert.notEqual(sent.status, "stale");

        while (gates.length < 1) await new Promise((r) => setTimeout(r, 5));
        const mid = (await handleAppSync(store, { action: "get", field: "f" }, ctx)) as EnrichedFieldSnapshot;
        const midCard = card(mid.doc, "a");
        assert.equal(midCard.status, "running", "mid-run the engine says running");
        assert.equal(midCard.lastRunAt, firstRunAt, "the stamp still names the first turn");
        assert.deepEqual(mid.activeDispatches, ["a"]);

        gates.shift()!();
        await supervisor.waitForIdle("f");
        const done = card(store.loadReadOnly("f"), "a");
        assert.equal(done.status, "ran");
        assert.equal(done.lastOutput, "answer 2");
        assert.equal(calls.length, 2, "one run per press, no more");
      });
    } finally {
      unregisterHarnessAdapter(id);
    }
  });
});

// ---------------------------------------------------------------------------
describe("A6. A proposal's footer reads at 4.5:1 or better in both themes", () => {
  const css = fs.readFileSync(path.join(process.cwd(), "src/ui/template.html"), "utf8");
  const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const rgba = (s: string) => { const m = s.match(/[\d.]+/g)!.map(Number); return { c: m.slice(0, 3), a: m[3] ?? 1 }; };
  const over = (f: { c: number[]; a: number }, bg: number[]) => f.c.map((v, i) => v * f.a + bg[i] * (1 - f.a));
  const L = (c: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a: number[], b: number[]) => { const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const tok = (name: string, nth: number) => [...css.matchAll(new RegExp(`--${name}:([^;]+);`, "g"))][nth][1].trim();
  it("the button takes the warning text colour on its soft wash", () => {
    assert.match(css, /\.proposal-btn\{[^}]*color:var\(--warning-text\)/);
  });
  for (const [theme, nth, card] of [["light", 0, [255, 255, 255]], ["dark", 1, [36, 36, 34]]] as const) {
    it(`${theme}: on a card`, () => {
      const btnBg = over(rgba(tok("warning-soft", nth)), [...card]);
      assert.ok(ratio(hex(tok("warning-text", nth)), btnBg) >= 4.5, theme);
    });
  }
  it("on a shell card (dark in both themes)", () => {
    const bg = hex(tok("term-bg", 0));
    const m = css.match(/\.field-card\.kind-shell \.proposal-btn\{color:(#[0-9a-f]{6});[^}]*background:(rgba\([^)]+\))/)!;
    assert.ok(ratio(hex(m[1]), over(rgba(m[2]), bg)) >= 4.5);
    assert.match(css, /\.field-card\.kind-shell \.proposal-note\{color:var\(--term-text\)\}/);
  });
});

describe("A7. A bundled Field carries a picture and an unfolded link; a stranger's file does not", () => {
  // A test board in the shape of a site's hello Field: one embedded picture, one link card
  // with its stored preview (test/fixtures/pictures.field.json).
  const helloPath = path.join(import.meta.dirname, "../../test/fixtures/pictures.field.json");
  const raw = fs.readFileSync(helloPath, "utf8");

  it("trusted seed: pictures land under their ids, link card keeps its preview", async () => {
    await withTemp(async (store) => {
      const { id, doc } = store.seedTrustedField(raw, "hello");
      const pic = card(doc, "picture");
      const att = pic.meta?.attachments?.[0];
      assert.ok(att && att.kind === "image");
      assert.ok(store.getAsset(att.assetId).sizeBytes < 60 * 1024);
      const link = card(doc, "link");
      const u = link.meta?.unfurls?.["https://example.com/"];
      assert.ok(u, "stored preview kept");
      assert.equal(u.title, "Example Domain");
      assert.ok(u.description);
      assert.ok(u.previewAssetId);
      assert.equal(u.remoteMediaUrl, null, "nothing points at another site's picture");
      assert.ok(store.getAsset(u.previewAssetId).sizeBytes < 60 * 1024);
      assert.ok(link.text.includes("https://example.com/"));
      assert.equal(id, "hello");
    });
  });

  it("stranger import: the same file arrives with no previews and no files written", async () => {
    await withTemp(async (store, _s, dir) => {
      const { doc } = store.importField(raw, "hello");
      assert.equal(card(doc, "link").meta?.unfurls, undefined);
      assert.equal(fs.existsSync(path.join(dir, "assets")), false, "no embedded file is written");
      assert.equal(parseFieldFile(raw).cards.some((c) => c.meta?.unfurls), false);
    });
  });

  it("an embedded picture must be the file its id names, a picture, and small", async () => {
    const j = JSON.parse(raw);
    const bad = { ...j, assets: [{ ...j.assets[0], assetId: "0000000000-shapes.webp" }] };
    await withTemp((store) => {
      assert.throws(() => store.seedTrustedField(JSON.stringify(bad), "x"), /not the file its id names/);
    });
    const html = { ...j, assets: [{ ...j.assets[0], mimeType: "text/html" }] };
    assert.throws(() => parseTrustedAssets(JSON.stringify(html)), /not a picture/);
    const big = Buffer.alloc(61 * 1024, 1).toString("base64");
    const huge = { ...j, assets: [{ ...j.assets[0], base64: big }] };
    assert.throws(() => parseTrustedAssets(JSON.stringify(huge)), /too large/);
    // The decoder gives the same bytes Node does.
    const bytes = parseTrustedAssets(raw)[0]!.bytes;
    assert.deepEqual(Buffer.from(bytes), Buffer.from(j.assets[0].base64, "base64"));
    const want = createHash("sha256").update(Buffer.from(j.assets[0].base64, "base64")).digest("hex").slice(0, 10);
    assert.ok(j.assets[0].assetId.startsWith(want));
  });
});

// ---------------------------------------------------------------------------
describe("The front page hands nothing to the app (PAGE-V4: no text box, no carry-over)", () => {
  it("the app reads no tinking:carry key", () => {
    const app = fs.readFileSync(path.join(import.meta.dirname, "../../src/ui/app.ts"), "utf8");
    assert.ok(!app.includes("tinking:carry") && !/receiveCarry|takeCarry/.test(app));
    assert.equal(fs.existsSync(path.join(import.meta.dirname, "../../src/ui/carry.ts")), false);
  });
});

// ---------------------------------------------------------------------------
describe("Tink in the app's top-left pill", () => {
  const snap = (statuses: string[], active: string[] = []) =>
    ({ doc: { cards: statuses.map((status, i) => ({ id: `c${i}`, status })) }, activeDispatches: active }) as never;
  it("thinks while any card on the Field runs or is queued", () => {
    assert.equal(tinkStateFor(snap(["ran", "idle"])), false);
    assert.equal(tinkStateFor(snap(["ran", "queued"])), true);
    assert.equal(tinkStateFor(snap(["running"])), true);
    assert.equal(tinkStateFor(snap(["ran"], ["c0"])), true);
  });
  it("eureka when the last run finishes, idle otherwise", () => {
    assert.equal(nextTinkState("idle", false, true), "thinking");
    assert.equal(nextTinkState("thinking", true, true), "thinking");
    assert.equal(nextTinkState("thinking", true, false), "eureka");
    assert.equal(nextTinkState("eureka", false, false), "eureka", "eureka ends on its own timer");
    assert.equal(nextTinkState("idle", false, false), "idle");
  });
  it("is a small embedded button that opens the palette, named Tinking menu", () => {
    const tpl = fs.readFileSync(path.join(import.meta.dirname, "../../src/ui/template.html"), "utf8");
    const btn = tpl.match(/<button id="tink-btn"[^>]*>/)?.[0] ?? "";
    assert.match(btn, /aria-label="Tinking menu"/);
    const img = tpl.match(/src="data:image\/webp;base64,([A-Za-z0-9+/=]+)"/);
    assert.ok(img, "the still is embedded");
    assert.ok(Buffer.from(img[1]!, "base64").byteLength < 2500, "and stays small");
    assert.ok(!tpl.includes("brand-dot"), "the blue dot is gone");
    assert.match(tpl, /prefers-reduced-motion:reduce\)\{\.tink-lean/);
    const app = fs.readFileSync(path.join(import.meta.dirname, "../../src/ui/app.ts"), "utf8");
    assert.match(app, /tinkBtn\.addEventListener\("click", \(\) => openPalette\(""\)\)/);
    assert.match(app, /menuRow\("About Tinking", \(\) => window\.location\.assign\(__SITE_ABOUT__\)\)/);
    // "About Tinking" goes to / unless the site build is given another address (--about).
    const buildSite = fs.readFileSync(path.join(import.meta.dirname, "../../scripts/build-site.mjs"), "utf8");
    assert.match(buildSite, /const about = flags\.about \?\? env\.SITE_ABOUT \?\? "\/";/);
    assert.match(buildSite, /__SITE_ABOUT__: JSON\.stringify\(about\)/);
    // He leans only while the pointer is over the pill: no pointer listener on window or document.
    const tinkCode = app.slice(app.indexOf("const tinkBtn ="), app.indexOf("function setupSite"));
    assert.ok(!/(window|document)\.addEventListener\("pointermove"/.test(tinkCode));
  });
});
