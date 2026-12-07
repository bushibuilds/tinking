import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseCard,
  toggleTodoInText,
  evaluateExpr,
  evaluatePredicate,
} from "../src/engine/index.js";

describe("parseCard — all 8 card kinds & metadata", () => {
  it("parses idea cards with bold title, todos, tags, mentions, and folded notes", () => {
    const text = [
      "**Release Checklist** for @alice and @bob_1 [[launch]] [[ops]]",
      "- [ ] Run smoke tests",
      "- [x] Tag release",
      "* [X] Update changelog",
      "∴ Why::Needed before Friday freeze",
    ].join("\n");

    const parsed = parseCard(text);
    assert.equal(parsed.kind, "idea");
    assert.equal(parsed.isActionable, false);
    assert.equal(parsed.title, "Release Checklist");
    assert.equal(parsed.todos.length, 3);
    assert.deepEqual(parsed.todos[0], {
      text: "Run smoke tests",
      checked: false,
      lineIndex: 1,
    });
    assert.equal(parsed.todos[1].checked, true);
    assert.equal(parsed.todos[2].checked, true);
    assert.ok(parsed.tags.includes("launch"));
    assert.ok(parsed.tags.includes("ops"));
    assert.deepEqual(parsed.mentions, ["alice", "bob_1"]);
    assert.equal(parsed.foldedNotes.length, 1);
    assert.equal(parsed.foldedNotes[0].label.trim(), "Why");
    assert.equal(parsed.foldedNotes[0].body.trim(), "Needed before Friday freeze");
  });

  it("toggles todos in text cleanly", () => {
    const text = "Tasks\n- [ ] First\n- [x] Second";
    const toggled1 = toggleTodoInText(text, 1);
    assert.equal(toggled1, "Tasks\n- [x] First\n- [x] Second");
    const toggled2 = toggleTodoInText(toggled1, 2);
    assert.equal(toggled2, "Tasks\n- [x] First\n- [ ] Second");
  });

  it("parses /data cards with (shallow), (deep), and file: path", () => {
    const shallow = parseCard("/data (shallow) file:records/invoices.csv\n");
    assert.equal(shallow.kind, "data");
    assert.equal(shallow.isActionable, true);
    assert.equal(shallow.dataDepth, "shallow");
    assert.equal(shallow.dataFile, "records/invoices.csv");

    const deep = parseCard("/data\nname,amount\nalpha,10\nbeta,20");
    assert.equal(deep.kind, "data");
    assert.equal(deep.isActionable, true);
    assert.equal(deep.dataDepth, "deep");
    assert.ok(deep.body.includes("name,amount"));

    const recordsAlias = parseCard("/records\n[{\"a\":1}]");
    assert.equal(recordsAlias.kind, "data");
    assert.equal(recordsAlias.isActionable, true);
  });

  it("parses /compute cards and fenced ```compute blocks", () => {
    const inline = parseCard("/compute filter amount > 100 | sort -amount");
    assert.equal(inline.kind, "compute");
    assert.equal(inline.isActionable, true);
    assert.ok(inline.body.includes("filter amount > 100"));

    const fenced = parseCard(
      "Invoice rollup\n```compute\nfilter status = unpaid\nsum amount\n```"
    );
    assert.equal(fenced.kind, "compute");
    assert.equal(fenced.isActionable, true);
    assert.ok(fenced.body.includes("filter status = unpaid"));
    assert.ok(fenced.body.includes("sum amount"));
  });

  it("parses ? and /if condition cards", () => {
    const q = parseCard("? count > 0");
    assert.equal(q.kind, "condition");
    assert.equal(q.isActionable, true);
    assert.equal(q.body.trim(), "count > 0");

    const ifCard = parseCard("/if total >= 500 && status = active");
    assert.equal(ifCard.kind, "condition");
    assert.equal(ifCard.isActionable, true);
    assert.equal(ifCard.body.trim(), "total >= 500 && status = active");
  });

  it("parses /sh and /term shell cards", () => {
    const sh = parseCard("/sh echo hello");
    assert.equal(sh.kind, "shell");
    assert.equal(sh.isActionable, true);
    assert.equal(sh.body.trim(), "echo hello");

    const term = parseCard("/term\nls -la\necho done");
    assert.equal(term.kind, "shell");
    assert.equal(term.isActionable, true);
    assert.ok(term.body.includes("ls -la"));
  });

  it("parses /ask cards as non-actionable", () => {
    const ask = parseCard("/ask Should we deploy to staging first?");
    assert.equal(ask.kind, "ask");
    assert.equal(ask.isActionable, false);
    assert.ok(ask.body.includes("Should we deploy to staging first?"));
  });

  it("parses ∴ result cards as non-actionable", () => {
    const res = parseCard("∴ Result\n42");
    assert.equal(res.kind, "result");
    assert.equal(res.isActionable, false);
  });

  it("parses /<role> agent cards with lowercased role", () => {
    const reviewer = parseCard("/AI [role=Reviewer] Audit the SQL query for injection\nCheck indexes too.");
    assert.equal(reviewer.kind, "agent");
    assert.equal(reviewer.role, "reviewer");
    assert.equal(reviewer.isActionable, true);
    assert.ok(reviewer.body.includes("Audit the SQL query"));

    const coder = parseCard("/ai [role=coder] Implement retry backoff");
    assert.equal(coder.kind, "agent");
    assert.equal(coder.role, "coder");
    assert.equal(coder.isActionable, true);
  });
});

