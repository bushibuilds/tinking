// Two tabs of the site build over one IndexedDB: neither ever writes the other's change away.
// Also: a failed save is reported and tried again on the next change, and a browser that
// will not let the page store anything still opens the app, in memory.
// Runs on the browser host only (dist/test/browser): each tab is its own copy of the engine
// bundle (dist/test/browser/support/tab-engine.mjs), with its own in-memory files.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { LOCAL_MACHINE } from "../src/engine/host.js";
import type { EnrichedFieldSnapshot } from "../src/types.js";
import { fakeIdbControl } from "./support/fake-indexeddb.js";
import type { createBrowserEngine as CreateEngine } from "../src/ui/browser-engine-core.js";
import type { StorageStatus } from "../src/ui/transport.js";

const BROWSER_ONLY = LOCAL_MACHINE ? "runs on the browser host (dist/test/browser)" : false;

type Engine = ReturnType<typeof CreateEngine>;
let tabCount = 0;

/** A new tab: its own engine module instance, over the shared stand-in IndexedDB. */
async function openTab(storeName: string, opts: NonNullable<Parameters<typeof CreateEngine>[0]> = {}): Promise<Engine> {
  const url = new URL(`./support/tab-engine.mjs?tab=${++tabCount}`, import.meta.url).href;
  const mod = (await import(url)) as { createBrowserEngine: typeof CreateEngine };
  const engine = mod.createBrowserEngine({ storeName, dataDir: "/tinking", ...opts });
  await engine.ready;
  return engine;
}

const sync = async (e: Engine, body: Record<string, unknown>) =>
  ((await e.request("app_sync", body)) as { structuredContent: EnrichedFieldSnapshot & { field?: string } }).structuredContent;

const texts = async (e: Engine, field: string) =>
  (await sync(e, { action: "get", field })).doc.cards.map((c) => c.text).sort();

const settle = () => new Promise((r) => setTimeout(r, 60));

describe("two tabs over one store", { skip: BROWSER_ONLY }, () => {
  it("a tab whose view is behind re-applies its change on top of the other tab's", async () => {
    const a = await openTab("two-tabs-1");
    const b = await openTab("two-tabs-1");
    const id = (await sync(a, { action: "create_field", field: "main", to: "Plans" })).field!;
    await settle();
    assert.deepEqual(await texts(b, id), [], "B sees A's new Field");

    // A writes; B acts before A's notice reaches it (the notice is a task, B's request is not).
    await sync(a, { action: "put_card", field: id, card: { id: "fromA", text: "From A" } });
    await sync(b, { action: "put_card", field: id, card: { id: "fromB", text: "From B" } });
    await settle();
    assert.deepEqual(await texts(a, id), ["From A", "From B"]);
    assert.deepEqual(await texts(b, id), ["From A", "From B"]);

    // Both at once, on the same card list.
    await Promise.all([
      sync(a, { action: "put_card", field: id, card: { id: "a2", text: "A two" } }),
      sync(b, { action: "put_card", field: id, card: { id: "b2", text: "B two" } }),
      sync(a, { action: "put_card", field: id, card: { id: "fromB", text: "From B, edited in A" } }),
    ]);
    await settle();
    const want = ["A two", "B two", "From A", "From B, edited in A"];
    assert.deepEqual(await texts(a, id), want);
    assert.deepEqual(await texts(b, id), want);
    // A third tab opened now reads exactly that from the store.
    const c = await openTab("two-tabs-1");
    assert.deepEqual(await texts(c, id), want);
  });

  it("applies another tab's change between requests, never inside one", async () => {
    const a = await openTab("two-tabs-2");
    const b = await openTab("two-tabs-2");
    const id = (await sync(a, { action: "create_field", field: "main", to: "Calc" })).field!;
    await sync(a, { action: "put_card", field: id, card: { id: "d", text: "/data\nk,v\na,1\nb,2" } });
    await sync(a, { action: "put_card", field: id, card: { id: "s", text: "/compute sum v" } });
    await sync(a, { action: "put_wire", field: id, wire: { id: "w", fromId: "d", toId: "s", kind: "flow" } });
    await settle();
    // B runs while A changes the table: B's run finishes on one document, then takes A's.
    const run = b.request("app_run_ui", { field: id });
    await sync(a, { action: "put_card", field: id, card: { id: "d", text: "/data\nk,v\na,10\nb,20" } });
    await run;
    await settle();
    const doc = (await sync(b, { action: "get", field: id })).doc;
    assert.equal(doc.cards.find((c) => c.id === "d")!.text, "/data\nk,v\na,10\nb,20");
    assert.equal(doc.cards.find((c) => c.id === "s")!.lastOutput, 30);
  });
});

