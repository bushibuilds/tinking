import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { startWebServer, type WebServerHandle } from "../src/mcp/web.js";
import {
  BLUEPRINTS_STORAGE_KEY,
  STARTER_BLUEPRINTS,
  blueprintBounds,
  deleteUserBlueprint,
  extractBlueprintFromSelection,
  findOpenBlueprintSpot,
  instantiateBlueprint,
  loadSavedBlueprints,
  parseBlueprintJson,
  sanitizeBlueprintCardText,
  saveUserBlueprint,
  slugifyBlueprintFilename,
  stampBlueprint,
  type BlueprintsHost,
  type TinkingBlueprintV1,
} from "../src/ui/blueprints.js";
import { FieldStore } from "../src/engine/runtime.js";
import { parseCard } from "../src/engine/parser.js";
import type { FieldDocument } from "../src/types.js";

function sampleFieldDoc(): FieldDocument {
  const now = "2026-12-27T12:00:00.000Z";
  return {
    version: 1,
    revision: 7,
    name: "bp-test",
    updatedAt: now,
    camera: { x: 0, y: 0, zoom: 1 },
    boxes: [
      {
        id: "box_orig1",
        title: "Release Gate",
        x: 320,
        y: 240,
        w: 760,
        h: 360,
        color: "sky",
        locked: false,
        author: "user",
        border: { line: "dashed", fill: "soft" },
      },
    ],
    cards: [
      {
        id: "card_data1",
        x: 350,
        y: 296,
        w: 280,
        h: 150,
        text: "/data\nservice,latency\napi,42\nworker,85\n[[file:assets/deadbeef01-chart.png]]",
        color: "sky",
        boxId: "box_orig1",
        locked: false,
        author: "user",
        adoptedHash: "sha256_secret_adopted_hash",
        status: "ran",
        lastOutput: [{ service: "api", latency: 42 }],
        lastRunAt: now,
        createdAt: now,
        updatedAt: now,
        meta: {
          attachments: [
            {
              assetId: "deadbeef01-chart.png",
              name: "chart.png",
              mimeType: "image/png",
              sizeBytes: 1024,
              kind: "image",
              createdAt: now,
            },
          ],
        },
      },
      {
        id: "card_ai1",
        x: 680,
        y: 296,
        w: 360,
        h: 190,
        text: '/ai [model=sonnet session=sess_998877 cwd="/Users/alice/private-repo" effort=high wired]\nReview [[tink:card_data1|Latency Table]] and flag regressions.',
        color: "peach",
        boxId: "box_orig1",
        locked: false,
        author: "agent:claude",
        adoptedHash: "sha256_other_hash",
        status: "ran",
        lastOutput: "Private previous run output that must never leak",
        lastRunAt: now,
        createdAt: now,
        updatedAt: now,
        meta: {
          sessionId: "sess_998877",
        },
      },
      {
        id: "card_outside",
        x: 40,
        y: 40,
        w: 248,
        h: 98,
        text: "**Unrelated Bystander**\nOutside the box",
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
      },
    ],
    wires: [
      {
        id: "wire_internal",
        fromId: "card_data1",
        toId: "card_ai1",
        fromSide: "right",
        toSide: "left",
        kind: "flow",
        label: "metrics",
        live: true,
        author: "user",
        armedHash: "armed_123",
      },
      {
        id: "wire_external_in",
        fromId: "card_outside",
        toId: "card_ai1",
        kind: "context",
        label: "external note",
        author: "user",
        armedHash: null,
      },
      {
        id: "wire_external_out",
        fromId: "card_data1",
        toId: "card_outside",
        kind: "flow",
        label: "leak out",
        author: "user",
        armedHash: null,
      },
    ],
  };
}

