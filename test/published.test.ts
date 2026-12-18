import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore } from "../src/engine/index.js";
import { parseCard } from "../src/engine/parser.js";
import { pageStep } from "../src/engine/hash.js";
import { handleAppSync } from "../src/mcp/sync.js";
import {
  PUBLISH_LIMITS,
  PublishRefusal,
  leakKinds,
  parsePublished,
  publishedFiles,
  noteOutput,
  publishedToDocument,
  toPublished,
  type PublishedField,
} from "../src/engine/published.js";
import type { Card, FieldDocument } from "../src/types.js";

const T = "2026-12-01T10:00:00.000Z";
const IMG = "a1b2c3d4e5-photo.png";
const PREVIEW = "0123456789-preview.jpg";
const VIDEO = "abcdef0123-x-123.mp4";

function card(id: string, text: string, x: number, y: number, extra: Partial<Card> = {}): Card {
  return {
    id, x, y, w: 248, h: 98, text, color: "paper", boxId: null, locked: false,
    author: "user", adoptedHash: "f".repeat(64), status: "idle", lastOutput: null,
    lastError: "boom", lastRunAt: T, createdAt: T, updatedAt: T,
    ...extra,
  };
}

/** A rich synthetic Field: every kind of Tink the contract names. */
function richField(): FieldDocument {
  const receipt = { actor: "agent:claude", sessionId: "sess-secret-1", costUsd: 0.42, wave: 1, durationMs: 900 };
  return {
    version: 1, revision: 7, name: "rich-field", title: "A rich Field", updatedAt: T,
    autoDispatchPaused: false,
    defaults: { claude: { model: "opus" } },
    backdrop: { color: "#ebe6da" },
    camera: { x: 12, y: 34, zoom: 0.8 },
    boxes: [{ id: "box1", title: "Plans", x: -20, y: -20, w: 900, h: 600, color: "sky", locked: true, author: "user" }],
    cards: [
      card("note", "# Plans\nA plain note about the week.", 0, 0, { boxId: "box1" }),
      card("check", "Todo\n- [x] write\n- [ ] ship", 300, 0, { boxId: "box1", color: "sage" }),
      card("data", "/data\n| item | qty |\n| --- | --- |\n| a | 3 |", 0, 200, {
        color: "sky", status: "ran", lastOutput: [{ item: "a", qty: 3 }],
        meta: { measuredH: 140, measuredTextHash: "a".repeat(64), measuredHasOutput: true, scope: { mode: "field", count: 3 } },
      }),
      card("compute", "/compute sum qty", 300, 200, { color: "sky", status: "ran", lastOutput: 3, meta: { runPid: 999 } }),
      card("cond", "? value > 2", 600, 200, { color: "butter", status: "ran", lastOutput: true, meta: { decision: { result: true, detail: "value is 3" } } }),
      card("ask", "/ask Ship it?\n1. Yes\n2. No", 0, 400, {
        color: "butter", status: "ran", lastOutput: "Yes",
        meta: { askOptions: [{ index: 1, label: "Yes" }, { index: 2, label: "No" }], selectedOption: "Yes" },
      }),
      card("ai", "/ai Summarise the plan", 300, 400, {
        color: "lavender", status: "ran", lastOutput: "Two Tinks below.",
        meta: { answerOnField: true, receipt, sessionId: "sess-secret-1", sessionHarness: "claude", lastSentContextHash: "x" },
      }),
      card("ans1", "First point", 300, 520, { author: "agent:claude", meta: { sourceStepId: "ai", sourceTurn: 1 } }),
      card("ans2", "Second point", 560, 520, { author: "agent:claude", meta: { sourceStepId: "ai", sourceTurn: 1, farLines: true } }),
      card("chat", "/chat Pricing ideas", 0, 700, {
        meta: {
          chatMessages: [
            { id: "c1", role: "user", text: "What should it cost?", createdAt: T, harness: "claude", model: "opus" },
            { id: "c2", role: "assistant", text: "Start at five.", createdAt: T, durationMs: 1200 },
          ],
          sessionId: "sess-chat",
        },
      }),
      card("sh", "/sh git status", 600, 700, {
        color: "peach", status: "ran", lastOutput: "On branch main\n/\u0055sers/alex/secret/",
        meta: { shell: { command: "git status", exitCode: 0, stdout: "On branch main", cwd: "/\u0055sers/alex/x" }, runPid: 1234 },
      }),
      card("img", "photo.png", 0, 900, {
        meta: {
          imageCardMode: "frameless",
          attachments: [{ assetId: IMG, name: "photo.png", mimeType: "image/png", sizeBytes: 1234, kind: "image", createdAt: T }],
        },
      }),
      card("link", "https://example.com/post", 300, 900, {
        meta: {
          unfurls: {
            "https://example.com/post": {
              url: "https://example.com/post", domain: "example.com", kind: "webpage", title: "A post",
              description: "About things", siteName: "Example", previewAssetId: PREVIEW,
              remoteMediaUrl: "https://cdn.example.com/x.jpg", readableText: "Long article text for AI", fetchedAt: T,
            },
          },
        },
      }),
      card("social", "https://x.com/a/status/123", 600, 900, {
        meta: {
          unfurls: {
            "https://x.com/a/status/123": {
              url: "https://x.com/a/status/123", domain: "x.com", kind: "social", title: "A post on X", previewAssetId: null,
              social: { platform: "x", authorName: "A", authorHandle: "@a", text: "hello", publishedAt: "2026-11-01", stats: "3 likes", videoAssetId: VIDEO } as never,
              fetchedAt: T,
            },
          },
        },
      }),
    ],
    wires: [
      { id: "w1", fromId: "data", toId: "compute", kind: "flow", label: "rows", author: "user", armedHash: "e".repeat(64) },
      { id: "w2", fromId: "compute", toId: "cond", kind: "flow", label: "", author: "user", armedHash: null },
      { id: "w3", fromId: "cond", toId: "ask", kind: "yes", label: "yes", author: "user", armedHash: null, fromSide: "bottom", toSide: "top" },
      { id: "w4", fromId: "box1", toId: "ai", kind: "context", label: "", author: "user", armedHash: null },
    ],
    strokes: [{ id: "ink1", c: "#dc2626", w: 4.5, pts: [10, 10, 40, 60, 90, 20] }],
  };
}

