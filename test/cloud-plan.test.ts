// `tinking plan`: the plans, yours, and Stripe's two pages, against a small fake of the service's
// billing doors that keeps what it was sent. Nothing here starts a real opener: every test passes
// its own.
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { EventEmitter } from "node:events";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { SIGN_IN_FIRST, CloudRefusal, cloudNet, dayText, login, moneyText, openInBrowser, planCommand, writeCloud } from "../src/cli/cloud.js";

const KEY = `tk_${"7a".repeat(24)}`;
const USAGE = "Usage: tinking plan [monthly|yearly|lifetime|manage] [--print]";
const NOT_STRIPE = "The service sent an address that is not Stripe's.";
const CHECKOUT = "https://checkout.stripe.com/c/pay/cs_test_a1#fid=x";
const PORTAL = "https://billing.stripe.com/p/session/test_b2";
const repoRoot = path.resolve(import.meta.dirname, "../..");
const binPath = path.join(repoRoot, "bin/tinking.mjs");

const PLANS = [
  { plan: "monthly", amount: 800, currency: "usd", every: "month" },
  { plan: "yearly", amount: 8000, currency: "usd", every: "year" },
  { plan: "lifetime", amount: 25000, currency: "usd", every: null },
];
const LIST = ["Tinking Cloud", "  monthly   $8 a month", "  yearly    $80 a year", "  lifetime  $250 once", ""];
const TO_PAY = "To pay: tinking plan monthly, tinking plan yearly or tinking plan lifetime";

interface Call {
  method: string;
  path: string;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}
type Answer = { status: number; body?: unknown };
interface Fake {
  url: string;
  calls: Call[];
  plans: unknown;
  billing: unknown;
  checkout: Answer;
  portal: Answer;
  me: Answer;
  hang: boolean;
  /** Hold the price list until the billing request has arrived. */
  holdPlans: boolean;
  close: () => Promise<void>;
}

async function startFake(): Promise<Fake> {
  const fake = { calls: [] as Call[] } as Fake;
  let releasePlans: (() => void) | null = null;
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const call: Call = { method: req.method ?? "GET", path: req.url ?? "/", headers: req.headers, body: Buffer.concat(chunks) };
      fake.calls.push(call);
      if (fake.hang) return; // never answers
      const send = (a: Answer) => {
        res.writeHead(a.status, { "content-type": "application/json" });
        res.end(a.body === undefined ? "" : typeof a.body === "string" ? a.body : JSON.stringify(a.body));
      };
      const owner = () => {
        if (req.headers.authorization === `Bearer ${KEY}`) return true;
        send({ status: 401, body: { error: "This needs the owner's key." } });
        return false;
      };
      const p = call.path;
      if (p === "/api/plans" && call.method === "GET") {
        const answer = () => send({ status: 200, body: { plans: fake.plans } });
        if (fake.holdPlans && !fake.calls.some((c) => c.path === "/api/billing")) releasePlans = answer;
        else answer();
        return;
      }
      if (p === "/api/billing" && call.method === "GET") {
        if (!owner()) return;
        send({ status: 200, body: fake.billing });
        releasePlans?.();
        releasePlans = null;
        return;
      }
      if (p === "/api/me" && call.method === "GET") return send(fake.me);
      if (p === "/api/billing/checkout" && call.method === "POST") return owner() && send(fake.checkout);
      if (p === "/api/billing/portal" && call.method === "POST") return owner() && send(fake.portal);
      send({ status: 404, body: { error: "There is no door here." } });
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  fake.url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  fake.close = () =>
    new Promise<void>((r) => {
      server.closeAllConnections();
      server.close(() => r());
    });
  return fake;
}

const made: string[] = [];
function tmpDir(tag: string): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `tk-plan-${tag}-`));
  made.push(d);
  return d;
}

/** A recording opener. */
function opener() {
  const opened: string[] = [];
  return { opened, open: (u: string) => void opened.push(u) };
}