describe("extractBlueprintFromSelection — coordinates, internal wires, and privacy sanitization", () => {
  it("normalizes coordinates relative to selection top-left, keeps internal wires only, and sanitizes sensitive fields", () => {
    const doc = sampleFieldDoc();
    const bp = extractBlueprintFromSelection(doc, {
      boxId: "box_orig1",
      name: "Latency Review Gate",
      description: "Reusable latency review box",
    });

    assert.equal(bp.kind, "tinking.blueprint");
    assert.equal(bp.version, 1);
    assert.equal(bp.name, "Latency Review Gate");
    assert.equal(bp.description, "Reusable latency review box");

    // 1 Box + its 2 member cards, normalized relative to box top-left (320, 240)
    assert.equal(bp.boxes.length, 1);
    assert.equal(bp.boxes[0]!.dx, 0);
    assert.equal(bp.boxes[0]!.dy, 0);
    assert.equal(bp.boxes[0]!.w, 760);
    assert.equal(bp.boxes[0]!.h, 360);
    assert.deepEqual(bp.boxes[0]!.border, { line: "dashed", fill: "soft" });

    assert.equal(bp.cards.length, 2);
    const dataCard = bp.cards[0]!;
    const aiCard = bp.cards[1]!;
    assert.equal(dataCard.dx, 30); // 350 - 320
    assert.equal(dataCard.dy, 56); // 296 - 240
    assert.equal(dataCard.boxRelId, bp.boxes[0]!.relId);
    assert.equal(aiCard.dx, 360); // 680 - 320
    assert.equal(aiCard.dy, 56);
    assert.equal(aiCard.boxRelId, bp.boxes[0]!.relId);

    // Privacy & reusability sanitization checks:
    // - [[file:assets/...]] stripped cleanly
    assert.ok(!dataCard.text.includes("[[file:"));
    assert.equal(dataCard.text, "/data\nservice,latency\napi,42\nworker,85");

    // - session=... and cwd=... stripped from /ai header while preserving model, effort, wired
    assert.ok(!aiCard.text.includes("sess_998877"));
    assert.ok(!aiCard.text.includes("/Users/alice"));
    assert.ok(!aiCard.text.includes("cwd="));
    assert.ok(!aiCard.text.includes("session="));
    assert.match(aiCard.text.split("\n")[0]!, /^\/ai \[model=sonnet effort=high wired\]$/);

    // - internal [[tink:card_data1|...]] remapped to relative [[tink:c1|...]]
    assert.ok(aiCard.text.includes(`[[tink:${dataCard.relId}|Latency Table]]`));
    assert.ok(!aiCard.text.includes("card_data1"));

    // - never carries lastOutput, adoptedHash, meta, or sessionId anywhere in serialized JSON
    const rawJson = JSON.stringify(bp);
    assert.ok(!rawJson.includes("lastOutput"));
    assert.ok(!rawJson.includes("adoptedHash"));
    assert.ok(!rawJson.includes("Private previous run output"));
    assert.ok(!rawJson.includes("sha256_secret_adopted_hash"));
    assert.ok(!rawJson.includes("/Users/alice"));

    // - ONLY internal wires kept (external_in and external_out dropped)
    assert.equal(bp.wires.length, 1);
    assert.equal(bp.wires[0]!.fromRelId, dataCard.relId);
    assert.equal(bp.wires[0]!.toRelId, aiCard.relId);
    assert.equal(bp.wires[0]!.kind, "flow");
    assert.equal(bp.wires[0]!.label, "metrics");
    assert.equal(bp.wires[0]!.live, true);
  });

  it("extracts multi-card selections, auto-includes Boxes whose members are selected, and strips /chat & /sh paths", () => {
    const doc = sampleFieldDoc();
    // Selecting both member cards by cardIds auto-includes their enclosing Box
    const withBox = extractBlueprintFromSelection(doc, {
      cardIds: ["card_data1", "card_ai1"],
      name: "Selected Pair",
    });
    assert.equal(withBox.boxes.length, 1);
    assert.equal(withBox.cards.length, 2);

    // Sanitizer handles /chat and /sh with single/double quotes and dir=/repo= aliases
    const chatClean = sanitizeBlueprintCardText(
      "/chat [harness=claude session='chat_42' repo=~/Developer/secret mode=plan] Architecture Review\nHello",
    );
    assert.equal(chatClean, "/chat [harness=claude mode=plan] Architecture Review\nHello");

    const allStripped = sanitizeBlueprintCardText("/ai [session=s1 cwd=/tmp/private] Summarize");
    assert.equal(allStripped, "/ai Summarize");
  });
});