const NEVER_KEYS = [
  "author", "adoptedHash", "armedHash", "receipt", "costUsd", "sessionId", "sessionHarness", "runPid", "lastError",
  "lastRunAt", "createdAt", "updatedAt", "defaults", "camera", "scope", "shell", "locked", "revision", "fetchedAt",
  "readableText", "lastSentContextHash", "lastOutput",
];

function allKeys(v: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) for (const x of v) allKeys(x, out);
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { out.add(k); allKeys(x, out); }
  return out;
}

function minimal(extra: Record<string, unknown> = {}, cardExtra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    published: 1, name: "f", title: "F",
    cards: [{ id: "a", x: 0, y: 0, w: 100, h: 50, text: "hi", color: "paper", boxId: null, ...cardExtra }],
    boxes: [], wires: [], ...extra,
  };
}

describe("published Field: round trip (proof a)", () => {
  it("goes up and comes back equal, with nothing it must not carry", () => {
    const { field, files, report } = toPublished(richField());
    const json = JSON.stringify(field);
    const back = parsePublished(json);
    assert.deepEqual(back, field, "toPublished -> JSON -> parsePublished is the same object");

    const sh = field.cards.find((c) => c.id === "sh")!;
    assert.equal(sh.output, undefined, "a command Tink goes up with no output");
    assert.equal(sh.status, undefined, "and rests as idle");
    assert.equal(sh.meta, undefined, "its shell meta stays");
    assert.ok(!json.includes("/\u0055sers/alex"), "what /sh printed is nowhere in the JSON");

    const keys = allKeys(field);
    for (const k of NEVER_KEYS) assert.ok(!keys.has(k), `never goes up: ${k}`);
    assert.ok(!json.includes("sess-"), "no session ids");
    assert.ok(!json.includes("cdn.example.com"), "no remote image address when a preview is stored");

    assert.deepEqual(publishedFiles(field).sort(), [IMG, PREVIEW, VIDEO].sort());
    assert.deepEqual(files.map((f) => f.assetId).sort(), [IMG, PREVIEW, VIDEO].sort());
    assert.deepEqual(files.find((f) => f.assetId === IMG), { assetId: IMG, name: "photo.png", mimeType: "image/png", sizeBytes: 1234 });
    assert.equal(files.find((f) => f.assetId === PREVIEW)!.mimeType, "image/jpeg");

    assert.equal(report.tinks, 14);
    assert.equal(report.wires, 4);
    assert.equal(report.boxes, 1);
    assert.equal(report.tables, 2, "/data and /compute go with their results");
    assert.equal(report.chats, 1);
    assert.equal(report.commandOutputsLeftOut, 1);
    assert.equal(report.docBytes, Buffer.byteLength(json));
    assert.equal(report.fileBytes, 1234);
    assert.deepEqual(report.warnings, [], "the /sh output was not scanned because it does not go up");

    // Display meta that does go up.
    const byId = new Map(field.cards.map((c) => [c.id, c]));
    assert.deepEqual(byId.get("cond")!.meta!.decision, { result: true, detail: "value is 3" });
    assert.equal(byId.get("ask")!.meta!.selectedOption, "Yes");
    assert.equal(byId.get("ans2")!.meta!.sourceStepId, "ai");
    assert.deepEqual(byId.get("chat")!.meta!.chatMessages, [
      { role: "user", text: "What should it cost?" },
      { role: "assistant", text: "Start at five." },
    ]);
    assert.deepEqual(byId.get("data")!.output, [{ item: "a", qty: 3 }]);
    assert.equal(byId.get("data")!.status, "ran");
    assert.equal(field.wires.find((w) => w.id === "w3")!.fromSide, "bottom");
    assert.deepEqual(field.backdrop, { color: "#ebe6da" });
    assert.deepEqual(field.strokes, [{ id: "ink1", c: "#dc2626", w: 4.5, pts: [10, 10, 40, 60, 90, 20] }]);
  });
});

