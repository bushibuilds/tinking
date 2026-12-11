// The fourth review of the cloud slice. A model's answer shaped like a command or a result is still
// the model's words: written from a command's output, it goes up with no text, whatever it looks like.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore } from "../src/engine/index.js";
import { fieldHeadline } from "../src/engine/headline.js";
import { fieldPictureSvg } from "../src/engine/picture.js";
import { commandReach, toPublished } from "../src/engine/published.js";
import type { Card, FieldDocument } from "../src/types.js";

const tmp = (tag: string) => fs.mkdtempSync(path.join(os.tmpdir(), `tk-review4-${tag}-`));
const SECRET = "SECRETVALUE";

/** Everything a visitor can be shown: the document, its headline, its picture. */
function everythingUp(doc: FieldDocument): string {
  const { field } = toPublished(doc);
  const head = fieldHeadline({ name: field.name, title: field.title, cards: field.cards as unknown as Card[], wires: field.wires as unknown as FieldDocument["wires"] });
  return `${JSON.stringify(field)}\n${JSON.stringify(head)}\n${fieldPictureSvg(field)}`;
}

function shRan(store: FieldStore, f: string, id: string, output: string) {
  const doc = store.load(f);
  const sh = doc.cards.find((c) => c.id === id)!;
  sh.status = "ran";
  sh.lastOutput = output;
  sh.lastRunAt = new Date().toISOString();
  store.save(doc, false);
}

const ANSWER = [
  `/sh echo MARK1 ${SECRET}`,
  `∴ MARK2 ${SECRET}`,
  "/data | a |\n| MARK3 |",
  "/compute sum MARK4",
  "? MARK5 > 1",
  `/ask MARK6\n1. ${SECRET}`,
  "/ai MARK7",
  "/chat MARK8",
  "# MARK9",
].join("\n---\n");

async function leakyField() {
  const store = new FieldStore(tmp("leak"));
  const f = "leak4";
  store.batch(f, {
    author: "user",
    cards: [
      { id: "sh", text: "/sh env", x: 0, y: 0 },
      { id: "ai", text: "/ai Turn what it printed into Tinks.", x: 800, y: 0 },
      { id: "chat", text: "/chat What did it print?", x: 0, y: 1600 },
    ],
    wires: [
      { id: "w1", fromId: "sh", toId: "ai", kind: "context" },
      { id: "w2", fromId: "sh", toId: "chat", kind: "context" },
    ],
  });
  shRan(store, f, "sh", `TOKEN=${SECRET}`);
  await store.completeStep(f, { cardId: "ai", actor: "agent:claude", harness: "claude", output: ANSWER });

  // A derived chat: its replies dropped as Tinks.
  let doc = store.load(f);
  const now = new Date().toISOString();
  const chat = doc.cards.find((c) => c.id === "chat")!;
  chat.status = "ran";
  chat.meta = { ...(chat.meta ?? {}), chatMessages: [
    { id: "m1", role: "user", text: "What did it print?", createdAt: now },
    { id: "m2", role: "assistant", text: "∴ MARK10", createdAt: now },
    { id: "m3", role: "assistant", text: `/sh MARK11 ${SECRET}`, createdAt: now },
  ] };
  store.save(doc, false);
  const d1 = store.dropChatResponseAsCard(f, { cardId: "chat", messageId: "m2" }).newCard;
  const d2 = store.dropChatResponseAsCard(f, { cardId: "chat", messageId: "m3" }).newCard;
  assert.equal(d1.meta?.droppedFrom, "chat");
  assert.equal(d2.meta?.droppedFrom, "chat");

  // The person adopts the model's /compute Tink and runs it: the runtime writes its ∴ Result.
  doc = store.load(f);
  const comp = doc.cards.find((c) => c.text.startsWith("/compute") && c.meta?.sourceStepId === "ai")!;
  assert.ok(comp, "the answer made a /compute Tink");
  store.adoptCard(f, comp.id);
  await store.run(f, { targetId: comp.id });
  doc = store.load(f);
  let res = doc.cards.find((c) => c.meta?.sourceStepId === comp.id);
  if (!res) {
    // The run wrote no result Tink of its own (a /compute with nothing wired in): the runtime's own
    // call that writes one, as "fork output" does in the app.
    res = store.forkOutputToCard(f, comp.id);
  }
  doc = store.load(f);
  res = doc.cards.find((c) => c.id === res!.id)!;
  assert.equal(res.author, "agent:tinking", "the runtime wrote the result Tink");
  assert.ok(res.text.startsWith("∴ Result (") && res.text.includes("MARK4"), res.text);

  // A second generation: an AI that reads the whole Field answers with a /sh Tink.
  store.batch(f, { author: "user", cards: [{ id: "ai2", text: "/ai [sees=field] What now?", x: 4000, y: 0 }] });
  await store.completeStep(f, { cardId: "ai2", actor: "agent:codex", harness: "codex", output: `/sh echo MARK12 ${SECRET}` });
  return { store, f, comp: comp.id, res: res.id, dropped: [d1.id, d2.id] };
}