describe("when the browser does not keep the work", { skip: BROWSER_ONLY }, () => {
  it("reports a failed save, keeps the change, and stores it with the next one", async () => {
    const a = await openTab("two-tabs-3");
    const seen: StorageStatus[] = [];
    a.onStorageStatus!((s) => seen.push(s));
    const id = (await sync(a, { action: "create_field", field: "main", to: "Disk" })).field!;
    fakeIdbControl.failWrites = 1;
    await sync(a, { action: "put_card", field: id, card: { id: "one", text: "One" } });
    assert.equal(seen.at(-1), "save-failed");
    assert.deepEqual(await texts(a, id), ["One"], "the tab keeps the change");
    const fresh = await openTab("two-tabs-3");
    assert.deepEqual(await texts(fresh, id), [], "nothing reached the store");
    await sync(a, { action: "put_card", field: id, card: { id: "two", text: "Two" } });
    assert.equal(seen.at(-1), "ok");
    const later = await openTab("two-tabs-3");
    assert.deepEqual(await texts(later, id), ["One", "Two"], "the failed change was stored with the next one");
  });

  it("opens in memory when IndexedDB is refused, and works", async () => {
    fakeIdbControl.failOpen = true;
    try {
      const a = await openTab("two-tabs-4");
      const seen: StorageStatus[] = [];
      a.onStorageStatus!((s) => seen.push(s));
      assert.deepEqual(seen, ["memory-only"]);
      assert.equal(a.persistence(), null);
      assert.equal(a.defaultField(null), "main");
      await sync(a, { action: "put_card", field: "main", card: { id: "m", text: "Mine" } });
      assert.deepEqual(await texts(a, "main"), ["Mine"]);
    } finally {
      fakeIdbControl.failOpen = false;
    }
  });
});

describe("a fresh browser (no training)", { skip: BROWSER_ONLY }, () => {
  it("keeps no thought and seeds none: it opens on one empty, untitled thought with no words in it", async () => {
    const seen: string[][] = [];
    const a = await openTab("fresh-1", { leave: (docs) => (seen.push(docs.map((d) => d.id)), false) });
    assert.deepEqual(seen, [[]], "nothing was there before the page asked");
    assert.deepEqual(a.fields!(), [], "nothing was seeded");
    const field = a.defaultField(null);
    assert.equal(field, "main");
    const snap = await sync(a, { action: "get", field });
    assert.equal(snap.doc.cards.length, 0, "no Tinks");
    assert.equal(snap.doc.boxes.length, 0, "no boxes");
    assert.equal(snap.doc.wires.length, 0, "no wires");
    assert.equal(snap.doc.strokes?.length ?? 0, 0, "no ink");
    assert.equal(snap.doc.title ?? null, null, "no title: the page shows it as an empty thought");
    assert.equal(snap.fieldTitles?.[field], field, "known only by its id");
  });

  it("refuses the old first-visit and demo actions", async () => {
    const a = await openTab("fresh-2");
    for (const action of ["restore_hello", "seed_demo", "load_demo"]) {
      await assert.rejects(sync(a, { action, field: "main" }), /Unknown app_sync action/, action);
    }
    assert.deepEqual(a.fields!(), [], "nothing was made");
  });
});

