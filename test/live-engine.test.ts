// The page's engine for a Field that lives in the cloud (src/ui/live-engine.ts), against a stand-in
// socket: connect, catch-up, a request sent again with the same id, pacing, the offline line, changes
// made while cut off (shown at once, sent in order later with their ids), and refusals shown.
// Runs on the browser host only (dist/test/browser), as the site build runs it.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { LOCAL_MACHINE } from "../src/engine/host.js";
import type { LocalEngine } from "../src/ui/transport.js";

const BROWSER_ONLY = LOCAL_MACHINE ? "runs on the browser host (dist/test/browser)" : false;

type Msg = { t: string; id?: string; tool?: string; body?: Record<string, unknown>; rev?: number | null };

/** The stand-in socket. The test plays the object: it reads what the page sent and answers. */
class FakeSocket {
  static OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 0;
  url: string;
  sent: Msg[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(url: string) {
    this.url = url;
    FakeSocket.all.push(this);
  }
  send(s: string): void {
    this.sent.push(JSON.parse(s) as Msg);
  }
  close(): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.();
  }
  // The object's side:
  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }
  say(m: unknown): void {
    this.onmessage?.({ data: JSON.stringify(m) });
  }
  reqs(): Msg[] {
    return this.sent.filter((m) => m.t === "req");
  }
}

