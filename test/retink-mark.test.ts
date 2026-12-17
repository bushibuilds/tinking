// The mark on a Tink that went somewhere ("Re-tinked into 2") or came from somewhere is read over any picture: it has
// the backing the profile's tile counts have (black at 88%, white words), in both themes.
import { it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";

it("the re-tink mark has a solid backing, whatever is under it", () => {
  const css = fs.readFileSync(path.join(import.meta.dirname, "../../src/ui/template.html"), "utf8");
  const rule = /\.fw-prov-chip\{([^}]*)\}/.exec(css)?.[1] ?? "";
  assert.match(rule, /background:rgba\(0,0,0,\.88\)/);
  assert.match(rule, /color:#fff\b/);
  assert.doesNotMatch(css, /\[data-theme="light"\][^{]*\.fw-prov-chip\{[^}]*background/, "no theme takes the backing away");
});
