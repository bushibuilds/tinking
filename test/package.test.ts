// What `npx -y https://tinking.app/tinking.tgz` installs (C3-1): the program is one self-contained bundle,
// so the published package declares nothing to fetch at install, and what builds it is pinned exactly.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";

const pkg = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../package.json"), "utf8")) as Record<string, Record<string, string> | undefined>;

describe("the published package", () => {
  it("declares no dependency to install, peer or optional either", () => {
    for (const k of ["dependencies", "peerDependencies", "optionalDependencies", "bundleDependencies", "bundledDependencies"]) {
      assert.equal(Object.keys(pkg[k] ?? {}).length, 0, `${k}: ${JSON.stringify(pkg[k])}`);
    }
  });
  it("pins what builds it to exact versions", () => {
    for (const [n, v] of Object.entries(pkg.devDependencies ?? {})) assert.match(v, /^\d+\.\d+\.\d+$/, `${n} ${v}`);
  });
});