describe("instantiateBlueprint — fresh IDs, remapping, and zero collision across drops", () => {
  it("mints fresh unique IDs, remaps boxId, wires, and [[tink:...]] tokens, and offsets coordinates cleanly", () => {
    const doc = sampleFieldDoc();
    const bp = extractBlueprintFromSelection(doc, {
      boxId: "box_orig1",
      name: "Reusable Gate",
    });

    const dropA = instantiateBlueprint(bp, { x: 100.4, y: 200.6 });
    const dropB = instantiateBlueprint(bp, { x: 950, y: 200 });

    assert.equal(dropA.boxes.length, 1);
    assert.equal(dropA.cards.length, 2);
    assert.equal(dropA.wires.length, 1);

    // Coordinates offset by rounded origin (100, 201)
    assert.equal(dropA.boxes[0]!.x, 100);
    assert.equal(dropA.boxes[0]!.y, 201);
    assert.equal(dropA.cards[0]!.x, 130);
    assert.equal(dropA.cards[0]!.y, 257);
    assert.equal(dropA.cards[1]!.x, 460);
    assert.equal(dropA.cards[1]!.y, 257);

    // ID prefixes and remapped references
    const boxAId = dropA.boxes[0]!.id;
    const c1AId = dropA.cards[0]!.id;
    const c2AId = dropA.cards[1]!.id;
    const wAId = dropA.wires[0]!.id;
    assert.match(boxAId, /^box_[0-9a-f]+$/);
    assert.match(c1AId, /^card_[0-9a-f]+$/);
    assert.match(c2AId, /^card_[0-9a-f]+$/);
    assert.match(wAId, /^wire_[0-9a-f]+$/);

    assert.equal(dropA.cards[0]!.boxId, boxAId);
    assert.equal(dropA.cards[1]!.boxId, boxAId);
    assert.equal(dropA.wires[0]!.fromId, c1AId);
    assert.equal(dropA.wires[0]!.toId, c2AId);
    assert.ok(dropA.cards[1]!.text.includes(`[[tink:${c1AId}|Latency Table]]`));

    // Two instantiations share ZERO box, card, or wire IDs!
    const idsA = new Set([
      ...dropA.boxes.map((b) => b.id),
      ...dropA.cards.map((c) => c.id),
      ...dropA.wires.map((w) => w.id),
    ]);
    const idsB = [
      ...dropB.boxes.map((b) => b.id),
      ...dropB.cards.map((c) => c.id),
      ...dropB.wires.map((w) => w.id),
    ];
    assert.equal(idsA.size, 4);
    assert.equal(idsB.length, 4);
    for (const id of idsB) {
      assert.ok(!idsA.has(id), `Expected zero shared IDs between drops, got collision on ${id}`);
    }
  });
});