describe("evaluateExpr & evaluatePredicate — safe recursive-descent evaluator", () => {
  it("evaluates arithmetic, precedence, unary minus, and parentheses", () => {
    assert.equal(evaluateExpr("2 + 3 * 4", {}), 14);
    assert.equal(evaluateExpr("(2 + 3) * 4", {}), 20);
    assert.equal(evaluateExpr("10 - 3 * 2 + 8 / 4", {}), 6);
    assert.equal(evaluateExpr("17 % 5", {}), 2);
    assert.equal(evaluateExpr("-5 + 12", {}), 7);
    assert.equal(evaluateExpr("price * qty", { price: 12.5, qty: 4 }), 50);
  });

  it("evaluates boolean operators, keywords, and comparisons", () => {
    assert.equal(evaluatePredicate("a > 5 && b <= 10", { a: 6, b: 10 }), true);
    assert.equal(evaluatePredicate("a > 5 and not (b == 10)", { a: 6, b: 10 }), false);
    assert.equal(evaluatePredicate("x == null || y != 'no'", { x: null, y: "no" }), true);
    assert.equal(evaluatePredicate("flag or count >= 3", { flag: false, count: 3 }), true);
  });

  it("supports bare-word equality like status = unpaid", () => {
    assert.equal(evaluatePredicate("status = unpaid", { status: "unpaid" }), true);
    assert.equal(evaluatePredicate("status = unpaid", { status: "paid" }), false);
    assert.equal(evaluatePredicate('status = "unpaid"', { status: "unpaid" }), true);
    assert.equal(evaluatePredicate("tier != free", { tier: "pro" }), true);
  });

  it("resolves dotted property paths and helper functions", () => {
    const ctx = {
      row: { name: "Acme Corp", amount: 1200 },
      text: "Review status: APPROVED by lead",
      items: [1, 2, 3],
    };
    assert.equal(evaluateExpr("row.amount * 2", ctx), 2400);
    assert.equal(evaluatePredicate('contains(row.name, "Acme")', ctx), true);
    assert.equal(evaluatePredicate('contains("APPROVED")', ctx), true);
    assert.equal(evaluatePredicate('startsWith(row.name, "Acme")', ctx), true);
    assert.equal(evaluatePredicate('endsWith(row.name, "Corp")', ctx), true);
    assert.equal(evaluatePredicate('matches(text, "APPROV(ED|AL)")', ctx), true);
    assert.equal(evaluateExpr("len(items)", ctx), 3);
    assert.equal(evaluateExpr("lower(row.name)", ctx), "acme corp");
    assert.equal(evaluateExpr("upper(row.name)", ctx), "ACME CORP");
  });

  it("blocks prototype-chain access (__proto__, constructor, prototype)", () => {
    const ctx = { row: { a: 1 } };
    assert.equal(evaluateExpr("__proto__", ctx), undefined);
    assert.equal(evaluateExpr("constructor", ctx), undefined);
    assert.equal(evaluateExpr("row.__proto__", ctx), undefined);
    assert.equal(evaluateExpr("row.constructor", ctx), undefined);
    assert.equal(evaluateExpr("row.constructor.constructor", ctx), undefined);
    assert.equal(evaluateExpr("row.prototype", ctx), undefined);
  });
});
