// Point M: the old pages are gone from what the app shows. No way to the shelf or Popular, no "Field" in
// a portal to a thought that is not there, and a shared view that is missing points to the Collective.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");
const read = (f: string) => fs.readFileSync(path.join(ROOT, f), "utf8");

describe("the old pages are gone from the app", () => {
  it("no page, menu row or link goes to /shelf, /popular, /key or an Account panel", () => {
    for (const f of fs.readdirSync(path.join(ROOT, "src/ui")).filter((x) => x.endsWith(".ts"))) {
      const src = read(`src/ui/${f}`).replace(/^\s*(?:\/\/|\*).*$/gm, "");
      assert.doesNotMatch(src, /["'`]\/(?:shelf|popular|key)(?:["'`?#/])/, `${f}: an old address`);
      assert.doesNotMatch(src, /Browse the shelf|on the shelf|openPopular|openAccount|row\("Popular"|row\("Account"/, `${f}: an old page`);
    }
  });

  it("a portal to a thought that is not there says so plainly, in the words the person reads", () => {
    const w = read("src/ui/wave2-cards.ts");
    assert.match(w, /\? "Not here"/);
    assert.match(w, /"Not made yet · step through to make it"/);
    assert.doesNotMatch(w, /"not shared"|made when you step through/);
  });

  it("the shared view's missing line and Tink go to the Collective", () => {
    const v = read("src/ui/view.ts");
    assert.match(v, /h\("a", \{ href: "\/", target: "_top", text: "Go to the Collective" \}\)/);
    assert.match(v, /class: "tink-btn brand-link", href: "\/", target: "_top", "aria-label": "The Collective"/);
  });

  it("people read thought, not Field, in the engine's answers", () => {
    for (const f of ["src/engine/runtime.ts", "src/engine/published.ts", "src/engine/runner-gate.ts"]) {
      const said = [...read(f).matchAll(/(?:throw new Error|message:|reason:)\s*\(?\s*[`"]([^`"]*)[`"]/g)].map((m) => m[1]);
      for (const s of said) assert.doesNotMatch(s!, /\bField\b/, `${f}: "${s}"`);
    }
  });
});
