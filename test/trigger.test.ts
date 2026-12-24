import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { parseTriggerSpec, nextTriggerAt, isTriggerDue } from "../src/engine/trigger.js";
import { parseCard } from "../src/engine/parser.js";
import { FieldStore } from "../src/engine/runtime.js";

test("parseTriggerSpec parses intervals, daily, weekly, cron, and [paused]", () => {
  const iv = parseTriggerSpec("/every 15m");
  assert.equal(iv.kind, "interval");
  assert.equal(iv.intervalMs, 15 * 60_000);
  assert.equal(iv.label, "Every 15m");
  assert.equal(iv.error, undefined);

  const tooFast = parseTriggerSpec("/every 5s");
  assert.ok(tooFast.error);

  const daily = parseTriggerSpec("/every day at 9:30am");
  assert.equal(daily.kind, "daily");
  assert.equal(daily.hour, 9);
  assert.equal(daily.minute, 30);
  assert.equal(daily.label, "Daily at 09:30");

  const weekly = parseTriggerSpec("/every weekdays at 08:00 [paused]");
  assert.equal(weekly.kind, "weekly");
  assert.equal(weekly.weekday, -1);
  assert.equal(weekly.paused, true);
  assert.equal(weekly.label, "Weekdays at 08:00");

  const cron = parseTriggerSpec("/cron 0 9 * * 1-5");
  assert.equal(cron.kind, "cron");
  assert.equal(cron.cronExpr, "0 9 * * 1-5");
  assert.equal(cron.error, undefined);
});

test("nextTriggerAt and isTriggerDue evaluate due windows accurately", () => {
  const spec = parseTriggerSpec("/every 10m");
  const t0 = Date.parse("2026-06-01T10:00:00.000Z");
  assert.equal(nextTriggerAt(spec, t0), t0 + 10 * 60_000);
  assert.equal(isTriggerDue(spec, new Date(t0).toISOString(), null, t0 + 5 * 60_000), false);
  assert.equal(isTriggerDue(spec, new Date(t0).toISOString(), null, t0 + 10 * 60_000), true);

  const paused = parseTriggerSpec("/every 10m [paused]");
  assert.equal(isTriggerDue(paused, new Date(t0).toISOString(), null, t0 + 60 * 60_000), false);

  const cron = parseTriggerSpec("/cron 30 14 * * *");
  const nextCron = nextTriggerAt(cron, Date.parse("2026-06-01T14:00:00"));
  assert.ok(nextCron !== null);
  const d = new Date(nextCron!);
  assert.equal(d.getHours(), 14);
  assert.equal(d.getMinutes(), 30);
});

test("/every card fires on reactToChange and propagates output to wired /compute", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tinking-trigger-"));
  try {
    const store = new FieldStore(dir);
    const trig = store.putCard("main", { text: "/every 15m\nMorning check" });
    const comp = store.putCard("main", { text: "/compute pick count, schedule, payload" });
    assert.equal(parseCard(trig.text).kind, "trigger");
    store.putWire("main", { fromId: trig.id, toId: comp.id, kind: "flow" });

    await store.reactToChange("main", { changedCardIds: [trig.id], origin: "cron" });
    const doc = store.loadReadOnly("main");
    const tAfter = doc.cards.find((c) => c.id === trig.id)!;
    const cAfter = doc.cards.find((c) => c.id === comp.id)!;
    assert.equal(tAfter.status, "ran");
    assert.equal(tAfter.meta?.trigger?.count, 1);
    assert.ok(tAfter.meta?.trigger?.nextFireAt);
    assert.equal(cAfter.status, "ran");
    assert.deepEqual(cAfter.lastOutput, [{ count: 1, schedule: "Every 15m", payload: "Morning check" }]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
