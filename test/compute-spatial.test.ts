import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  parseCard,
  loadDataCard,
  runComputePipeline,
  syncBoxMembership,
  moveBoxWithMembers,
} from "../src/engine/index.js";
import type { FieldDocument } from "../src/types.js";

function makeDoc(): FieldDocument {
  const now = new Date().toISOString();
  return {
    version: 1,
    name: "spatial-test",
    updatedAt: now,
    camera: { x: 0, y: 0, zoom: 1 },
    boxes: [
      {
        id: "b1",
        title: "Core Box",
        x: 100,
        y: 100,
        w: 400,
        h: 300,
        color: "sky",
        locked: false,
        author: "user",
      },
    ],
    cards: [
      {
        id: "c-inside",
        x: 140,
        y: 150,
        w: 200,
        h: 100,
        text: "Inside card",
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
      {
        id: "c-outside",
        x: 650,
        y: 150,
        w: 200,
        h: 100,
        text: "Bystander card",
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
    wires: [],
  };
}

describe("loadDataCard — JSON, CSV, Markdown table, depth, and path traversal safety", () => {
  it("loads inline JSON, CSV, and Markdown pipe tables with numeric coercion", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fw-data-"));
    try {
      const jsonParsed = parseCard('/data\n[{"name":"api","ms":42},{"name":"db","ms":120}]');
      const jsonRows = loadDataCard(jsonParsed, tmp) as Array<Record<string, unknown>>;
      assert.equal(jsonRows.length, 2);
      assert.equal(jsonRows[0].ms, 42);

      const csvParsed = parseCard("/data\nservice,errors,latency\nauth,2,45\nbilling,12,210");
      const csvRows = loadDataCard(csvParsed, tmp) as Array<Record<string, unknown>>;
      assert.equal(csvRows.length, 2);
      assert.equal(csvRows[1].service, "billing");
      assert.equal(csvRows[1].errors, 12);
      assert.equal(csvRows[1].latency, 210);

      const mdParsed = parseCard(
        "/data\n| vendor | status | amount |\n| --- | --- | --- |\n| Acme | unpaid | 450 |\n| Globex | paid | 900 |"
      );
      const mdRows = loadDataCard(mdParsed, tmp) as Array<Record<string, unknown>>;
      assert.equal(mdRows.length, 2);
      assert.equal(mdRows[0].vendor, "Acme");
      assert.equal(mdRows[0].amount, 450);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("supports (shallow) summary mode vs (deep) full records", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fw-depth-"));
    try {
      const text =
        "/data (shallow)\nid,val\n1,10\n2,20\n3,30\n4,40\n5,50";
      const shallow = loadDataCard(parseCard(text), tmp) as {
        count: number;
        fields: string[];
        sample: unknown[];
      };
      assert.equal(shallow.count, 5);
      assert.deepEqual(shallow.fields, ["id", "val"]);
      assert.equal(shallow.sample.length, 3);

      const deep = loadDataCard(
        parseCard("/data (deep)\nid,val\n1,10\n2,20\n3,30\n4,40\n5,50"),
        tmp
      ) as unknown[];
      assert.equal(deep.length, 5);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("loads safe workspace files and rejects path traversal (../outside)", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fw-sec-"));
    try {
      fs.writeFileSync(path.join(tmp, "ok.csv"), "k,v\na,1\nb,2\n", "utf8");
      const ok = loadDataCard(parseCard("/data file:ok.csv"), tmp) as Array<Record<string, unknown>>;
      assert.equal(ok.length, 2);
      assert.equal(ok[0].k, "a");

      assert.throws(() => {
        loadDataCard(parseCard("/data file:../outside.csv"), tmp);
      });
      assert.throws(() => {
        loadDataCard(parseCard("/data file:/etc/passwd"), tmp);
      });
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe("runComputePipeline — all compute operators", () => {
  const sample = [
    { id: 1, team: "core", status: "unpaid", amount: 100 },
    { id: 2, team: "core", status: "unpaid", amount: 300 },
    { id: 3, team: "edge", status: "paid", amount: 200 },
    { id: 4, team: "edge", status: "unpaid", amount: 500 },
    { id: 4, team: "edge", status: "unpaid", amount: 500 },
  ];

  it("supports dedupe, filter, sort, pick, map, limit", () => {
    const res = runComputePipeline(
      "dedupe id | filter status = unpaid | sort -amount | map gross=amount * 1.1 | pick id,team,gross | limit 2",
      sample
    ) as Array<Record<string, unknown>>;
    assert.equal(res.length, 2);
    assert.equal(res[0].id, 4);
    assert.equal(res[0].team, "edge");
    assert.ok(Math.abs(Number(res[0].gross) - 550) < 0.001);
    assert.equal(res[1].id, 2);
    assert.deepEqual(Object.keys(res[0]).sort(), ["gross", "id", "team"]);
  });

  it("supports group aggregations (sum, avg, min, max, count) and scalar reducers", () => {
    const deduped = runComputePipeline("dedupe id", sample);
    assert.equal(runComputePipeline("sum amount", deduped), 1100);
    assert.equal(runComputePipeline("avg amount", deduped), 275);
    assert.equal(runComputePipeline("min amount", deduped), 100);
    assert.equal(runComputePipeline("max amount", deduped), 500);
    assert.equal(runComputePipeline("count", deduped), 4);

    const grouped = runComputePipeline("dedupe id | group team sum amount | sort -sum", sample) as Array<
      Record<string, unknown>
    >;
    assert.equal(grouped.length, 2);
    assert.equal(grouped[0].team, "edge");
    const edgeTotal = grouped[0].sum ?? grouped[0].value ?? grouped[0].amount;
    assert.equal(edgeTotal, 700);
  });

  it("supports template and calc", () => {
    const tpl = runComputePipeline("template {{team}}: ${{amount}}", [
      { team: "core", amount: 100 },
      { team: "edge", amount: 500 },
    ]);
    assert.ok(JSON.stringify(tpl).includes("core: $100"));
    assert.ok(JSON.stringify(tpl).includes("edge: $500"));

    assert.equal(runComputePipeline("calc (10 + 5) * 3", null), 45);
  });
});

describe("spatial — syncBoxMembership & moveBoxWithMembers", () => {
  it("sets boxId when card center is inside box and clears it when dragged out", () => {
    const doc = makeDoc();
    syncBoxMembership(doc);
    assert.equal(doc.cards[0].boxId, "b1");
    assert.equal(doc.cards[1].boxId, null);

    // Drag card out of box
    doc.cards[0].x = 900;
    doc.cards[0].y = 900;
    syncBoxMembership(doc);
    assert.equal(doc.cards[0].boxId, null);

    // Drag card back into box
    doc.cards[0].x = 180;
    doc.cards[0].y = 180;
    syncBoxMembership(doc);
    assert.equal(doc.cards[0].boxId, "b1");
  });

  it("moves box members with box and never swallows bystander cards", () => {
    const doc = makeDoc();
    syncBoxMembership(doc);
    assert.equal(doc.cards[0].boxId, "b1");
    assert.equal(doc.cards[1].boxId, null);

    const bystanderOrigX = doc.cards[1].x;
    const bystanderOrigY = doc.cards[1].y;
    const memberOrigX = doc.cards[0].x;
    const memberOrigY = doc.cards[0].y;

    // Move box directly on top of the bystander card (x: 600, y: 100 -> dx = +500, dy = 0)
    moveBoxWithMembers(doc, "b1", 600, 100);

    // Box moved
    assert.equal(doc.boxes[0].x, 600);
    assert.equal(doc.boxes[0].y, 100);

    // Original member moved by +500
    assert.equal(doc.cards[0].x, memberOrigX + 500);
    assert.equal(doc.cards[0].y, memberOrigY);
    assert.equal(doc.cards[0].boxId, "b1");

    // Bystander did NOT move and was NOT swallowed
    assert.equal(doc.cards[1].x, bystanderOrigX);
    assert.equal(doc.cards[1].y, bystanderOrigY);
    assert.equal(doc.cards[1].boxId, null);
  });
});
