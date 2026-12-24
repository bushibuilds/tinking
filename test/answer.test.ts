import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore, computeCardTrust, parseCard, compileSubgraph } from "../src/engine/index.js";
import { answerOps, parseAnswer } from "../src/engine/answer.js";
import { pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { resolveScopeMode } from "../src/engine/index.js";
import { farLineOf, farLineCount } from "../src/ui/render.js";
import { lineOptions } from "../src/ui/hints.js";

const withStore = async (fn: (s: FieldStore) => Promise<void>) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "fw-answer-")); try { await fn(new FieldStore(d)); } finally { fs.rmSync(d, { recursive: true, force: true }); } };
const answers = (s: FieldStore, f: string) => s.load(f).cards.filter((c) => c.meta?.sourceStepId === "q");
const overlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("An AI Tink's answer is Tinks on the Field", () => {
  it("reads Tink text: Tinks, a box, lines; anything else is words", () => {
    const t = parseAnswer("one\n<- note: because\n---\n\ntwo\n-> 1\n-> not a tink\n=== group\nthree\n-> 9: nowhere\n===\nfour", (id) => id === "note");
    assert.deepEqual(t.map((x) => x.text), ["one", "two\n-> not a tink", "three", "four"]);
    assert.deepEqual(t.map((x) => x.box), [null, null, "group", null]);
    assert.deepEqual(t[0].lines, [{ into: true, ref: "note", label: "because" }]);
    assert.deepEqual(t[1].lines, [{ into: false, ref: "1", label: "" }]);
    assert.deepEqual(t[2].lines, [], "a number past the last Tink points at nothing");
    assert.deepEqual(parseAnswer("just a sentence.").map((x) => x.text), ["just a sentence."]);
    assert.deepEqual(parseAnswer("  \n---\n"), []);
    assert.deepEqual(parseAnswer("/data\n| a | b |\n| --- | --- |\n| 1 | 2 |").length, 1, "a table's rule is not a break");
  });

  it("lays the reply beside the question, as the agent's, and the question keeps no answer of its own", () => withStore(async (s) => {
    s.putCard("f", { id: "note", text: "no pricing yet", x: 80, y: 80 });
    s.putCard("f", { id: "q", text: "/ai [all] what is missing?", x: 80, y: 300 });
    await s.completeStep("f", { cardId: "q", output: "pricing is the blocker.\n<- note: blocks\n---\n/data\n| item | days |\n| pricing | 1 |\n---\n- [ ] decide pricing", actor: "agent:claude" });
    const doc = s.load("f"), q = doc.cards.find((c) => c.id === "q")!, made = answers(s, "f");
    assert.equal(made.length, 3);
    assert.equal(q.meta?.answerOnField, true);
    assert.ok(!doc.cards.some((c) => c.text.startsWith("∴")), "no result card for an AI Tink");
    for (const c of made) { assert.equal(c.author, "agent:claude"); assert.ok(c.x > q.x, "to the right of the question"); }
    assert.ok(made[0].y < made[1].y && made[1].y < made[2].y && made[0].x === made[2].x, "one column, read top to bottom");
    for (const a of doc.cards) for (const b of doc.cards) if (a.id < b.id) assert.ok(!overlap(a, b), `${a.id} overlaps ${b.id}`);
    assert.ok(doc.wires.some((w) => w.fromId === "q" && w.toId === made[0].id && w.kind === "context" && w.label === "∴"), "one line from the question");
    assert.ok(!doc.wires.some((w) => w.kind === "flow"), "and nothing that could start a run");
    const why = doc.wires.find((w) => w.fromId === "note" && w.toId === made[0].id)!;
    assert.equal(why.label, "blocks"); assert.equal(why.kind, "context");
    for (const w of doc.wires) assert.notEqual(w.author, "user");
    assert.equal(computeCardTrust(made[1], parseCard(made[1].text)), "proposal", "a Tink that can run waits to be adopted");
  }));

  it("run again: what it made is replaced where it stood; what the person edited or wired is kept", () => withStore(async (s) => {
    s.putCard("f", { id: "q", text: "/ai three ideas", x: 80, y: 80 });
    await s.completeStep("f", { cardId: "q", output: "a\n---\nb\n---\nc", actor: "agent:claude" });
    const [a, b, c] = answers(s, "f");
    s.putCard("f", { id: a.id, text: "a, but mine now", author: "user" });                 // edited
    s.putCard("f", { id: "mine", text: "my own note", x: 2000, y: 2000 });
    s.putWire("f", { fromId: b.id, toId: "mine", kind: "context", author: "user" });        // built on
    s.putCard("f", { id: c.id, text: c.text, x: 900, y: 900, author: "agent:claude" }); // only moved
    await s.completeStep("f", { cardId: "q", output: "x", actor: "agent:claude" });
    const doc = s.load("f"), texts = doc.cards.map((k) => k.text);
    assert.ok(texts.includes("a, but mine now") && texts.includes("b"), "the person's two are kept");
    assert.ok(!texts.includes("c"), "the untouched one is replaced");
    const x = doc.cards.find((k) => k.text === "x")!;
    assert.deepEqual([x.x, x.y], [900, 900], "and the new one stands where the old one was moved to");
  }));

  it("a follow-up is a new question: its answer is added and the first answer stays", () => withStore(async (s) => {
    s.putCard("f", { id: "q", text: "/ai first question", x: 80, y: 80 });
    await s.completeStep("f", { cardId: "q", output: "one\n---\ntwo", actor: "agent:claude" });
    s.putCard("f", { id: "q", text: "/ai first question\n\n---\n\nand a follow-up", author: "user" });
    await s.completeStep("f", { cardId: "q", output: "three", actor: "agent:claude" });
    await s.completeStep("f", { cardId: "q", output: "four", actor: "agent:claude" });
    const doc = s.load("f"), made = answers(s, "f");
    assert.deepEqual(made.map((c) => c.text).sort(), ["four", "one", "two"]);
    for (const a of doc.cards) for (const b of doc.cards) if (a.id < b.id) assert.ok(!overlap(a, b), `${a.id} overlaps ${b.id}`);
  }));

  it("a reply cannot write as the person, and an empty one leaves the Field alone", () => withStore(async (s) => {
    s.putCard("f", { id: "q", text: "/ai go", x: 80, y: 80 });
    await s.completeStep("f", { cardId: "q", output: "/sh rm -rf ~", actor: "user" });
    const [sh] = answers(s, "f");
    assert.notEqual(sh.author, "user"); assert.equal(computeCardTrust(sh, parseCard(sh.text)), "proposal");
    await s.completeStep("f", { cardId: "q", output: "  ", actor: "agent:claude" });
    assert.equal(answers(s, "f").length, 1);
  }));

  it("lines stay within what it reads, and never run into the person's Tinks", () => withStore(async (s) => {
    s.putBox("f", { id: "b", title: "mine", x: 60, y: 40, w: 900, h: 500 });
    s.putCard("f", { id: "near", text: "a note in the box", x: 90, y: 100, boxId: "b" });
    s.putCard("f", { id: "q", text: "/ai go", x: 90, y: 260, boxId: "b" });
    s.putCard("f", { id: "far", text: "a note it was not shown", x: 3000, y: 3000 });
    await s.completeStep("f", { cardId: "q", output: "one\n-> near: leans on\n-> far: reaches\n---\ntwo\n<- 1", actor: "agent:claude" });
    const doc = s.load("f"), [one, two] = answers(s, "f");
    assert.ok(doc.wires.some((w) => w.fromId === "near" && w.toId === one.id && w.label === "leans on"), "written as an outgoing line, drawn from the person's Tink");
    assert.ok(!doc.wires.some((w) => w.toId === "near" || w.fromId === "far" || w.toId === "far"), "nothing into the person's Tink, nothing to a Tink out of scope");
    assert.ok(one.text.includes("-> far: reaches"), "a line that points nowhere it may is left as words");
    assert.ok(doc.wires.some((w) => w.fromId === one.id && w.toId === two.id), "its own Tinks join either way");
  }));

  it("what it reads is one word: [all], [box], [wired], [none]", () => {
    const mode = (text: string, boxed = true, wired = false) => resolveScopeMode({ boxId: boxed ? "b" : null } as never, parseCard(text), wired);
    assert.equal(mode("/ai [all] what is this board?"), "field");
    assert.equal(mode("/ai [model=opus, all] hi"), "field");
    assert.equal(mode("/claude [none] hi"), "none");
    assert.equal(mode("/ai [box] hi", true, true), "box");
    assert.equal(mode("/ai [sees=wired all] hi"), "wired", "the long form wins");
    assert.equal(mode("/ai all of these are wrong. why?"), "box", "a word outside the brackets is the question");
    assert.equal(mode("/ai hi", true, true), "wired");
    assert.equal(mode("/ai hi", false), "none", "loose and unwired, it reads nothing");
    assert.equal(mode("/ai [all] hi", false), "field");
    assert.equal(mode("/ai [all] hi", true, true), "field", "[all] wins anywhere");
  });

  it("a run that does not see the whole Field: its tools show what it was shown and hand back nothing else", async () => {
    const root = path.resolve(import.meta.dirname, "../.."), dir = fs.mkdtempSync(path.join(os.tmpdir(), "fw-scope-"));
    const s = new FieldStore(dir);
    s.putBox("f", { id: "b", title: "mine", x: 60, y: 40, w: 900, h: 500 });
    s.putCard("f", { id: "near", text: "the note in its box", x: 90, y: 100, boxId: "b" });
    s.putCard("f", { id: "q", text: "/ai go", x: 90, y: 260, boxId: "b" });
    s.putCard("f", { id: "far", text: "SECRET elsewhere on the Field", x: 3000, y: 3000 });
    s.putCard("other", { id: "o", text: "SECRET on another Field", x: 80, y: 80 });
    const { StdioClientTransport } = await import(pathToFileURL(path.join(root, "node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js")).href);
    const client = new Client({ name: "scope-test", version: "1" }, { capabilities: {} });
    try {
      await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(root, "bin/tinking.mjs"), "mcp", "--data-dir", dir, "--run-card=f:q"], env: { ...process.env } }));
      const call = async (name: string, args: Record<string, unknown>) => JSON.stringify(await client.callTool({ name, arguments: args }));
      const read = await call("field_read", {});
      assert.ok(read.includes("the note in its box") && !read.includes("SECRET"), "reading shows its scope only");
      assert.ok(!(await call("field_read", { field: "other" })).includes("SECRET on another"), "another Field is closed to it");
      for (const t of ["field_list", "field_search"]) assert.ok(!(await call(t, { query: "SECRET" })).includes("SECRET"), `${t} is closed to it`);
      const put = await call("field_put_card", { text: "a Tink it made" });
      assert.ok(!put.includes("SECRET") && put.includes("Done"), "a tool that writes hands back a word, not the Field");
      assert.ok(new FieldStore(dir).load("f").cards.some((c) => c.text === "a Tink it made"), "and what it wrote is on its own Field");
    } finally { await client.close().catch(() => {}); fs.rmSync(dir, { recursive: true, force: true }); }
  });

  it("a line from a Tink elsewhere is a far line; from its box, or from a Tink wired in, it is not", () => withStore(async (s) => {
    s.putBox("f", { id: "b", title: "mine", x: 60, y: 40, w: 900, h: 500 });
    s.putCard("f", { id: "near", text: "in its box", x: 90, y: 100, boxId: "b" });
    s.putCard("f", { id: "q", text: "/ai [all] go", x: 90, y: 260, boxId: "b" });
    s.putCard("f", { id: "far", text: "elsewhere", x: 3000, y: 3000 });
    s.putCard("f", { id: "wired", text: "elsewhere, wired in", x: 3000, y: 3400 });
    s.batch("f", { author: "user", wires: [{ fromId: "wired", toId: "q", kind: "context" }] });
    await s.completeStep("f", { cardId: "q", output: "one\n<- near\n<- far\n<- wired\n---\ntwo\n<- 1", actor: "agent:claude" });
    const doc = s.load("f"), [one, two] = answers(s, "f");
    const idx = { cardById: new Map(doc.cards.map((c) => [c.id, c])), getIncidentWires: (id: string) => doc.wires.filter((w) => w.fromId === id || w.toId === id) } as never;
    const far = (from: string, to: string) => farLineOf(doc.wires.find((w) => w.fromId === from && w.toId === to)!, idx);
    assert.equal(far("far", one.id), one.id, "from elsewhere: far");
    assert.equal(far("near", one.id), null, "from the question's box: near");
    assert.equal(far("wired", one.id), null, "from a Tink wired into the question: near");
    assert.equal(far("q", one.id), null, "the line from the question");
    assert.equal(far(one.id, two.id), null, "between its own Tinks");
    assert.equal(farLineCount(one, idx), 1);
    assert.equal(farLineCount(two, idx), 0);
    // Pressing the mark saves the choice on the Tink and leaves it the agent's.
    s.putCard("f", { id: one.id, text: one.text, author: "user", meta: { farLines: true } });
    const kept = s.load("f").cards.find((c) => c.id === one.id)!;
    assert.equal(kept.meta?.farLines, true);
    assert.equal(kept.author, "agent:claude", "still the agent's Tink, so a run again may replace it");
    assert.equal(kept.meta?.sourceStepId, "q");
  }));

  it("a drawing in the reply becomes a picture Tink; one that does more than draw is not kept", () => withStore(async (s) => {
    s.putCard("f", { id: "q", text: "/ai draw it", x: 80, y: 80 });
    const good = '<svg viewBox="0 0 100 60"><!-- a box --><defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient></defs><rect width="100" height="60" fill="url(#g)"/><text x="10" y="30">chat</text></svg>';
    const bad = '<svg viewBox="0 0 10 10"><script>alert(1)</script><rect width="10" height="10"/></svg>';
    await s.completeStep("f", { cardId: "q", output: `a note\n---\n\`\`\`svg\n${good}\n\`\`\`\nchat scrolls away\n<- 1\n---\n${bad}\nthe caption stays\n---\n<svg viewBox="0 0 1 1"><image href="https://example.com/x.png"/></svg>`, actor: "agent:claude" });
    const made = answers(s, "f");
    assert.equal(made.length, 3, "the Tink that was only a refused drawing is not made");
    const pic = made[1], att = pic.meta?.attachments?.[0];
    assert.ok(att && att.mimeType === "image/svg+xml" && pic.text.includes(`[[file:assets/${att.assetId}]]`), "a picture on the Tink");
    assert.ok(pic.text.includes("chat scrolls away") && !pic.text.includes("<svg") && !pic.text.includes("```"), "the caption beside it, no code left");
    const file = fs.readFileSync(path.join((s as unknown as { dataDir: string }).dataDir, "assets", att.assetId), "utf8");
    assert.ok(file.startsWith('<svg xmlns="http://www.w3.org/2000/svg"') && !file.includes("<!--") && file.includes("url(#g)"));
    assert.ok(made[1].y > made[0].y && made[2].y >= made[1].y + 320 * 0.6, "room is left for the picture, by its own shape");
    assert.equal(made[2].text, "the caption stays");
    assert.ok(!made[2].meta?.attachments, "a drawing with a script in it is not kept");
    assert.ok(s.load("f").wires.some((w) => w.fromId === made[0].id && w.toId === pic.id), "lines still work on a picture Tink");
  }));

  it("options may sit in more than one pair of brackets", () => {
    const p = parseCard("/ai [model=opus] [all] look at this");
    assert.equal(p.agentSpec?.model, "opus");
    assert.equal(resolveScopeMode({ boxId: "b" } as never, p, false), "field");
    assert.equal(p.body, "look at this");
    assert.equal(lineOptions("/ai [model=opus] [all] look").sees, "field");
    assert.equal(lineOptions("/ai look at [all] of it").sees, undefined, "only at the start of the line");
  });

  it("inside a box the answer joins the box", () => withStore(async (s) => {
    s.putBox("f", { id: "b", title: "plan", x: 60, y: 40, w: 700, h: 400 });
    s.putCard("f", { id: "q", text: "/ai go", x: 90, y: 100, boxId: "b" });
    await s.completeStep("f", { cardId: "q", output: "=== ignored\none\n---\ntwo", actor: "agent:claude" });
    const doc = s.load("f");
    assert.equal(doc.boxes.length, 1);
    for (const c of answers(s, "f")) assert.equal(c.boxId, "b");
  }));

  it("reads a place: a side of a Tink, a spot, a width; anything else is words", () => {
    const t = parseAnswer("one\n@ right of note\n---\ntwo\n@ below 1, w 480\n---\nthree\n@ 400,-120\n---\nfour\n@ left of question\n---\nfive\n@ w=300\n---\n@someone said hi\n@ right of nothing", (id) => id === "note");
    assert.deepEqual(t.map((x) => x.place), [{ side: "right", ref: "note" }, { side: "below", ref: "1", w: 480 }, { at: [400, -120] }, { side: "left", ref: "question" }, { w: 300 }, undefined]);
    assert.equal(t[5].text, "@someone said hi\n@ right of nothing");
    assert.equal(parseAnswer("x\n@ w 5000")[0].place?.w, 900, "a width stays within what a Tink can be");
    assert.deepEqual(parseAnswer("x\n@ 0,460\nw 840")[0].place, { at: [0, 460], w: 840 }, "a width on the next line");
    assert.equal(parseAnswer("w 840")[0].text, "w 840", "with no place before it, it is words");
  });

  it("stands a Tink where the reply places it, and covers nothing", () => withStore(async (s) => {
    s.putCard("f", { id: "note", text: "no pricing yet", x: 80, y: 80, w: 248 });
    s.putCard("f", { id: "q", text: "/ai [all] what is missing?", x: 80, y: 400 });
    await s.completeStep("f", { cardId: "q", output: "a remark on the note\n@ right of note\n---\nstep one\n@ below question\n---\nstep two\n@ right of 2, w 400\n---\nat a spot\n@ 900,0\n---\nno place", actor: "agent:claude" });
    const doc = s.load("f"), note = doc.cards.find((c) => c.id === "note")!, q = doc.cards.find((c) => c.id === "q")!, m = answers(s, "f");
    const by = (t: string) => m.find((c) => c.text.startsWith(t))!;
    assert.ok(by("a remark").x >= note.x + 248 && Math.abs(by("a remark").y - note.y) < 5, "beside the Tink it is about");
    assert.ok(by("step one").y > q.y && by("step one").x === q.x, "below the question");
    assert.ok(by("step two").x > by("step one").x && by("step two").y === by("step one").y, "a row, left to right");
    assert.equal(by("step two").w, 400);
    assert.equal(by("at a spot").x, q.x + 900);
    assert.ok(by("no place").x > q.x, "the rest stands in the column");
    const all = doc.cards.map((c) => ({ x: c.x, y: c.y, w: c.w, h: 40 }));
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) assert.ok(!overlap(all[i], all[j]), "nothing on top of anything");
  }));

  it("a place that is taken moves on the same way", () => withStore(async (s) => {
    s.putCard("f", { id: "q", text: "/ai [all] go", x: 80, y: 80 });
    s.putCard("f", { id: "taken", text: "already here", x: 80, y: 420, w: 248 });
    await s.completeStep("f", { cardId: "q", output: "under it\n@ below question", actor: "agent:claude" });
    const doc = s.load("f"), t = doc.cards.find((c) => c.id === "taken")!, a = answers(s, "f")[0];
    assert.equal(t.y, 420, "what was there is not moved");
    assert.ok(a.x === 80 && a.y > t.y + 40, `past the Tink that was there: taken ${t.x},${t.y} answer ${a.x},${a.y}`);
  }));

  it("an AI Tink is shown where the Tinks it reads are", () => withStore(async (s) => {
    s.putBox("f", { id: "b", title: "plan", x: 0, y: 0, w: 900, h: 500 });
    s.putCard("f", { id: "note", text: "secret words", x: 40, y: 60, w: 248, boxId: "b" });
    s.putCard("f", { id: "q", text: "/ai go", x: 400, y: 60, boxId: "b" });
    const p = compileSubgraph(s.load("f"), "q", undefined).promptEnvelope;
    const layout = p.slice(p.indexOf("## Layout"));
    assert.match(layout, /question \(your card\): 0,0 /);
    assert.match(layout, /note: -360,0 250x/);
    assert.match(layout, /the box your card is in: -400,-60 9\d0x500/);
    assert.ok(!layout.includes("secret words"), "places only, never a card's words");
    assert.match(p, /@ right of id/);
  }));

  it("dissolving a conjured /ai Tink preserves incoming context wires onto the answer", () => withStore(async (s) => {
    s.putCard("f", { id: "def", text: "A mental process involving cognition, perception, and reasoning", x: 80, y: 240 });
    s.putCard("f", { id: "q", text: "/ai what is the word?", x: 80, y: 80, meta: { conjure: true } });
    s.putWire("f", { fromId: "def", toId: "q", kind: "context", label: "hint", author: "user" });
    await s.completeStep("f", { cardId: "q", output: "thinking", actor: "agent:ollama" });
    const doc = s.load("f");
    assert.ok(!doc.cards.some((c) => c.id === "q"), "conjured /ai prompt dissolved");
    const ans = doc.cards.find((c) => c.text === "thinking");
    assert.ok(ans, "answer Tink created");
    const kept = doc.wires.find((w) => w.fromId === "def" && w.toId === ans!.id);
    assert.ok(kept, "incoming wire preserved onto the generated Tink");
    assert.equal(kept!.kind, "context");
    assert.equal(kept!.label, "hint");
    assert.equal(kept!.author, "user");
  }));

  it("/compute field queries count images live without wires and react to new images", () => withStore(async (s) => {
    s.putCard("f", { id: "img1", text: "**a.png**\n[[file:assets/a.png]]", x: 0, y: 0 });
    s.putCard("f", { id: "img2", text: "**b.jpeg**\n[[file:assets/b.jpeg]]", x: 300, y: 0 });
    s.putCard("f", { id: "note", text: "just a note", x: 600, y: 0 });
    s.putCard("f", { id: "cnt", text: "/compute\nfield images\ncount", x: 0, y: 300 });
    await s.reactToChange("f", { changedCardIds: ["cnt"], origin: "commit" });
    assert.equal(s.load("f").cards.find((c) => c.id === "cnt")?.lastOutput, 2);

    s.putCard("f", { id: "img3", text: "**c.webp**\n[[file:assets/c.webp]]", x: 900, y: 0 });
    await s.reactToChange("f", { changedCardIds: ["img3"], origin: "commit" });
    assert.equal(s.load("f").cards.find((c) => c.id === "cnt")?.lastOutput, 3);
  }));

  it("tagging a Tink with [[tink:id|label]] brings it into AI context even when scope is none", () => withStore(async (s) => {
    s.putCard("f", { id: "price", text: "Small Project: $2K-$4K", x: 0, y: 0 });
    s.putCard("f", { id: "q", text: "/ai review [[tink:price|Small Project]]", x: 400, y: 0 });
    const compiled = compileSubgraph(s.load("f"), "q", undefined);
    assert.ok(compiled.trustedContext.some((e) => e.sourceId === "price"), "tagged Tink included in context");
    assert.ok(compiled.promptEnvelope.includes("$2K-$4K"), "tagged Tink content included in prompt");
  }));

  it("explicit === Box groups with [id= color=] and -> wires create real side-by-side Boxes outside the parent box", () => withStore(async (s) => {
    const parent = s.putBox("f", { id: "lab", title: "Lab", x: 0, y: 0, w: 420, h: 360 });
    const asker = s.putCard("f", { id: "chat1", text: "/chat Architecture", x: 40, y: 60, boxId: parent.id });
    const reply = [
      "=== Local App [color=lavender]",
      "[id=ui color=butter] **Browser UI**",
      "Canvas + Virtual DOM",
      "-> worker: live sync",
      "---",
      "[id=engine color=sage] **Core Engine**",
      "Parser + Layout",
      "=== Cloudflare Cloud [color=sky]",
      "[id=worker color=peach] **Cloudflare Worker**",
      "Routes + Auth",
      "-> d1: queries",
      "---",
      "[id=d1 color=sky] **Cloudflare D1**",
      "SQLite metadata",
    ].join("\n");
    const ops = answerOps(s.load("f"), asker, reply, "agent:agy");
    assert.ok(ops, "ops returned");
    assert.equal(ops!.boxes!.length, 2, "two new separate Boxes created");
    assert.equal(ops!.boxes![0]!.title, "Local App");
    assert.equal(ops!.boxes![0]!.color, "lavender");
    assert.equal(ops!.boxes![1]!.title, "Cloudflare Cloud");
    assert.equal(ops!.boxes![1]!.color, "sky");
    // Placed outside the parent box (parent ends at x=420)
    assert.ok((ops!.boxes![0]!.x ?? 0) >= 420, "first diagram box placed cleanly to the right of parent box");
    assert.ok((ops!.boxes![1]!.x ?? 0) > (ops!.boxes![0]!.x ?? 0), "second box placed side-by-side to the right");
    assert.equal(ops!.cards!.length, 4);
    assert.equal(ops!.cards![0]!.color, "butter");
    assert.ok(!ops!.cards![0]!.text.includes("[id="), "id/color bracket stripped from visible card text");
    assert.notEqual(ops!.cards![0]!.boxId, parent.id, "cards placed in new Boxes, not flattened into parent box");
    // Forward-referenced wires drawn between newly created cards
    const uiToWorker = ops!.wires!.find((w) => w.label === "live sync");
    const workerToD1 = ops!.wires!.find((w) => w.label === "queries");
    assert.ok(uiToWorker, "cross-box labeled wire ui -> worker created");
    assert.ok(workerToD1, "in-box labeled wire worker -> d1 created");
  }));

  it("multi-layout modes (grid, layers, hub) and [role=hero] arrange any topic cleanly", () => withStore(async (s) => {
    const asker = s.putCard("f", { id: "chat2", text: "/chat Topic Map", x: 0, y: 0 });
    // 1. Auto-grid wraps 6 boxes into 3x2 instead of a 6x1 strip
    const sixBoxes = [1, 2, 3, 4, 5, 6].map((n) => `=== Group ${n} [color=sky]\n**Item ${n}**\nShort note`).join("\n");
    const gridOps = answerOps(s.load("f"), asker, sixBoxes, "agent:agy");
    assert.equal(gridOps!.boxes!.length, 6);
    assert.ok((gridOps!.boxes![3]!.y ?? 0) > (gridOps!.boxes![0]!.y ?? 0), "4th box wraps onto row 2 in 3x2 grid");
    assert.equal(gridOps!.boxes![3]!.x, gridOps!.boxes![0]!.x, "row 2 aligns cleanly under column 1");

    // 2. Layers stacks horizontal swimlanes top-to-bottom with cards laid side-by-side inside each Box
    const layersReply = [
      "[layout=layers]",
      "=== Layer A [color=lavender]",
      "**A1**\nLeft",
      "---",
      "**A2**\nRight",
      "=== Layer B [color=sage]",
      "**B1**\nBottom",
    ].join("\n");
    const layerOps = answerOps(s.load("f"), asker, layersReply, "agent:agy");
    assert.equal(layerOps!.boxes!.length, 2);
    assert.ok((layerOps!.boxes![1]!.y ?? 0) > (layerOps!.boxes![0]!.y ?? 0), "layers stack vertically");
    assert.ok((layerOps!.cards![1]!.x ?? 0) > (layerOps!.cards![0]!.x ?? 0), "cards inside a layer sit side-by-side");

    // 3. Hub places [role=hero] card in the center flanked by left & right Boxes
    const hubReply = [
      "[layout=hub]",
      "[role=hero color=sky] **Central Idea**\nOverview",
      "=== West Branch [color=butter fill=soft]",
      "**W1**\nDetail",
      "=== East Branch [color=peach line=dashed weight=medium]",
      "**E1**\nDetail",
    ].join("\n");
    const hubOps = answerOps(s.load("f"), asker, hubReply, "agent:agy");
    const hero = hubOps!.cards!.find((c) => c.meta?.role === "hero");
    assert.ok(hero, "hero card created with meta.role=hero");
    const west = hubOps!.boxes![0]!;
    const east = hubOps!.boxes![1]!;
    assert.ok((west.x ?? 0) < (hero!.x ?? 0) && (hero!.x ?? 0) < (east.x ?? 0), "hero sits centered between left and right Boxes");
    assert.equal(west.border?.fill, "soft", "box fill=soft parsed onto BoxBorder");
    assert.equal(east.border?.line, "dashed", "box line=dashed parsed onto BoxBorder");
    assert.equal(east.border?.weight, "medium", "box weight=medium parsed onto BoxBorder");
  }));
});