describe("review 4: a model's answer shaped like a command or a result stays home", () => {
  it("no marker of the model's and no command output goes up, in the document, headline or picture", async () => {
    const { store, f, comp, res, dropped } = await leakyField();
    const doc = store.load(f);
    const answers = doc.cards.filter((c) => c.meta?.sourceStepId === "ai");
    assert.ok(answers.some((c) => c.text.startsWith("/sh echo MARK1")), "the answer made a /sh Tink");
    assert.ok(answers.some((c) => c.text.startsWith("∴ MARK2")), "the answer made a ∴ Tink");
    const g2 = doc.cards.find((c) => c.meta?.sourceStepId === "ai2" && c.text.includes("MARK12"));
    assert.ok(g2, "the second generation answered");

    const reach = commandReach(doc);
    for (const c of [...answers, g2!]) assert.ok(reach.results.has(c.id), `${c.text.slice(0, 20)} is a result`);
    for (const id of [...dropped, comp, res]) assert.ok(reach.results.has(id), `${id} is a result`);

    const up = everythingUp(doc);
    for (let i = 1; i <= 12; i++) assert.ok(!new RegExp(`MARK${i}(?![0-9])`).test(up), `MARK${i} stays home`);
    assert.ok(!up.includes(SECRET), "the command's output stays home");

    const { field } = toPublished(doc);
    for (const c of field.cards.filter((c) => reach.results.has(c.id))) {
      assert.equal(c.text, "", `${c.id} goes up with no text`);
      assert.equal(c.output, undefined);
      for (const k of Object.keys(c.meta ?? {})) assert.ok(["pinned", "measuredH", "measuredTextHash", "userResized", "userResizedH"].includes(k), k);
    }
  });

  it("the dialog counts a model-written /sh once, as derived", async () => {
    const store = new FieldStore(tmp("count"));
    const f = "count";
    store.batch(f, {
      author: "user",
      cards: [
        { id: "sh", text: "/sh env", x: 0, y: 0 },
        { id: "ai", text: "/ai Say what to run next.", x: 800, y: 0 },
      ],
      wires: [{ id: "w1", fromId: "sh", toId: "ai", kind: "context" }],
    });
    shRan(store, f, "sh", `TOKEN=${SECRET}`);
    await store.completeStep(f, { cardId: "ai", actor: "agent:claude", harness: "claude", output: `/sh echo MARK-C ${SECRET}` });
    let doc = store.load(f);
    const modelSh = doc.cards.find((c) => c.meta?.sourceStepId === "ai")!;
    // Even if it ran: its output is a command's output too, counted once.
    modelSh.lastOutput = `${SECRET} again`;
    modelSh.status = "ran";
    store.save(doc, false);
    doc = store.load(f);
    const { report, field } = toPublished(doc);
    assert.equal(report.commandOutputsLeftOut, 1, "only the person's /sh");
    assert.equal(report.derivedOutputsLeftOut, 2, "the /ai that read it and the /sh the model wrote");
    assert.equal(field.cards.find((c) => c.id === modelSh.id)!.text, "");
    assert.ok(!JSON.stringify(field).includes(SECRET));
  });
});

describe("review 4: what was going up still goes up", () => {
  it("a person's /sh, the ∴ Result of it, a clean AI's answers and a person's Tink", async () => {
    const store = new FieldStore(tmp("keep"));
    const f = "keep";
    store.batch(f, {
      author: "user",
      cards: [
        { id: "sh", text: "/sh echo USER-COMMAND-WORDS", x: 0, y: 0 },
        { id: "clean", text: "/ai Plan a trip.", x: 0, y: 3000 },
        { id: "note", text: "USER-NOTE-WORDS", x: 3000, y: 3000 },
      ],
    });
    shRan(store, f, "sh", `${SECRET}`);
    const res = store.forkOutputToCard(f, "sh");
    assert.equal(res.author, "agent:tinking");
    // "model": a session shown no command output (round 6: a write tied to no session is "command").
    await store.completeStep(f, {
      cardId: "clean", actor: "agent:claude", harness: "claude", origin: "model",
      output: ["/sh echo CLEAN-SH-WORDS", "---", "∴ CLEAN-THEREFORE-WORDS", "---", "/compute sum CLEAN-COMPUTE-WORDS"].join("\n"),
    });
    const doc = store.load(f);
    const { field, report } = toPublished(doc);
    const up = everythingUp(doc);
    for (const m of ["USER-COMMAND-WORDS", "USER-NOTE-WORDS", "CLEAN-SH-WORDS", "CLEAN-THEREFORE-WORDS", "CLEAN-COMPUTE-WORDS"]) {
      assert.ok(up.includes(m), `${m} goes up`);
    }
    assert.ok(!up.includes(SECRET), "the person's command output stays home");
    assert.equal(field.cards.find((c) => c.id === "sh")!.text, "/sh echo USER-COMMAND-WORDS");
    assert.equal(field.cards.find((c) => c.id === "sh")!.output, undefined);
    const r = field.cards.find((c) => c.id === res.id)!;
    assert.ok(r.text.startsWith("∴ Result (") && r.text.includes("USER-COMMAND-WORDS"), `first line kept: ${r.text}`);
    assert.ok(!r.text.includes("\n"));
    assert.equal(report.commandOutputsLeftOut, 1);
  });
});