describe("published Field: a plain note's text goes up once", () => {
  const note = (id: string, text: string, extra: Partial<Card> = {}): Card =>
    ({ id, x: 0, y: 0, w: 248, h: 98, text, color: "paper", boxId: null, locked: false, author: "user", adoptedHash: null, status: "ran", lastOutput: text, lastError: null, lastRunAt: null, createdAt: "", updatedAt: "", ...extra }) as Card;
  const doc = (cards: Card[]): FieldDocument => ({ version: 1, name: "notes", camera: { x: 0, y: 0, zoom: 1 }, cards, boxes: [], wires: [] }) as unknown as FieldDocument;

  it("leaves out a note's output when it is its text, and gives it back on the way in; other outputs stay", () => {
    const words = "A long note. ".repeat(400);
    const todo = "Shopping\n- [ ] milk";
    const d = doc([note("n", words), note("t", todo, { lastOutput: { text: todo, todos: [] } as unknown as Card["lastOutput"] }), note("i", "idle note", { status: "idle", lastOutput: null })]);
    const { field, report } = toPublished(d);
    const n = field.cards.find((c) => c.id === "n")!;
    assert.equal(n.output, undefined);
    assert.equal(n.status, "ran");
    assert.ok(report.docBytes < words.length * 1.2, `the text counts once (${report.docBytes} bytes for ${words.length} characters)`);
    assert.deepEqual(field.cards.find((c) => c.id === "t")!.output, { text: todo, todos: [] }, "a checklist's output is its own");
    const back = publishedToDocument(parsePublished(JSON.stringify(field)));
    assert.deepEqual(back.cards.map((c) => [c.id, c.lastOutput]), [["n", words], ["t", { text: todo, todos: [] }], ["i", null]]);
    assert.equal(noteOutput("/sh ls", "/sh ls", "ran"), false, "a command keeps its output");
  });

  it("a Field published before, with the text twice, opens exactly as before", () => {
    const words = "Old note words.";
    const before = { ...toPublished(doc([note("n", words)])).field };
    before.cards = before.cards.map((c) => ({ ...c, output: words }));
    const back = publishedToDocument(parsePublished(JSON.stringify(before)));
    const now = publishedToDocument(parsePublished(JSON.stringify(toPublished(doc([note("n", words)])).field)));
    assert.deepEqual(back, now);
    assert.equal(back.cards[0]!.lastOutput, words);
  });
});