describe("parseBlueprintJson — strict validation on untrusted JSON", () => {
  const validMinimal: TinkingBlueprintV1 = {
    kind: "tinking.blueprint",
    version: 1,
    id: "bp_minimal",
    name: "Minimal Recipe",
    description: "Two wired cards",
    createdAt: "2026-12-27T00:00:00.000Z",
    boxes: [],
    cards: [
      {
        relId: "c1",
        text: "/ai [session=attacker_sess cwd=/etc/ssh wired] Summarize\n[[file:assets/../../etc/passwd]]",
        dx: 0,
        dy: 0,
        w: 320,
        h: 160,
        color: "paper",
        boxRelId: null,
      },
    ],
    wires: [],
  };

  it("parses valid JSON and sanitizes untrusted card text on import", () => {
    const parsed = parseBlueprintJson(JSON.stringify(validMinimal));
    assert.equal(parsed.name, "Minimal Recipe");
    assert.equal(parsed.cards.length, 1);
    assert.equal(parsed.cards[0]!.text, "/ai [wired] Summarize");
  });

  it("rejects malformed JSON, wrong kind/version, empty blueprints, duplicate relIds, bad coords, and invalid wires", () => {
    assert.throws(() => parseBlueprintJson("{not valid json"), /Invalid JSON/);
    assert.throws(() => parseBlueprintJson("[]"), /JSON object/);
    assert.throws(() => parseBlueprintJson({ ...validMinimal, kind: "tinking.field" }), /tinking\.blueprint/);
    assert.throws(() => parseBlueprintJson({ ...validMinimal, version: 2 }), /version/);
    assert.throws(() => parseBlueprintJson({ ...validMinimal, name: "   " }), /name/);
    assert.throws(() => parseBlueprintJson({ ...validMinimal, boxes: [], cards: [] }), /empty/);

    // Duplicate relId between box and card
    assert.throws(
      () =>
        parseBlueprintJson({
          ...validMinimal,
          boxes: [{ relId: "c1", title: "Clash", dx: 0, dy: 0, w: 400, h: 300, color: "sky" }],
        }),
      /Duplicate relId/,
    );

    // Non-finite or out-of-range coordinates
    assert.throws(
      () =>
        parseBlueprintJson({
          ...validMinimal,
          cards: [{ ...validMinimal.cards[0]!, dx: Number.NaN }],
        }),
      /non-finite/,
    );
    assert.throws(
      () =>
        parseBlueprintJson({
          ...validMinimal,
          cards: [{ ...validMinimal.cards[0]!, w: -50 }],
        }),
      /out of bounds/,
    );

    // Unknown boxRelId
    assert.throws(
      () =>
        parseBlueprintJson({
          ...validMinimal,
          cards: [{ ...validMinimal.cards[0]!, boxRelId: "missing_box" }],
        }),
      /unknown boxRelId/,
    );

    // Dangling wire or wire pointing into a Box
    assert.throws(
      () =>
        parseBlueprintJson({
          ...validMinimal,
          wires: [{ fromRelId: "c1", toRelId: "missing_card", kind: "flow", label: "" }],
        }),
      /valid card toRelId/,
    );
    assert.throws(
      () =>
        parseBlueprintJson({
          ...validMinimal,
          boxes: [{ relId: "b1", title: "Target Box", dx: 0, dy: 0, w: 400, h: 300, color: "sky" }],
          wires: [{ fromRelId: "c1", toRelId: "b1", kind: "flow", label: "" }],
        }),
      /valid card toRelId/,
    );

    // Non-loop self-wire and invalid wire kind
    assert.throws(
      () =>
        parseBlueprintJson({
          ...validMinimal,
          wires: [{ fromRelId: "c1", toRelId: "c1", kind: "flow", label: "" }],
        }),
      /loop/,
    );
    assert.throws(
      () =>
        parseBlueprintJson({
          ...validMinimal,
          wires: [{ fromRelId: "c1", toRelId: "c1", kind: "teleport" as never, label: "" }],
        }),
      /invalid kind/,
    );
  });
});