const listeners: Record<string, Array<() => void>> = {};
const g = globalThis as Record<string, unknown>;
g.WebSocket = FakeSocket;
g.location = { href: "http://127.0.0.1:8790/@tink/f-abcde" };
g.window = {
  addEventListener: (k: string, f: () => void) => (listeners[k] ??= []).push(f),
  setTimeout: (f: () => void, ms: number) => setTimeout(f, ms),
  clearTimeout: (t: ReturnType<typeof setTimeout>) => clearTimeout(t),
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const tick = () => sleep(5);

async function engine(): Promise<{ e: LocalEngine; ws: () => FakeSocket; remote: unknown[]; notices: string[]; conn: Array<[boolean, string?]>; doc: { value: unknown } }> {
  const { createLiveEngine } = await import("../src/ui/live-engine.js");
  const before = FakeSocket.all.length;
  const e = createLiveEngine({ h: "tink", s: "f-abcde" });
  const remote: unknown[] = [];
  const notices: string[] = [];
  const conn: Array<[boolean, string?]> = [];
  const doc = { value: null as unknown };
  e.onRemote?.((r) => remote.push(r));
  e.onNotice?.((l) => notices.push(l));
  e.onConnection?.((ok, why) => conn.push([ok, why]));
  e.useDoc?.(() => doc.value);
  const ws = () => FakeSocket.all.slice(before).at(-1)!;
  return { e, ws, remote, notices, conn, doc };
}
const ok = (id: string | undefined, structuredContent: unknown = { delta: true, revision: 1 }) => ({ t: "res", id, ok: true, result: { structuredContent } });

describe("live engine (the page's side of a Field in the cloud)", { skip: BROWSER_ONLY }, () => {
  it("connects: says hello with no revision, is ready on the object's hello, and a request goes up and is answered", async () => {
    const { e, ws } = await engine();
    const s = ws();
    assert.match(s.url, /\/api\/live\/tink\/f-abcde\/socket$/);
    s.open();
    assert.deepEqual(s.sent[0], { t: "hi", rev: null });
    s.say({ t: "hi", rev: 7, role: "owner", public: false });
    await e.ready;
    const p = e.request("app_sync", { action: "get" });
    await tick();
    const [r] = s.reqs();
    assert.equal(r!.body!.action, "get");
    s.say(ok(r!.id, { doc: { revision: 7, cards: [] } }));
    assert.deepEqual(await p, { structuredContent: { doc: { revision: 7, cards: [] } } });
  });

  it("catches up: after the line comes back it says the last revision it saw, and what it missed arrives as changes", async () => {
    const { ws, remote, conn } = await engine();
    const s = ws();
    s.open();
    s.say({ t: "hi", rev: 3, role: "owner", public: false });
    s.say({ t: "change", rev: 4, delta: { delta: true, revision: 4 } });
    s.close();
    assert.deepEqual(conn.at(-1), [false, undefined], "the offline line is shown");
    await sleep(900);
    const s2 = ws();
    assert.notEqual(s2, s, "it connects again by itself");
    s2.open();
    assert.deepEqual(s2.sent[0], { t: "hi", rev: 4 });
    assert.deepEqual(conn.at(-1), [true, undefined]);
    s2.say({ t: "change", rev: 5, delta: { delta: true, revision: 5, updatedCards: [{ id: "c1" }] } });
    assert.equal((remote.at(-1) as { revision: number }).revision, 5);
  });

  it("a request sent and not answered goes again with the same id on the next connection", async () => {
    const { e, ws } = await engine();
    const s = ws();
    s.open();
    const p = e.request("app_sync", { action: "move_card", cardId: "c1", x: 1, y: 2 });
    await tick();
    const id = s.reqs()[0]!.id;
    s.close();
    await sleep(900);
    const s2 = ws();
    s2.open();
    await tick();
    assert.equal(s2.reqs()[0]!.id, id, "same id: the object never applies it twice");
    s2.say({ t: "res", id, ok: true, result: { dup: true } });
    assert.equal(await p, null);
  });

  it("paces: one request in flight at a time, in order (the object's own limit answers with retry: next test)", async () => {
    const { e, ws } = await engine();
    const s = ws();
    s.open();
    const N = 70;
    const all = Array.from({ length: N }, (_, i) => e.request("app_sync", { action: "move_card", cardId: `c${i}`, x: i, y: 0 }));
    for (let k = 0; k < N; k++) {
      for (let w = 0; w < 400 && s.reqs().length <= k; w++) await sleep(5);
      const r = s.reqs()[k]!;
      assert.equal(s.reqs().length, k + 1, "nothing more goes before this one is answered");
      assert.equal(r.body!.cardId, `c${k}`, "in order");
      s.say(ok(r.id));
    }
    await Promise.all(all);
  });

  it("a change the object asks to have again later goes again, first, and lands", async () => {
    const { e, ws } = await engine();
    const s = ws();
    s.open();
    const a = e.request("app_sync", { action: "move_card", cardId: "a", x: 0, y: 0 });
    const b = e.request("app_sync", { action: "move_card", cardId: "b", x: 0, y: 0 });
    await tick();
    const first = s.reqs()[0]!;
    s.say({ t: "res", id: first.id, ok: false, error: "Too many changes at once. Wait a moment and try again.", retry: 60 });
    await tick();
    assert.equal(s.reqs().length, 1, "not sent again at once");
    await sleep(90);
    assert.equal(s.reqs()[1]!.id, first.id, "the same request, first");
    s.say(ok(first.id));
    await tick();
    assert.equal(s.reqs()[2]!.body!.cardId, "b");
    s.say(ok(s.reqs()[2]!.id));
    await Promise.all([a, b]);
  });

  it("a refusal is shown in one plain line, and the page takes the Field again", async () => {
    const { e, ws, remote } = await engine();
    const s = ws();
    s.open();
    const p = e.request("app_sync", { action: "put_card", card: { text: "one too many" } });
    await tick();
    s.say({ t: "res", id: s.reqs()[0]!.id, ok: false, error: "This Field is full: 2 MB and 2000 Tinks at most." });
    const err = await p.then(() => null, (x: unknown) => x);
    assert.equal(String(err), "This Field is full: 2 MB and 2000 Tinks at most.", "the line itself, no 'Error:'");
    await tick();
    const get = s.reqs()[1]!;
    assert.equal(get.body!.action, "get", "the Field is taken again");
    s.say(ok(get.id, { doc: { revision: 9, cards: [] } }));
    assert.deepEqual(remote.at(-1), { doc: { revision: 9, cards: [] } }, "what is shown is what is stored");
  });

  it("cut off: a new Tink shows at once (made on a copy, by the same engine), is held, and goes up in order with its id; a held change refused is said in one line", async () => {
    const { e, ws, remote, notices, doc } = await engine();
    const s = ws();
    s.open();
    s.say({ t: "hi", rev: 2, role: "owner", public: false });
    doc.value = { version: 1, revision: 2, name: "f-abcde", camera: { x: 0, y: 0, zoom: 1 }, cards: [], boxes: [], wires: [] };
    s.close();
    const made: Array<{ structuredContent: { updatedCards?: Array<{ id: string; text: string }> } }> = [];
    let rev = 2;
    for (let i = 0; i < 3; i++) {
      // As the page does: the revision it holds goes with each change (withClientRev).
      const m = (await e.request("app_sync", { action: "put_card", clientRevision: rev, card: { text: `offline ${i}`, x: i * 300, y: 0 } })) as (typeof made)[number] & { structuredContent: { revision: number } };
      rev = m.structuredContent.revision;
      made.push(m);
    }
    const ids = made.map((m) => m.structuredContent.updatedCards![0]!.id);
    assert.deepEqual(made.map((m) => m.structuredContent.updatedCards![0]!.text), ["offline 0", "offline 1", "offline 2"], "each shows at once");
    await sleep(900);
    const s2 = ws();
    s2.open();
    assert.deepEqual(s2.sent[0], { t: "hi", rev: 2 }, "the revision the object gave, not the page's own");
    for (let k = 0; k < 3; k++) {
      await tick();
      const r = s2.reqs()[k]!;
      assert.equal((r.body!.card as { id: string }).id, ids[k], "the Tink's id goes with it");
      if (k < 2) s2.say(ok(r.id, { delta: true, revision: 3 + k, updatedCards: [{ id: ids[k], text: `offline ${k}` }] }));
      else s2.say({ t: "res", id: r.id, ok: false, error: "This Field is full: 2 MB and 2000 Tinks at most." });
    }
    assert.deepEqual(notices, ["This Field is full: 2 MB and 2000 Tinks at most."], "the change that was not kept is said");
    await tick();
    const get = s2.reqs()[3]!;
    assert.equal(get.body!.action, "get", "once all has landed, the Field is taken again");
    s2.say(ok(get.id, { doc: { revision: 4, cards: [{ id: ids[0] }, { id: ids[1] }] } }));
    assert.deepEqual(remote.at(-1), { doc: { revision: 4, cards: [{ id: ids[0] }, { id: ids[1] }] } });
    // A file cannot go up while cut off: said plainly.
    s2.close();
    const up = await e.request("app_upload_asset", { base64Data: "AA==", filename: "a.png" }).then(() => null, (x: unknown) => String(x));
    assert.equal(up, "Files go up when the connection is back.");
  });

  it("an edit or a delete goes with the base it was made on (the text the page had, or the editor's when it opened); a move carries none", async () => {
    const { e, ws, notices, remote } = await engine();
    const s = ws();
    s.open();
    const h = (x: string) => {
      let v = 0x811c9dc5;
      for (let i = 0; i < x.length; i++) v = Math.imul(v ^ x.charCodeAt(i), 0x01000193);
      return (v >>> 0).toString(16);
    };
    const g = e.request("app_sync", { action: "get" });
    await tick();
    s.say(ok(s.reqs()[0]!.id, { doc: { revision: 1, cards: [{ id: "c1", text: "one", x: 5, y: 6 }, { id: "c2", text: "two", x: 0, y: 0 }], boxes: [{ id: "b1", title: "Plan" }] } }));
    await g;
    // Someone else's change arrives: what the page has moves on.
    s.say({ t: "change", rev: 2, delta: { delta: true, revision: 2, updatedCards: [{ id: "c2", text: "A-two", x: 0, y: 0 }] } });
    const send = async (body: Record<string, unknown>) => {
      const p = e.request("app_sync", body);
      await tick();
      const r = s.reqs().at(-1)!;
      s.say(ok(r.id));
      await p;
      return r.body!;
    };
    const ed = await send({ action: "put_card", card: { id: "c1", text: "B-one" } });
    assert.deepEqual([ed.base, ed.place, ed.baseText], [h("one"), { x: 5, y: 6 }, undefined]);
    const again = await send({ action: "put_card", card: { id: "c1", text: "B-one!" } });
    assert.equal(again.base, h("B-one"), "the page's own change is the base of its next");
    assert.equal((await send({ action: "put_card", baseText: "two", card: { id: "c2", text: "B-two" } })).base, h("two"), "an editor's text when it opened");
    assert.equal((await send({ action: "move_card", cardId: "c1", x: 1, y: 1 })).base, undefined);
    assert.equal((await send({ action: "set_box", boxId: "b1", title: "B-plan" })).base, h("Plan"));
    assert.equal((await send({ action: "delete_card", cardId: "c1" })).base, h("B-one!"));
    // Out of an editor: the text (or title) it opened on, whatever the page has since.
    assert.equal((await send({ action: "delete_card", baseText: "two", cardId: "c2" })).base, h("two"), "an emptied editor's delete");
    assert.equal((await send({ action: "set_box", baseText: "Plan", boxId: "b1", title: "B-plan2" })).base, h("Plan"), "a box title's editor");
    // Ticks: each goes with the text the one before it makes.
    s.say({ t: "change", rev: 3, delta: { delta: true, revision: 3, updatedCards: [{ id: "c3", text: "- [ ] a\n- [ ] b", x: 0, y: 0 }] } });
    await tick();
    const t1 = e.request("app_sync", { action: "toggle_todo", cardId: "c3", lineIndex: 0 });
    const t2 = e.request("app_sync", { action: "toggle_todo", cardId: "c3", lineIndex: 1 });
    await tick();
    const tk1 = s.reqs().at(-1)!;
    assert.equal(tk1.body!.base, h("- [ ] a\n- [ ] b"));
    s.say(ok(tk1.id));
    await tick();
    const tk2 = s.reqs().at(-1)!;
    assert.equal(tk2.body!.base, h("- [x] a\n- [ ] b"), "the second tick, sent before the first was answered");
    s.say(ok(tk2.id));
    await Promise.all([t1, t2]);
    // Undo and redo: the last revision this page heard of.
    s.say({ t: "change", rev: 7, delta: { delta: true, revision: 7 } });
    await tick();
    assert.equal((await send({ action: "undo" })).base, "7");
    // Kept beside: the person is told, and the page takes the Field again.
    const p = e.request("app_sync", { action: "put_card", card: { id: "c2", text: "x" } });
    await tick();
    const k = s.reqs().at(-1)!;
    s.say({ t: "res", id: k.id, ok: true, notice: "Someone changed this Tink while you were away. Yours is kept beside it.", result: { structuredContent: { delta: true, revision: 9 } } });
    await p;
    await tick();
    assert.equal(notices.at(-1), "Someone changed this Tink while you were away. Yours is kept beside it.");
    const get = s.reqs().at(-1)!;
    assert.equal(get.body!.action, "get");
    s.say(ok(get.id, { doc: { revision: 9, cards: [] } }));
    assert.deepEqual(remote.at(-1), { doc: { revision: 9, cards: [] } });
  });

  it("cut off with 500 changes held: the page is told before it makes another (full), and Undo cut off says nothing until the Field answers", async () => {
    const { e, ws } = await engine();
    const s = ws();
    s.open();
    s.say({ t: "hi", rev: 2, role: "owner", public: false });
    s.close();
    // Undo cut off: held, not made on the copy, not answered.
    let undone: unknown = "waiting";
    void e.request("app_sync", { action: "undo" }).then((r) => (undone = r), (x: unknown) => (undone = String(x)));
    await tick();
    assert.equal(undone, "waiting", "nothing is said before the Field answers");
    assert.equal(e.full?.(), false);
    for (let i = 0; i < 499; i++) void e.request("app_sync", { action: "move_card", cardId: `c${i}`, x: i, y: 0 }).catch(() => {});
    assert.equal(e.full?.(), true, "500 held: the page knows before the next change");
    const more = await e.request("app_sync", { action: "move_card", cardId: "x", x: 0, y: 0 }).then(() => null, (x: unknown) => String(x));
    assert.equal(more, "Too many changes are waiting. Wait for the connection to come back.");
    // Back: the undo goes up first, and its answer is what the page is told.
    await sleep(900);
    const s2 = ws();
    s2.open();
    await tick();
    const u = s2.reqs()[0]!;
    assert.equal(u.body!.action, "undo");
    s2.say({ t: "res", id: u.id, ok: false, error: "Someone changed this Field while you were away, so that was not undone. Look, then try again." });
    await tick();
    assert.equal(undone, "Someone changed this Field while you were away, so that was not undone. Look, then try again.");
  });

  it("back with 500 held: while it sends them, a new change is taken (never 'too many'), and goes behind them in order", async () => {
    const { e, ws, notices } = await engine();
    const s = ws();
    s.open();
    s.close();
    const held = Array.from({ length: 500 }, (_, i) => e.request("app_sync", { action: "move_card", cardId: `h${i}`, x: i, y: 0 }));
    assert.equal(e.full?.(), true, "cut off with 500 held: full");
    await sleep(900);
    const s2 = ws();
    s2.open();
    await tick();
    assert.equal(s2.reqs().length, 1, "catching up: the first held change is in flight");
    assert.equal(e.full?.(), false, "with a connection, never full");
    const fresh: Array<Promise<unknown>> = [];
    const refused: string[] = [];
    for (let i = 0; i < 30; i++) fresh.push(e.request("app_sync", { action: "move_card", cardId: `n${i}`, x: i, y: 1 }).catch((x: unknown) => void refused.push(String(x))));
    assert.deepEqual(refused, [], "no change is refused while online");
    // Answer each in turn: all 530 go up one at a time, held first, then the new ones, in order.
    const order: string[] = [];
    for (let k = 0; k < 530; k++) {
      for (let w = 0; w < 400 && s2.reqs().length <= k; w++) await sleep(1);
      const r = s2.reqs()[k]!;
      order.push(String(r.body!.cardId));
      if (k === 250) assert.equal(e.full?.(), false, "still not full halfway");
      s2.say(ok(r.id));
    }
    await Promise.all([...held, ...fresh]);
    assert.deepEqual(order, [...Array.from({ length: 500 }, (_, i) => `h${i}`), ...Array.from({ length: 30 }, (_, i) => `n${i}`)]);
    assert.deepEqual(refused, []);
    assert.deepEqual(notices, [], "no line at all");
  });

  it("connected but the Field stops answering: after 10 s the connection is taken as cut, it connects again, and the request goes again by its id", async () => {
    const { e, ws, conn, doc } = await engine();
    const s = ws();
    s.open();
    s.say({ t: "hi", rev: 1, role: "owner", public: false });
    doc.value = { version: 1, revision: 1, name: "f-abcde", camera: { x: 0, y: 0, zoom: 1 }, cards: [], boxes: [], wires: [] };
    const t0 = Date.now();
    const p = e.request("app_sync", { action: "move_card", cardId: "c1", x: 1, y: 1 });
    await tick();
    const id = s.reqs()[0]!.id;
    await sleep(9_500);
    assert.equal(s.readyState, 1, "not cut before 10 s");
    await sleep(700);
    assert.equal(s.readyState, 3, "cut at 10 s");
    assert.deepEqual(conn.at(-1), [false, undefined], "the page says it is cut off");
    // Cut off: a change is made on the copy and held, as when the line goes.
    const held = (await e.request("app_sync", { action: "put_card", clientRevision: 1, card: { text: "while cut", x: 0, y: 0 } })) as { structuredContent: { updatedCards: Array<{ text: string }> } };
    assert.equal(held.structuredContent.updatedCards[0]!.text, "while cut", "shown at once");
    await sleep(900);
    const s2 = ws();
    assert.notEqual(s2, s, "it connects again");
    s2.open();
    await tick();
    assert.equal(s2.reqs().length, 0, "nothing goes until the Field answers on the new connection");
    assert.equal(conn.at(-1)![0], false, "still cut off");
    const still = await e.request("app_sync", { action: "put_card", clientRevision: 2, card: { text: "still cut", x: 300, y: 0 } });
    assert.ok(JSON.stringify(still).includes('"text":"still cut"'), "made on the copy and shown");
    s2.say({ t: "hi", rev: 1, role: "owner", public: false });
    await tick();
    assert.deepEqual(conn.at(-1), [true, undefined], "back once the Field answers");
    assert.equal(s2.reqs()[0]!.id, id, "the same request, by its id");
    s2.say(ok(id));
    await p;
    await tick();
    assert.equal((s2.reqs()[1]!.body!.card as { text: string }).text, "while cut");
    s2.say(ok(s2.reqs()[1]!.id));
    await tick();
    assert.equal((s2.reqs()[2]!.body!.card as { text: string }).text, "still cut", "in order");
    s2.say(ok(s2.reqs()[2]!.id));
    console.log(`# cut after ${Date.now() - t0 > 10_000 ? "10" : "?"} s of no answer`);
  });

  it("a slow Field that answers every 3 s is never taken as cut", async () => {
    const { e, ws, conn } = await engine();
    const s = ws();
    s.open();
    const all = Array.from({ length: 5 }, (_, i) => e.request("app_sync", { action: "move_card", cardId: `c${i}`, x: i, y: 0 }));
    for (let k = 0; k < 5; k++) {
      await sleep(3_000);
      const r = s.reqs()[k]!;
      assert.equal(r.body!.cardId, `c${k}`);
      s.say(ok(r.id));
      await tick();
    }
    await Promise.all(all);
    assert.equal(s.readyState, 1, "still the same connection after 15 s");
    assert.equal(conn.filter(([ok]) => !ok).length, 0, "never said cut off");
  });

  it("kept beside but the Field is full: the line is said, the person's words come back with it, and the request does not fail", async () => {
    const { e, ws } = await engine();
    const said: Array<[string, string | undefined]> = [];
    e.onNotice?.((l, keep) => said.push([l, keep]));
    const s = ws();
    s.open();
    const p = e.request("app_sync", { action: "put_card", baseText: "one", card: { id: "c1", text: "my words" } });
    await tick();
    s.say({ t: "res", id: s.reqs()[0]!.id, ok: false, error: "This Field is full: 2 MB and 2000 Tinks at most.", keep: "my words" });
    assert.equal(await p, null);
    assert.deepEqual(said, [["This Field is full: 2 MB and 2000 Tinks at most.", "my words"]]);
  });

  it("Run all says running needs a computer; the owner's Run on a Tink is one request to the Field for their computer, and offline says to press again", async () => {
    const { e, ws } = await engine();
    const s = ws();
    s.open();
    s.say({ t: "hi", rev: 1, role: "owner", public: false });
    const NEEDS = "Running needs a computer, and that is not here yet.";
    assert.equal(await e.request("app_run_ui", { field: "f-abcde" }).then(() => "ran", (x: unknown) => String(x)), NEEDS);
    assert.equal(await e.request("app_sync", { action: "chat_send", cardId: "c1" }).then(() => "ran", (x: unknown) => String(x)), NEEDS);
    const before = s.reqs().length;
    const asked = e.request("app_sync", { action: "run_card", cardId: "c1" }).then(() => "asked", (x: unknown) => String(x));
    await new Promise((r) => setTimeout(r, 50));
    const sent = s.reqs().slice(before);
    assert.equal(sent.length, 1, "one request, and it carries no command");
    assert.ok(!JSON.stringify(sent[0]).includes("/sh"));
    s.say(ok(sent[0]!.id, {}));
    assert.equal(await asked, "asked");
    s.close();
    assert.equal(await e.request("app_sync", { action: "run_card", cardId: "c1" }).then(() => "ran", (x: unknown) => String(x)), "Offline: press Run again once the connection is back.");
  });

  it("sent away: the page lets go of the socket and says why", async () => {
    const { e, ws, conn } = await engine();
    const s = ws();
    s.open();
    s.say({ t: "bye", why: "This Field was deleted." });
    assert.equal(s.readyState, 3);
    assert.deepEqual(conn.at(-1), [false, "This Field was deleted."]);
    const r = await e.request("app_sync", { action: "get" }).then(() => null, (x: unknown) => String(x));
    assert.equal(r, "This Field was deleted.");
  });

  it("never shown as kept when it was not: a refused change is said even if its caller says nothing; let go with changes held, they are taken back and said", async () => {
    const { e, ws, remote, notices, doc } = await engine();
    const s = ws();
    s.open();
    s.say({ t: "hi", rev: 2, role: "collab", public: true });
    // A caller that swallows its error (the page has some): the person still hears why.
    void e.request("app_sync", { action: "move_card", cardId: "c1", x: 5, y: 5 }).catch(() => {});
    await tick();
    s.say({ t: "res", id: s.reqs()[0]!.id, ok: false, error: "That is someone else's. Here you can change only your own Tinks." });
    await tick();
    assert.deepEqual(notices, ["That is someone else's. Here you can change only your own Tinks."]);
    s.say(ok(s.reqs()[1]!.id, { doc: { revision: 2, cards: [] } }));
    // Cut off: a new Tink is shown at once and held; on the way back the thought lets this page go.
    doc.value = { version: 1, revision: 2, name: "f-abcde", camera: { x: 0, y: 0, zoom: 1 }, cards: [], boxes: [], wires: [] };
    s.close();
    const made = (await e.request("app_sync", { action: "put_card", clientRevision: 2, card: { text: "made offline", x: 0, y: 0 } })) as { structuredContent: { updatedCards?: Array<{ text: string }> } };
    assert.equal(made.structuredContent.updatedCards![0]!.text, "made offline", "shown at once");
    let asked = 0;
    for (const f of listeners.beforeunload ?? []) (f as unknown as (e: { preventDefault(): void }) => void)({ preventDefault: () => asked++ });
    assert.ok(asked >= 1, "leaving with a change not sent asks first");
    await sleep(900);
    const s2 = ws();
    s2.open();
    s2.say({ t: "bye", why: "Adding Tinks here is off now." });
    assert.equal(notices.at(-1), "Not kept: a change made here. Adding Tinks here is off now.");
    const back = remote.at(-1) as { doc?: { cards: unknown[] } };
    assert.deepEqual(back.doc?.cards, [], "what was made here is taken back: the thought as it was kept");
  });

  it("moderation: the owner's page keeps the service's held Tinks and their lines, and is told to draw again", async () => {
    const { liveInfo } = await import("../src/ui/live.js");
    const { ws } = await engine();
    const s = ws();
    s.open();
    let changed = 0;
    liveInfo.onChange = () => changed++;
    s.say({ t: "hi", rev: 1, role: "owner", public: false });
    const line = "Hidden by Tinking: spam. Write to tink@tinking.app.";
    s.say({ t: "held", cards: { c1: line, c2: 5 } });
    assert.deepEqual(liveInfo.held, { c1: line }, "only lines that are text");
    assert.ok(changed >= 2);
    s.say({ t: "held", cards: {} });
    assert.deepEqual(liveInfo.held, {}, "an empty list lets every Tink go");
    liveInfo.onChange = null;
  });
});