describe("published Field: hostile input (proof b)", () => {
  const refuses = (name: string, raw: unknown) =>
    it(`refuses ${name}`, () => assert.throws(() => parsePublished(raw as string), PublishRefusal));

  refuses("text that is not JSON", "{nope");
  refuses("JSON that is not an object", "[1,2,3]");
  refuses("a string", JSON.stringify("hello"));
  refuses("published: 2", JSON.stringify(minimal({ published: 2 })));
  refuses("a name that is not a slug", JSON.stringify(minimal({ name: "../etc" })));
  refuses("2001 Tinks", JSON.stringify(minimal({
    cards: Array.from({ length: 2001 }, (_, i) => ({ id: `c${i}`, x: 0, y: 0, w: 10, h: 10, text: "", color: "paper", boxId: null })),
  })));
  refuses("a document over the byte limit", JSON.stringify(minimal({ pad: "x".repeat(PUBLISH_LIMITS.docBytes) })));
  refuses("duplicate ids", JSON.stringify(minimal({
    cards: [
      { id: "a", x: 0, y: 0, w: 10, h: 10, text: "", color: "paper", boxId: null },
      { id: "a", x: 0, y: 0, w: 10, h: 10, text: "", color: "paper", boxId: null },
    ],
  })));
  refuses("an id shared by a Tink and a wire", JSON.stringify(minimal({ wires: [{ id: "a", fromId: "a", toId: "a", kind: "flow" }] })));
  refuses("an id with a slash", JSON.stringify(minimal({}, { id: "a/b" })));
  refuses("an id longer than 80", JSON.stringify(minimal({}, { id: "x".repeat(81) })));
  refuses("an id of __proto__", JSON.stringify(minimal({}, { id: "__proto__" })));
  refuses("a __proto__ key", '{"published":1,"name":"f","title":"F","cards":[],"boxes":[],"wires":[],"__proto__":{"x":1}}');
  refuses("a constructor key deep in an output", '{"published":1,"name":"f","title":"F","boxes":[],"wires":[],"cards":[{"id":"a","x":0,"y":0,"w":1,"h":1,"text":"","color":"paper","boxId":null,"output":{"rows":[{"constructor":1}]}}]}');
  refuses("a prototype key in meta", '{"published":1,"name":"f","title":"F","boxes":[],"wires":[],"cards":[{"id":"a","x":0,"y":0,"w":1,"h":1,"text":"","color":"paper","boxId":null,"meta":{"prototype":{}}}]}');
  refuses("a NaN position (as a value)", minimal({}, { x: NaN }));
  refuses("an Infinity size (as a value)", minimal({}, { w: Infinity }));
  refuses("a Tink with no text", JSON.stringify(minimal({}, { text: 5 })));
  refuses("nesting deeper than a Field has", `{"published":1,"name":"f","title":"F","cards":[],"x":${"[".repeat(500)}${"]".repeat(500)}}`);
  refuses("6001 wires", JSON.stringify(minimal({ wires: Array.from({ length: 6001 }, (_, i) => ({ id: `w${i}`, fromId: "a", toId: "a", kind: "flow" })) })));
  refuses("an ink stroke with too many numbers", JSON.stringify(minimal({ strokes: [{ id: "s", c: "#000000", w: 1, pts: Array(20002).fill(1) }] })));
  refuses("a box with no size", JSON.stringify(minimal({ boxes: [{ id: "b", x: 0, y: 0, title: "" }] })));

  it("clamps 1e308 and huge sizes", () => {
    const p = parsePublished(JSON.stringify(minimal({}, { x: 1e308, y: -1e308, w: 1e308, h: 0 })));
    assert.deepEqual([p.cards[0]!.x, p.cards[0]!.y, p.cards[0]!.w, p.cards[0]!.h], [1e7, -1e7, 20000, 1]);
  });

  it("cleans an unknown colour to paper", () => {
    assert.equal(parsePublished(JSON.stringify(minimal({}, { color: "url(javascript:alert(1))" }))).cards[0]!.color, "paper");
  });

  it("drops an asset id with ../ and a preview address with a script", () => {
    const p = parsePublished(JSON.stringify(minimal({}, {
      meta: {
        attachments: [{ assetId: "0123456789-../../etc", name: "x", mimeType: "image/png", sizeBytes: 1, kind: "image" }],
        unfurls: {
          a: { url: "https://a.com/", domain: "a.com", kind: "image", title: "", previewAssetId: "../x" },
          b: { url: "javascript:alert(1)", domain: "x", kind: "webpage", title: "" },
        },
      },
    })));
    assert.equal(p.cards[0]!.meta?.attachments, undefined);
    assert.deepEqual(Object.keys(p.cards[0]!.meta!.unfurls!), ["https://a.com/"]);
    assert.equal(p.cards[0]!.meta!.unfurls!["https://a.com/"]!.previewAssetId, null);
    assert.deepEqual(publishedFiles(p), []);
  });

  it("drops a wire to a Tink that is not there, and a wire of an unknown kind", () => {
    const p = parsePublished(JSON.stringify(minimal({
      wires: [
        { id: "w1", fromId: "a", toId: "ghost", kind: "flow" },
        { id: "w2", fromId: "a", toId: "a", kind: "teleport" },
      ],
    })));
    assert.deepEqual(p.wires, []);
  });

  it("drops an output over 64 KB, keeping the Tink", () => {
    const p = parsePublished(JSON.stringify(minimal({}, { output: "x".repeat(PUBLISH_LIMITS.outputBytes + 1) })));
    assert.equal(p.cards.length, 1);
    assert.equal(p.cards[0]!.output, undefined);
  });

  it("drops unknown top-level and Tink keys", () => {
    const p = parsePublished(JSON.stringify(minimal({ camera: { x: 1 }, defaults: {}, extra: 1 }, { author: "user", adoptedHash: "x", lastRunAt: T, onclick: "x" })));
    assert.deepEqual(Object.keys(p).sort(), ["boxes", "cards", "name", "published", "title", "wires"]);
    assert.deepEqual(Object.keys(p.cards[0]!).sort(), ["boxId", "color", "h", "id", "text", "w", "x", "y"]);
  });

  it("drops meta.receipt, meta.sessionId, meta.shell", () => {
    const p = parsePublished(JSON.stringify(minimal({}, {
      meta: { receipt: { costUsd: 1 }, sessionId: "s", shell: { stdout: "x" }, scope: { mode: "field" }, pinned: true },
    })));
    assert.deepEqual(p.cards[0]!.meta, { pinned: true });
  });

  it("keeps only role and text of chat messages, at most 200, each at most 20000 chars", () => {
    const msgs = Array.from({ length: 250 }, (_, i) => ({ id: `m${i}`, role: i % 2 ? "assistant" : "user", text: `t${i}`.padEnd(i === 249 ? 30000 : 2, "x"), createdAt: T, model: "m" }));
    const p = parsePublished(JSON.stringify(minimal({}, { meta: { chatMessages: msgs } })));
    const out = p.cards[0]!.meta!.chatMessages!;
    assert.equal(out.length, 200);
    assert.deepEqual(Object.keys(out[0]!).sort(), ["role", "text"]);
    assert.equal(out[199]!.text.length, 20000);
  });

  it("cuts long text, titles and labels; a bad status and a bad backdrop are dropped", () => {
    const p = parsePublished(JSON.stringify(minimal({ title: "t".repeat(500), backdrop: { color: "red" } }, { text: "x".repeat(70000), status: "exploded" })));
    assert.equal(p.title.length, 120);
    assert.equal(p.cards[0]!.text.length, 60000);
    assert.equal(p.cards[0]!.status, undefined);
    assert.equal(p.backdrop, undefined);
  });

  it("keeps a valid anchorTinkId and drops one that does not match any card", () => {
    const kept = parsePublished(JSON.stringify(minimal({ anchorTinkId: "a" })));
    assert.equal(kept.anchorTinkId, "a");
    const dropped = parsePublished(JSON.stringify(minimal({ anchorTinkId: "ghost" })));
    assert.equal(dropped.anchorTinkId, undefined);
  });

  it("a card's boxId that names no box becomes null; a stroke colour that is not hex becomes ink", () => {
    const p = parsePublished(JSON.stringify(minimal({ strokes: [{ id: "s", c: "red;x", w: 2, pts: [0, 0, 1, 1] }] }, { boxId: "nobox" })));
    assert.equal(p.cards[0]!.boxId, null);
    assert.equal(p.strokes![0]!.c, "#1e1e1c");
  });
});