describe("STARTER_BLUEPRINTS, Local Library, and FieldStore execution", () => {
  it("ships 4 valid, non-overlapping Starter Recipes and runs Decision Scorecard end-to-end in FieldStore", async () => {
    assert.equal(STARTER_BLUEPRINTS.length, 4);
    assert.deepEqual(
      STARTER_BLUEPRINTS.map((b) => b.name),
      [
        "Decision Scorecard",
        "Scheduled Pulse Monitor",
        "Story & Conversion Funnel",
        "Three-Angle Critique",
      ],
    );

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-bp-test-"));
    try {
      const store = new FieldStore(tmp);
      let cursorY = 80;

      for (const starter of STARTER_BLUEPRINTS) {
        const roundTripped = parseBlueprintJson(JSON.stringify(starter));
        assert.equal(roundTripped.name, starter.name);

        for (const c of starter.cards) {
          const p = parseCard(c.text);
          assert.equal(p.unknownCommand, undefined, `Unexpected unknown command in ${starter.name}: ${c.text}`);
        }

        const inst = instantiateBlueprint(roundTripped, { x: 80, y: cursorY });
        cursorY += blueprintBounds(roundTripped).h + 120;

        for (const b of inst.boxes) store.putBox("main", b);
        for (const c of inst.cards) store.putCard("main", c);
        for (const w of inst.wires) store.putWire("main", w);
      }

      const docBeforeRun = store.loadReadOnly("main");
      await store.reactToChange("main", {
        changedCardIds: docBeforeRun.cards.map((c) => c.id),
        origin: "edit",
        cwd: tmp,
      });

      const doc = store.loadReadOnly("main");
      assert.equal(doc.boxes.length, 4);
      assert.equal(doc.cards.length, 17); // 4 + 3 + 5 + 5
      assert.equal(doc.wires.length, 15); // 3 + 2 + 4 + 6

      // Verify Decision Scorecard evaluated /data -> /compute -> ? cleanly to YES
      const scorecardBox = doc.boxes.find((b) => b.title === "Decision Scorecard")!;
      const scorecardMembers = doc.cards.filter((c) => c.boxId === scorecardBox.id);
      const dataCard = scorecardMembers.find((c) => parseCard(c.text).kind === "data")!;
      const computeCard = scorecardMembers.find((c) => parseCard(c.text).kind === "compute")!;
      const gateCard = scorecardMembers.find((c) => parseCard(c.text).kind === "condition")!;

      assert.equal(dataCard.status, "ran");
      assert.equal((dataCard.lastOutput as unknown[]).length, 4);
      assert.equal(computeCard.status, "ran");
      assert.equal((computeCard.lastOutput as unknown[]).length, 2);
      assert.equal(gateCard.status, "ran");
      assert.equal(gateCard.meta?.decision?.result, true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("persists user blueprints in localStorage, finds collision-free spots, and stamps via BlueprintsHost", async () => {
    const storeMap = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => storeMap.get(k) ?? null,
      setItem: (k: string, v: string) => void storeMap.set(k, v),
    };

    assert.equal(BLUEPRINTS_STORAGE_KEY, "tinking:blueprints:v1");
    assert.deepEqual(loadSavedBlueprints(mockStorage), []);

    const custom = STARTER_BLUEPRINTS[3]!;
    saveUserBlueprint({ ...custom, id: "bp_custom_1", name: "My Critique Lens" }, mockStorage);
    assert.equal(loadSavedBlueprints(mockStorage).length, 1);
    assert.equal(loadSavedBlueprints(mockStorage)[0]!.name, "My Critique Lens");
    assert.equal(slugifyBlueprintFilename("My Critique Lens!"), "my-critique-lens.blueprint.json");

    deleteUserBlueprint("bp_custom_1", mockStorage);
    assert.equal(loadSavedBlueprints(mockStorage).length, 0);

    // Collision-free spot placement + stampBlueprint sync order & holdRun behavior
    const synced: Array<Record<string, unknown>> = [];
    let selectedBoxes: string[] = [];
    let selectedCards: string[] = [];
    let undoRecorded: { count: number; before: number } | null = null;
    const toasts: string[] = [];
    const liveDoc: Pick<FieldDocument, "boxes" | "cards" | "wires" | "revision"> = {
      revision: 12,
      boxes: [],
      cards: [],
      wires: [],
    };

    const host: BlueprintsHost = {
      doc: () => liveDoc,
      selection: () => ({ boxId: null, cardIds: [] }),
      viewWorldRect: () => ({ x: 0, y: 0, w: 1400, h: 900 }),
      sync: async (req) => {
        synced.push(req);
        if (req.action === "put_box") liveDoc.boxes.push(req.box as never);
        if (req.action === "put_card") liveDoc.cards.push(req.card as never);
        if (req.action === "put_wire") liveDoc.wires.push(req.wire as never);
        liveDoc.revision = (liveDoc.revision ?? 0) + 1;
      },
      recordUndoGroup: (count, before) => {
        undoRecorded = { count, before };
      },
      selectStamped: (bIds, cIds) => {
        selectedBoxes = bIds;
        selectedCards = cIds;
      },
      chooseFile: () => {},
      toast: (msg) => toasts.push(msg),
    };

    const firstDrop = await stampBlueprint(host, STARTER_BLUEPRINTS[1]!); // Scheduled Pulse Monitor
    const secondSpot = findOpenBlueprintSpot(liveDoc, { x: 0, y: 0, w: 1400, h: 900 }, 1100, 356);
    assert.notDeepEqual(
      secondSpot,
      { x: firstDrop.bounds.x, y: firstDrop.bounds.y },
      "Second drop must find a non-overlapping spot",
    );

    // /every, /sh, and /ai cards in Scheduled Pulse Monitor all synced with holdRun: true
    const cardSyncs = synced.filter((s) => s.action === "put_card");
    assert.equal(cardSyncs.length, 3);
    assert.ok(cardSyncs.every((s) => s.holdRun === true));
    assert.deepEqual(undoRecorded, { count: 6, before: 12 }); // 1 box + 3 cards + 2 wires
    assert.equal(selectedBoxes.length, 1);
    assert.equal(selectedCards.length, 3);
    assert.deepEqual(toasts, ["Dropped “Scheduled Pulse Monitor”"]);
  });
});

const browserBin = [
  process.env.TINKING_TEST_BROWSER || "",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].find((p) => p && fs.existsSync(p));

describe(
  "Blueprints Drawer, Save Dialog, and .blueprint.json Drop (headless browser)",
  { skip: browserBin ? false : "no Chromium-family browser installed" },
  () => {
    const APP_PORT = Number(process.env.BP_TEST_PORT) || 7591;
    const CDP_PORT = APP_PORT + 1;
    const repoRoot = path.resolve(import.meta.dirname, "../..");
    let app: WebServerHandle;
    let browser: ChildProcess | null = null;
    let ws: WebSocket;
    let tmp = "";
    let msgId = 0;
    const waiting = new Map<number, (v: Record<string, unknown>) => void>();
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

    function cdp(method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
      return new Promise((resolve) => {
        waiting.set(++msgId, resolve);
        ws.send(JSON.stringify({ id: msgId, method, params }));
      });
    }
    async function js<T = unknown>(expression: string): Promise<T> {
      const r = (await cdp("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true,
      })) as {
        result?: { value?: T };
        exceptionDetails?: { text?: string; exception?: { description?: string } };
      };
      if (r.exceptionDetails) {
        throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || "evaluate failed");
      }
      return r.result?.value as T;
    }
    async function until<T>(expression: string, what: string, ms = 10000): Promise<T> {
      const t0 = Date.now();
      for (;;) {
        const v = await js<T>(expression);
        if (v) return v;
        if (Date.now() - t0 > ms) {
          throw new Error(`Timed out waiting for ${what} (toast: ${await js("document.getElementById('toast')?.textContent")})`);
        }
        await sleep(40);
      }
    }

    before(async () => {
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-bp-browser-"));
      process.env.TINKING_APP_HTML = path.join(repoRoot, "dist/canvas.html");
      app = await startWebServer({ dataDir: path.join(tmp, "data"), port: APP_PORT, cwd: tmp });
      browser = spawn(
        browserBin!,
        [
          "--headless=new",
          `--remote-debugging-port=${CDP_PORT}`,
          `--user-data-dir=${path.join(tmp, "profile")}`,
          "--window-size=1280,860",
          "--no-first-run",
          "--no-default-browser-check",
          "about:blank",
        ],
        { stdio: "ignore" },
      );
      let tabs: Array<{ type: string; webSocketDebuggerUrl: string }> | null = null;
      for (let i = 0; i < 60 && !tabs; i++) {
        await sleep(200);
        tabs = await fetch(`http://127.0.0.1:${CDP_PORT}/json`)
          .then((r) => r.json() as Promise<typeof tabs>)
          .catch(() => null);
      }
      ws = new WebSocket(tabs!.find((t) => t.type === "page")!.webSocketDebuggerUrl);
      await new Promise((r) => (ws.onopen = r));
      ws.onmessage = (m) => {
        const d = JSON.parse(String(m.data)) as {
          id?: number;
          result?: Record<string, unknown>;
          error?: Record<string, unknown>;
        };
        if (d.id && waiting.has(d.id)) {
          waiting.get(d.id)!(d.result ?? d.error ?? {});
          waiting.delete(d.id);
        }
      };
      await cdp("Page.enable");
      await cdp("Runtime.enable");
      await cdp("Emulation.setDeviceMetricsOverride", {
        width: 1280,
        height: 860,
        deviceScaleFactor: 1,
        mobile: false,
      });
    });

    after(async () => {
      try {
        ws?.close();
      } catch {
        // ignore
      }
      if (browser && browser.exitCode === null) {
        browser.kill();
        await new Promise((r) => browser!.once("exit", r));
      }
      await app?.close();
      fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    });

    it("opens via Shift+B, drops Starter Recipe, saves Box as Blueprint, and drops .blueprint.json file at cursor", async () => {
      await cdp("Page.navigate", { url: `http://127.0.0.1:${APP_PORT}/?field=main` });
      await until(`!!document.getElementById("canvas-viewport")`, "canvas ready");
      await sleep(350);

      // 1. Shift+B opens Blueprints & Starter Recipes sheet
      await cdp("Input.dispatchKeyEvent", {
        type: "keyDown",
        key: "B",
        code: "KeyB",
        modifiers: 8,
        windowsVirtualKeyCode: 66,
      });
      await cdp("Input.dispatchKeyEvent", {
        type: "keyUp",
        key: "B",
        code: "KeyB",
        modifiers: 8,
        windowsVirtualKeyCode: 66,
      });
      await until(`!!document.querySelector("#blueprints-dialog[open]")`, "Blueprints drawer open");
      assert.equal(await js(`document.querySelectorAll("#blueprints-dialog .bp-card").length`), 4);

      // 2. Click "Drop onto Thought" on Decision Scorecard
      await js(
        `[...document.querySelectorAll("#blueprints-dialog .bp-card")].find((c) => c.textContent.includes("Decision Scorecard")).querySelector("button.btn.primary").click()`,
      );
      await until(
        `document.querySelectorAll(".field-box").length === 1 && document.querySelectorAll(".field-card").length === 4 && document.querySelectorAll("#wire-layer .wire-group").length === 3 && /Dropped “Decision Scorecard”/.test(document.getElementById("toast")?.textContent ?? "")`,
        "Decision Scorecard stamped onto canvas with wires and toast",
      );

      // 3. Selected Box exposes quiet "Blueprint" button beside "Style"
      await until(`!!document.querySelector(".field-box.selected [data-box-blueprint]")`, "Box Blueprint button");
      await js(`document.querySelector(".field-box.selected [data-box-blueprint]").click()`);
      await until(`!!document.querySelector("#bp-save-dialog[open]")`, "Save as Blueprint dialog");
      await js(`(() => {
        const inp = document.querySelector("#bp-save-dialog input[aria-label='Blueprint name']");
        inp.value = "Team Quarterly Scorecard";
        inp.dispatchEvent(new Event("input", { bubbles: true }));
        document.querySelector("#bp-save-dialog button[type='submit']").click();
      })()`);
      await until(`!document.querySelector("#bp-save-dialog")`, "Save dialog closed");

      const storedCount = await js<number>(
        `JSON.parse(localStorage.getItem("tinking:blueprints:v1") || "[]").length`,
      );
      assert.equal(storedCount, 1);

      // 4. Simulate drag-and-drop of a .blueprint.json file onto the canvas at cursor (480, 360)
      await js(`(() => {
        const bp = {
          kind: "tinking.blueprint",
          version: 1,
          id: "bp_dropped_file",
          name: "Dropped Quick Lens",
          description: "From drag and drop",
          createdAt: "2026-12-27T00:00:00.000Z",
          boxes: [],
          cards: [
            { relId: "c1", text: "**Dropped Note**\\nLanded at cursor", dx: 0, dy: 0, w: 248, h: 98, color: "butter", boxRelId: null }
          ],
          wires: []
        };
        const file = new File([JSON.stringify(bp)], "quick-lens.blueprint.json", { type: "application/json" });
        const dt = new DataTransfer();
        dt.items.add(file);
        const ev = new DragEvent("drop", { bubbles: true, cancelable: true, clientX: 480, clientY: 360, dataTransfer: dt });
        window.dispatchEvent(ev);
      })()`);
      await until(`document.querySelectorAll(".field-card").length === 5`, "dropped .blueprint.json card stamped");
      await until(`!!document.getElementById("bp-register-offer")`, "offer to register dropped blueprint");
      await js(`document.querySelector("#bp-register-offer .btn.primary").click()`);
      await until(
        `JSON.parse(localStorage.getItem("tinking:blueprints:v1") || "[]").length === 2`,
        "dropped blueprint registered in Your Blueprints",
      );
    });
  },
);