function runCli(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [binPath, ...args], { env: { ...process.env } }, (err, stdout, stderr) => {
      resolve({ code: err ? ((err as { code?: number }).code ?? 1) : 0, stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

describe("tinking plan", () => {
  let fake: Fake;
  let other: Fake;
  let dir: string; // signed in to `fake`
  let out: string; // not signed in
  before(async () => {
    fake = await startFake();
    other = await startFake();
    dir = tmpDir("in");
    writeCloud(dir, { api: fake.url, key: KEY, handle: "tink" });
    out = tmpDir("out");
  });
  after(async () => {
    await fake.close();
    await other.close();
    for (const d of made) fs.rmSync(d, { recursive: true, force: true });
  });
  beforeEach(() => {
    for (const f of [fake, other]) {
      f.calls.length = 0;
      f.plans = PLANS;
      f.billing = { handle: "tink", member: false, plan: null, status: null, renewsAt: null, endsAt: null, pastDue: false };
      f.checkout = { status: 200, body: { url: CHECKOUT } };
      f.portal = { status: 200, body: { url: PORTAL } };
      f.me = { status: 200, body: { handle: "tink" } };
      f.hang = false;
      f.holdPlans = false;
    }
    cloudNet.timeoutMs = 30_000;
  });

  const billing = (b: Record<string, unknown>) => {
    fake.billing = { handle: "tink", member: true, plan: null, status: "active", renewsAt: null, endsAt: null, pastDue: false, ...b };
  };

  describe("not signed in", () => {
    it("lists the plans from --api, with no authorization, and says to sign in", async () => {
      const lines = await planCommand(out, [], { api: other.url, defaultApi: fake.url });
      assert.deepEqual(lines, [...LIST, "To pay, sign in first: tinking login --key <your key>"]);
      assert.ok(SIGN_IN_FIRST.endsWith("tinking login --key <your key>"));
      assert.equal(fake.calls.length, 0);
      assert.equal(other.calls.length, 1);
      assert.equal(other.calls[0]!.path, "/api/plans");
      assert.equal(other.calls[0]!.headers.authorization, undefined);
    });

    it("asks the default service when no --api is given", async () => {
      await planCommand(out, [], { defaultApi: fake.url });
      assert.equal(fake.calls.length, 1);
      assert.equal(fake.calls[0]!.path, "/api/plans");
      assert.equal(fake.calls[0]!.headers.authorization, undefined);
    });

    it("pay and manage say to sign in first and send nothing", async () => {
      for (const w of ["monthly", "yearly", "lifetime", "manage"]) {
        const o = opener();
        await assert.rejects(planCommand(out, [w], { open: o.open, defaultApi: fake.url }), (e: CloudRefusal) => e.message === SIGN_IN_FIRST);
        assert.deepEqual(o.opened, []);
      }
      assert.equal(fake.calls.length, 0);
    });
  });

  describe("signed in: yours", () => {
    const run = (timeZone = "UTC") => planCommand(dir, [], { timeZone, api: other.url });

    it("asks both doors on the stored service, the key only to billing", async () => {
      await run();
      assert.equal(other.calls.length, 0);
      const byPath = Object.fromEntries(fake.calls.map((c) => [c.path, c]));
      assert.equal(byPath["/api/plans"]!.headers.authorization, undefined);
      assert.equal(byPath["/api/billing"]!.headers.authorization, `Bearer ${KEY}`);
    });

    it("the two reads are under way at the same time", async () => {
      // The price list is held until the billing request arrives: reads one after the other never finish.
      cloudNet.timeoutMs = 1500;
      fake.holdPlans = true;
      assert.deepEqual(await run(), [...LIST, "@tink has no plan.", TO_PAY]);
    });

    it("no plan", async () => {
      assert.deepEqual(await run(), [...LIST, "@tink has no plan.", TO_PAY]);
    });

    const at = Date.UTC(2027, 0, 11, 12); // noon on 11 January 2027, UTC

    it("monthly, renewing", async () => {
      billing({ plan: "monthly", renewsAt: at });
      assert.deepEqual(await run(), [...LIST, "@tink has the monthly plan. It renews on 11 January 2027.", "Card, invoices, cancel: tinking plan manage"]);
    });

    it("yearly, ending", async () => {
      billing({ plan: "yearly", endsAt: Date.UTC(2027, 11, 11, 12) });
      assert.deepEqual(await run(), [...LIST, "@tink has the yearly plan. It ends on 11 December 2027 and will not renew.", "Card, invoices, cancel: tinking plan manage"]);
    });

    it("neither date, or times that are not dates", async () => {
      for (const t of [null, 1.5, Date.UTC(2019, 11, 31), Date.UTC(2101, 0, 2), "1800000000000"]) {
        billing({ plan: "monthly", renewsAt: t, endsAt: t });
        assert.deepEqual(await run(), [...LIST, "@tink has the monthly plan.", "Card, invoices, cancel: tinking plan manage"], String(t));
      }
    });

    it("past due", async () => {
      billing({ plan: "monthly", renewsAt: at, pastDue: true });
      assert.deepEqual(await run(), [
        ...LIST,
        "@tink has the monthly plan. It renews on 11 January 2027.",
        "The last payment did not go through. Stripe is trying the card again.",
        "Card, invoices, cancel: tinking plan manage",
      ]);
    });

    it("past due only when it is exactly true", async () => {
      for (const pastDue of ["yes", 1, "true", false, null]) {
        billing({ plan: "monthly", renewsAt: at, pastDue });
        assert.deepEqual(await run(), [...LIST, "@tink has the monthly plan. It renews on 11 January 2027.", "Card, invoices, cancel: tinking plan manage"], String(pastDue));
      }
    });

    it("lifetime, and nothing more", async () => {
      billing({ plan: "lifetime", pastDue: true });
      assert.deepEqual(await run(), [...LIST, "@tink has Tinking Cloud for life."]);
    });

    it("a member with plan null", async () => {
      billing({ plan: null });
      assert.deepEqual(await run(), [...LIST, "@tink has a plan.", "Card, invoices, cancel: tinking plan manage"]);
    });

    it("a malformed answer", async () => {
      for (const b of [{ member: "yes" }, {}, [], "member", null]) {
        fake.billing = b;
        await assert.rejects(run(), (e: CloudRefusal) => e.status === 502 && e.message === "The service did not say what plan this handle has.", JSON.stringify(b));
      }
    });

    it("the day is the person's own: the same instant is the next day further east", async () => {
      billing({ plan: "monthly", renewsAt: at });
      assert.equal((await run("Pacific/Kiritimati"))[5], "@tink has the monthly plan. It renews on 12 January 2027.");
      assert.equal(dayText(Date.UTC(2027, 0, 11, 23), "UTC"), "11 January 2027");
      assert.equal(dayText(Date.UTC(2027, 0, 11, 23), "Asia/Tokyo"), "12 January 2027");
    });

    it("a refused read fails the command with the service's sentence, without the key", async () => {
      // The billing door refuses another key: write one the fake does not know.
      const wrong = tmpDir("wrong");
      writeCloud(wrong, { api: fake.url, key: "tk_wrongwrongwrong", handle: "tink" });
      await assert.rejects(planCommand(wrong, []), (e: CloudRefusal) => e.status === 401 && e.message === "This needs the owner's key." && !e.message.includes("tk_wrong"));
    });
  });

  describe("the money and the list", () => {
    const list = async (plans: unknown) => {
      other.plans = plans;
      return planCommand(out, [], { api: other.url });
    };

    it("amounts in each currency's own unit", () => {
      assert.equal(moneyText(800, "usd"), "$8");
      assert.equal(moneyText(850, "usd"), "$8.50");
      assert.equal(moneyText(25000, "usd"), "$250");
      assert.equal(moneyText(800, "eur"), "€8");
      assert.equal(moneyText(1200, "jpy"), "¥1,200");
    });

    it("once, a month, a year", async () => {
      assert.deepEqual((await list([{ plan: "monthly", amount: 850, currency: "usd", every: "month" }, { plan: "yearly", amount: 800, currency: "eur", every: "year" }, { plan: "lifetime", amount: 1200, currency: "jpy", every: null }])).slice(0, 4), [
        "Tinking Cloud",
        "  monthly   $8.50 a month",
        "  yearly    €8 a year",
        "  lifetime  ¥1,200 once",
      ]);
    });

    it("skips each malformed entry, keeps the first of a name twice", async () => {
      const ok = { plan: "monthly", amount: 800, currency: "usd", every: "month" };
      const bad = [
        { ...ok, plan: "weekly" },
        { ...ok, amount: -1 },
        { ...ok, amount: 1.5 },
        { ...ok, amount: "800" },
        { ...ok, amount: 100_000_001 },
        { ...ok, currency: "usdd" },
        { ...ok, currency: "xx1" },
        { ...ok, every: "week" },
        null,
        "monthly",
      ];
      for (const b of bad) {
        assert.deepEqual(await list([b, { plan: "yearly", amount: 8000, currency: "usd", every: "year" }]), ["Tinking Cloud", "  yearly  $80 a year", "", "To pay, sign in first: tinking login --key <your key>"], JSON.stringify(b));
      }
      assert.deepEqual((await list([ok, { ...ok, amount: 900 }]))[1], "  monthly  $8 a month");
      assert.equal((await list([ok, { ...ok, amount: 900 }])).length, 4);
    });

    it("none left, or none listed: one line and no To pay", async () => {
      for (const plans of [[], [{ plan: "weekly", amount: 1, currency: "usd", every: null }], "nope"]) {
        assert.deepEqual(await list(plans), ["Tinking Cloud", "  No plan is for sale yet."]);
      }
      fake.plans = [];
      assert.deepEqual(await planCommand(dir, [], {}), ["Tinking Cloud", "  No plan is for sale yet.", "", "@tink has no plan."]);
    });

    it("To pay names only the plans listed", async () => {
      const lifetime = { plan: "lifetime", amount: 25000, currency: "usd", every: null };
      const yearly = { plan: "yearly", amount: 8000, currency: "usd", every: "year" };
      fake.plans = [lifetime];
      assert.equal((await planCommand(dir, [], {})).at(-1), "To pay: tinking plan lifetime");
      fake.plans = [yearly, lifetime];
      assert.equal((await planCommand(dir, [], {})).at(-1), "To pay: tinking plan yearly or tinking plan lifetime");
      fake.plans = PLANS;
      assert.equal((await planCommand(dir, [], {})).at(-1), TO_PAY);
    });
  });

  describe("pay", () => {
    it("asks the checkout door, shows the lines, opens the address once", async () => {
      for (const plan of ["monthly", "yearly", "lifetime"]) {
        fake.calls.length = 0;
        const o = opener();
        const lines = await planCommand(dir, [plan], { open: o.open });
        assert.deepEqual(lines, [`Opening Stripe's payment page for the ${plan} plan:`, CHECKOUT, "", "When you have paid, `tinking plan` shows it."]);
        assert.deepEqual(o.opened, [CHECKOUT]);
        assert.equal(fake.calls.length, 1);
        const c = fake.calls[0]!;
        assert.equal(c.method, "POST");
        assert.equal(c.path, "/api/billing/checkout");
        assert.equal(c.headers.authorization, `Bearer ${KEY}`);
        assert.equal(c.headers["content-type"], "application/json");
        assert.equal(c.body.toString("utf8"), `{"plan":"${plan}"}`);
      }
    });

    it("--print: the address alone, nothing opened", async () => {
      const o = opener();
      assert.deepEqual(await planCommand(dir, ["monthly"], { open: o.open, print: true }), [CHECKOUT]);
      assert.deepEqual(o.opened, []);
    });

    it("refused: the service's sentence and status, nothing opened, no key", async () => {
      const refusals: Array<[number, string]> = [
        [503, "Paying is not open yet."],
        [503, "That plan is not for sale yet."],
        [409, "This handle already has Tinking Cloud for life."],
        [409, "This handle already has a plan. Change or cancel it on the billing page."],
        [409, "A payment page is being opened for this handle. Try again in a moment."],
        [400, "That plan is not one we sell."],
        [413, "That is more than this door takes."],
        [502, "Stripe did not answer."],
      ];
      for (const [status, error] of refusals) {
        fake.checkout = { status, body: { error } };
        const o = opener();
        const lines: string[] = [];
        await assert.rejects(
          planCommand(dir, ["yearly"], { open: o.open }).then((l) => lines.push(...l)),
          (e: CloudRefusal) => e.message === error && e.status === (status >= 500 ? 502 : status) && !e.message.includes(KEY) && !String(e.stack).includes(KEY),
        );
        assert.deepEqual(o.opened, []);
        assert.deepEqual(lines, []);
      }
      // A sentence that carries the key across character 300: no part of the key is left.
      fake.checkout = { status: 409, body: { error: `${"x".repeat(290)}${KEY} and more` } };
      await assert.rejects(planCommand(dir, ["monthly"], { open: opener().open }), (e: CloudRefusal) => e.status === 409 && !e.message.includes("tk_") && !e.message.includes("7a7a") && e.message.length <= 300);
      // The owner's key refused.
      const wrong = tmpDir("wrongpay");
      writeCloud(wrong, { api: fake.url, key: "tk_notthisone", handle: "tink" });
      await assert.rejects(planCommand(wrong, ["monthly"], { open: opener().open }), (e: CloudRefusal) => e.status === 401 && e.message === "This needs the owner's key.");
    });
  });

  describe("the service's sentence", () => {
    it("the key across the cut is removed through login too", async () => {
      const key = `tk_${"9c".repeat(24)}`;
      fake.me = { status: 400, body: { error: `${"y".repeat(295)}${key}` } };
      await assert.rejects(login(tmpDir("login"), { key, api: fake.url }), (e: CloudRefusal) => e.status === 400 && !e.message.includes("tk_") && !e.message.includes("9c9c"));
    });

    it("control characters reach the person as plain text on one line", async () => {
      fake.checkout = { status: 409, body: { error: "Paying\u001b[2J\u001b]0;owned\u0007 is\n\r\tclosed.\u009b31m  Now." } };
      await assert.rejects(planCommand(dir, ["monthly"], { open: opener().open }), (e: CloudRefusal) => {
        assert.equal(e.message, "Paying [2J ]0;owned is closed. 31m Now.");
        return true;
      });
      fake.me = { status: 400, body: { error: "\u001b[31mNo.\n" } };
      await assert.rejects(login(tmpDir("login2"), { key: KEY, api: fake.url }), (e: CloudRefusal) => e.message === "[31mNo.");
    });
  });

  describe("manage", () => {
    it("asks the portal door with no body, shows the lines, opens the address", async () => {
      const o = opener();
      assert.deepEqual(await planCommand(dir, ["manage"], { open: o.open }), ["Opening Stripe's billing page:", PORTAL]);
      assert.deepEqual(o.opened, [PORTAL]);
      const c = fake.calls[0]!;
      assert.equal(c.method, "POST");
      assert.equal(c.path, "/api/billing/portal");
      assert.equal(c.headers.authorization, `Bearer ${KEY}`);
      assert.equal(c.body.byteLength, 0);
    });

    it("--print: the address alone", async () => {
      const o = opener();
      assert.deepEqual(await planCommand(dir, ["manage"], { open: o.open, print: true }), [PORTAL]);
      assert.deepEqual(o.opened, []);
    });

    it("nothing to manage: the 409 sentence", async () => {
      fake.portal = { status: 409, body: { error: "There is nothing to manage yet." } };
      const o = opener();
      await assert.rejects(planCommand(dir, ["manage"], { open: o.open }), (e: CloudRefusal) => e.status === 409 && e.message === "There is nothing to manage yet.");
      assert.deepEqual(o.opened, []);
    });
  });

  describe("the address is Stripe's before it is shown or opened", () => {
    const bad = (host: string, wrongHost: string): unknown[] => [
      "https://example.com/pay",
      `http://${host}/x`,
      `https://${host}.evil.example/`,
      `https://user@${host}/x`,
      `https://${host}:444/x`,
      "javascript:alert(1)",
      42,
      undefined,
      `https://${host}/${"a".repeat(2001 - `https://${host}/`.length)}`,
      `https://${wrongHost}/x`,
      `https://:pw@${host}/x`,
      `https://${host.toUpperCase()}x/`,
      "not an address",
    ];

    for (const [word, door, host, wrongHost] of [
      ["monthly", "checkout", "checkout.stripe.com", "billing.stripe.com"],
      ["manage", "portal", "billing.stripe.com", "checkout.stripe.com"],
    ] as const) {
      it(`the ${door} door`, async () => {
        for (const url of bad(host, wrongHost)) {
          if (typeof url === "string" && url.length > 2000) assert.equal(url.length, 2001);
          fake[door] = { status: 200, body: url === undefined ? {} : { url } };
          for (const print of [false, true]) {
            const o = opener();
            await assert.rejects(planCommand(dir, [word], { open: o.open, print }), (e: CloudRefusal) => {
              return e.status === 502 && e.message === NOT_STRIPE && (typeof url !== "string" || !e.message.includes(url));
            }, String(url));
            assert.deepEqual(o.opened, [], String(url));
          }
        }
        // What is shown counts too: 1,500 é as sent are 9,000 characters once parsed.
        fake[door] = { status: 200, body: { url: `https://${host}/${"é".repeat(1500)}` } };
        await assert.rejects(planCommand(dir, [word], { print: true }), (e: CloudRefusal) => e.message === NOT_STRIPE);
        // 2,000 characters is still an address.
        const long = `https://${host}/${"a".repeat(2000 - `https://${host}/`.length)}`;
        fake[door] = { status: 200, body: { url: long } };
        assert.deepEqual(await planCommand(dir, [word], { print: true }), [long]);
      });

      it(`the ${door} door: a tab or newline inside is not shown`, async () => {
        fake[door] = { status: 200, body: { url: `https://${host}/a\tb\nc` } };
        const o = opener();
        let lines: string[] = [];
        try {
          lines = await planCommand(dir, [word], { open: o.open });
        } catch (e) {
          assert.equal((e as Error).message, NOT_STRIPE);
        }
        for (const l of lines) assert.ok(!/[\t\n\r]/.test(l), JSON.stringify(l));
        for (const u of o.opened) assert.ok(!/[\t\n\r]/.test(u), JSON.stringify(u));
        if (lines.length) assert.deepEqual(o.opened, [`https://${host}/abc`]);
      });

      it(`the ${door} door: what is shown is the parsed address`, async () => {
        fake[door] = { status: 200, body: { url: `HTTPS://${host.toUpperCase()}/a b/../c` } };
        const o = opener();
        const lines = await planCommand(dir, [word], { open: o.open });
        assert.ok(lines.includes(`https://${host}/c`), JSON.stringify(lines));
        assert.deepEqual(o.opened, [`https://${host}/c`]);
      });
    }
  });

  describe("words", () => {
    it("another word, or more than one: the usage line, nothing sent", async () => {
      for (const words of [["weekly"], ["Monthly"], ["monthly", "yearly"], ["manage", "now"], [""]]) {
        const o = opener();
        await assert.rejects(planCommand(dir, words, { open: o.open }), (e: CloudRefusal) => e.message === USAGE, JSON.stringify(words));
        assert.deepEqual(o.opened, []);
      }
      assert.equal(fake.calls.length, 0);
    });

    it("the command line prints the usage, and the list when not signed in", async () => {
      const u = await runCli(["plan", "weekly", "--data-dir", out]);
      assert.equal(u.code, 1);
      assert.equal(u.stderr.trim(), USAGE);
      const l = await runCli(["plan", "--api", other.url, "--data-dir", out]);
      assert.equal(l.code, 0, l.stderr);
      assert.equal(l.stdout, `${[...LIST, "To pay, sign in first: tinking login --key <your key>"].join("\n")}\n`);
      const help = await runCli(["help"]);
      assert.ok(help.stdout.includes("tinking plan [monthly|yearly|lifetime|manage] [--print]   Tinking Cloud: the plans and yours; pay or manage on Stripe's page"));
    });
  });

  describe("openInBrowser", () => {
    // The fake child is a real EventEmitter: an "error" with no handler throws, as a real child's does.
    const starter = (throws?: "throw") => {
      const started: Array<{ command: string; args: string[]; options: unknown }> = [];
      const child = Object.assign(new EventEmitter(), { unrefs: 0, unref: () => void child.unrefs++ });
      const spawn = (command: string, args: string[], options: unknown) => {
        if (throws === "throw") throw new Error("ENOENT");
        started.push({ command, args, options });
        return child;
      };
      return { started, spawn, fireError: () => child.emit("error", new Error("spawn xdg-open ENOENT")), unrefs: () => child.unrefs };
    };

    it("starts the system's opener with the address as one argument, detached", () => {
      const url = "https://checkout.stripe.com/c/pay/x?a=1&b=2;echo hi";
      const env = { SystemRoot: "D:\\Win" };
      for (const [platform, command, args] of [
        ["darwin", "open", [url.replace(" ", "%20")]],
        ["win32", "D:\\Win\\System32\\rundll32.exe", ["url.dll,FileProtocolHandler", url.replace(" ", "%20")]],
        ["linux", "xdg-open", [url.replace(" ", "%20")]],
        ["freebsd", "xdg-open", [url.replace(" ", "%20")]],
      ] as const) {
        const s = starter();
        assert.equal(openInBrowser(url, { platform, spawn: s.spawn, env }), true);
        assert.deepEqual(s.started, [{ command, args, options: { detached: true, stdio: "ignore" } }]);
        assert.equal(s.unrefs(), 1);
      }
    });

    it("Windows starts its own rundll32 by its full path", () => {
      for (const [env, command] of [
        [{ SystemRoot: "C:\\WINNT", windir: "E:\\Other" }, "C:\\WINNT\\System32\\rundll32.exe"],
        [{ windir: "E:\\Other" }, "E:\\Other\\System32\\rundll32.exe"],
        [{}, "C:\\Windows\\System32\\rundll32.exe"],
      ] as const) {
        const s = starter();
        openInBrowser("https://billing.stripe.com/x", { platform: "win32", spawn: s.spawn, env });
        assert.equal(s.started[0]!.command, command);
      }
    });

    it("starts nothing for an address that is not https", () => {
      for (const url of ["http://checkout.stripe.com/x", "file:///etc/passwd", "javascript:alert(1)", "not a url", ""]) {
        const s = starter();
        assert.equal(openInBrowser(url, { platform: "darwin", spawn: s.spawn }), false);
        assert.deepEqual(s.started, []);
      }
    });

    it("a starter that throws, or a child that reports an error, makes no error", () => {
      assert.equal(openInBrowser("https://billing.stripe.com/x", { platform: "linux", spawn: starter("throw").spawn }), false);
      const s = starter();
      assert.equal(openInBrowser("https://billing.stripe.com/x", { platform: "linux", spawn: s.spawn }), true);
      assert.doesNotThrow(() => s.fireError());
    });
  });

  describe("a service that does not answer", () => {
    it("ends with the did-not-answer sentence", async () => {
      cloudNet.timeoutMs = 300;
      fake.hang = true;
      for (const words of [[], ["monthly"], ["manage"]]) {
        const o = opener();
        await assert.rejects(planCommand(dir, words, { open: o.open }), /did not answer in time\./);
        assert.deepEqual(o.opened, []);
      }
    });
  });
});