describe("published Field into a document (proof c)", () => {
  it("is all imported, nothing adopted or armed, runs paused, display kept", () => {
    const { field } = toPublished(richField());
    const doc = publishedToDocument(field);
    assert.equal(doc.autoDispatchPaused, true);
    for (const c of doc.cards) {
      assert.equal(c.author, "imported");
      assert.equal(c.adoptedHash, null);
    }
    for (const w of doc.wires) {
      assert.equal(w.author, "imported");
      assert.equal(w.armedHash, null);
    }
    for (const b of doc.boxes) assert.equal(b.author, "imported");
    const data = doc.cards.find((c) => c.id === "data")!;
    assert.equal(data.status, "ran");
    assert.deepEqual(data.lastOutput, [{ item: "a", qty: 3 }]);
    assert.equal(doc.cards.find((c) => c.id === "sh")!.lastOutput, null);
    assert.equal(doc.cards.find((c) => c.id === "chat")!.meta!.chatMessages!.length, 2);
  });

  it("after importPublished nothing in it can run until adopted", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-published-"));
    try {
      const store = new FieldStore(dir);
      const { field } = toPublished(richField());
      const { id, doc } = store.importPublished(field);
      assert.equal(id, "a-rich-field");
      const snap = store.enrich(store.load(id));
      let actionable = 0;
      const page = new Set(doc.cards.filter((c) => pageStep(c)).map((c) => c.id));
      for (const c of doc.cards) {
        if (parseCard(c.text).isActionable) {
          actionable++;
          // A page step (a table in its own words, /compute, ?) only works on the page: it needs no Adopt.
          assert.equal(snap.cardTrust[c.id], page.has(c.id) ? "adopted" : "proposal", `${c.id}`);
        }
      }
      assert.ok(actionable - page.size >= 3 && page.size >= 1, `${actionable} ${page.size}`);
      for (const w of doc.wires) {
        if (w.kind !== "context") assert.equal(snap.wireTrust[w.id], page.has(w.toId) ? "armed" : "unarmed", w.id);
      }
      assert.equal(store.load(id).autoDispatchPaused, true);
      // The attachment's file is not in this store: it says so.
      assert.equal(store.load(id).cards.find((c) => c.id === "img")!.meta!.attachments![0]!.missing, true);
      // A run of the whole Field runs nothing: every runnable Tink waits as a proposal.
      const report = await store.run(id, { cwd: dir });
      // Notes pass their text on as they always do; nothing that can act does anything.
      const acted = report.events.filter((e) => e.kind !== "idea" && !page.has(e.cardId) && (e.status === "ran" || e.status === "running" || e.status === "queued"));
      assert.deepEqual(acted, []);
      assert.ok(report.blockedProposals.length >= 1);
      assert.equal(report.pendingAgentSteps.length, 0);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("the import_published action imports, and refuses what is not a published Field", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tk-published-sync-"));
    try {
      const store = new FieldStore(dir);
      const { field } = toPublished(richField());
      const res = (await handleAppSync(store, { action: "import_published", text: JSON.stringify(field) })) as { field?: string; doc?: FieldDocument };
      assert.equal(res.field, "a-rich-field");
      assert.equal(res.doc!.cards.length, 14);
      const bad = (await handleAppSync(store, { action: "import_published", text: "{}" })) as { refused?: string };
      assert.match(bad.refused ?? "", /not a published thought/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("leak scan (proof d)", () => {
  const cases: Array<[string, Array<"path" | "key">]> = [
    ["see /\u0055sers/alex/notes.txt", ["path"]],
    ["cd /home/dev/project", ["path"]],
    ["C:\\Users\\Alex\\Desktop", ["path"]],
    // Fake keys, written with an escape so no scanner takes them for real ones (they are the same text at run time).
    ["sk-\u0061nt-api03-AAAAAAAAAAAAAAAAAAAA", ["key"]],
    ["token gh\u0070_abcdefghijklmnopqrstuvwxyz0123", ["key"]],
    ["github\u005fpat_11ABCDEFGHIJKLMNOPQRSTUV", ["key"]],
    ["\u0041KIAABCDEFGHIJKLMNOP", ["key"]],
    ["xox\u0062-1234567890-abcdef", ["key"]],
    ["-----BEGIN RSA PRIVATE \u004bEY-----", ["key"]],
    ["API_KEY=abcdefghijklmnop1234", ["key"]],
    ["password: correcthorsebatterystaple", ["key"]],
    // Near misses: ordinary text.
    ["Users/ of the app are happy", []],
    ["https://example.com/home/about/", []],
    ["a~/b and about ~ 5", []],
    ["open ~/Developer/x and ~/.claude/CLAUDE.md", []],
    ["ask-me-anything-every-friday-please", []],
    ["the key: short", []],
    ["monkey: abcdefghijklmnopqrstuvwxyz", []],
    ["We use sk-learn for this", []],
    ["AKIA is a prefix", []],
    ["The password is in the vault", []],
  ];
  for (const [text, want] of cases) {
    it(`${want.length ? want.join("+") : "nothing"} in ${JSON.stringify(text)}`, () => assert.deepEqual(leakKinds(text), want));
  }

  it("fills report.warnings with the Tink's first 60 chars", () => {
    const doc = richField();
    doc.cards.push(card("leak", "Notes from /\u0055sers/alex/Desktop/plan.md and more words to pass sixty characters", 0, 1200));
    doc.cards.push(card("leak2", "/data\n| k |", 0, 1400, { lastOutput: { k: "OPENAI_TOKEN=abcdefghijklmnopqrstuv" } }));
    const { report } = toPublished(doc);
    assert.deepEqual(report.warnings, [
      { cardId: "leak", first: "Notes from /\u0055sers/alex/Desktop/plan.md and more words to pas", kind: "path" },
      { cardId: "leak2", first: "/data\n| k |", kind: "key" },
    ]);
  });
});

describe("toPublished stays within the shape", () => {
  it("a published Field is valid input for itself", () => {
    const { field } = toPublished(richField());
    const again = toPublished(publishedToDocument(field)).field;
    assert.deepEqual(again, field as PublishedField);
  });
});

describe("published Field: a post's video and the Autoplay switch", () => {
  const post = (id: string, meta: Record<string, unknown>, social: Record<string, unknown>) =>
    card(id, `https://x.com/a/status/${id}`, 0, 0, {
      meta: {
        ...meta,
        unfurls: {
          [`https://x.com/a/status/${id}`]: {
            url: `https://x.com/a/status/${id}`, domain: "x.com", kind: "social", title: "A post on X", previewAssetId: PREVIEW,
            social: { platform: "x", authorName: "A", text: "hello", ...social } as never,
            fetchedAt: T,
          },
        },
      } as never,
    });
  const doc = (cards: Card[]): FieldDocument => ({
    version: 1, revision: 1, name: "posts", title: "Posts", updatedAt: T, autoDispatchPaused: false,
    camera: { x: 0, y: 0, zoom: 1 }, boxes: [], wires: [], cards,
  });
  const social = (c: { meta?: { unfurls?: Record<string, { social?: unknown }> } } | undefined) =>
    Object.values(c?.meta?.unfurls ?? {})[0]?.social as Record<string, unknown> | undefined;

  it("keeps videoAutoplay true, the video file and isGif true, and nothing else under those names", () => {
    const { field, files } = toPublished(doc([
      post("1", { videoAutoplay: true }, { videoAssetId: VIDEO, isGif: true, videoUrl: "https://video.twimg.com/a.mp4" }),
      post("2", { videoAutoplay: "yes" }, { videoAssetId: VIDEO, isGif: 1 }),
      post("3", { videoAutoplay: false }, {}),
    ]));
    const back = parsePublished(JSON.stringify(field));
    const [a, b, c] = ["1", "2", "3"].map((id) => back.cards.find((x) => x.id === id));
    assert.equal(a?.meta?.videoAutoplay, true);
    assert.equal(social(a)?.videoAssetId, VIDEO);
    assert.equal(social(a)?.isGif, true);
    assert.equal("videoAutoplay" in (b?.meta ?? {}), false);
    assert.equal("isGif" in (social(b) ?? {}), false);
    assert.equal("videoAutoplay" in (c?.meta ?? {}), false);
    assert.equal(allKeys(field).has("videoUrl"), false);
    assert.ok(!JSON.stringify(field).includes("video.twimg.com"));
    assert.ok(publishedFiles(back).includes(VIDEO));
    assert.ok(files.some((f) => f.assetId === VIDEO));
  });

  it("a command Tink gains nothing by it", () => {
    const { field } = toPublished(doc([card("cmd", "/sh echo hi", 0, 0, { meta: { videoAutoplay: true } })]));
    assert.equal("videoAutoplay" in (field.cards[0]?.meta ?? {}), false);
  });
});
