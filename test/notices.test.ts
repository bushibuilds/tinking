// Licence notices (MIT and the others ask for their notice in every copy): the shipped bundles keep no licence comments,
// so THIRD-PARTY-NOTICES.md must name every package the last build took from node_modules, with its licence text and
// copyright line, and ship in the npm package.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const notices = fs.readFileSync(path.join(root, "THIRD-PARTY-NOTICES.md"), "utf8");
const bundled = JSON.parse(fs.readFileSync(path.join(root, "dist/test/bundled-packages.json"), "utf8")) as { dir: string; name: string; version: string; license: string }[];

/** The part of the notices about one package: from its heading to the next. */
function entry(name: string, version: string): string | null {
  const head = `## ${name} ${version}\n`;
  const at = notices.indexOf(head);
  if (at < 0) return null;
  const next = notices.indexOf("\n## ", at + head.length);
  return notices.slice(at, next < 0 ? undefined : next);
}

describe("third-party notices", () => {
  it("the build found the packages the program and the page are known to bundle", () => {
    const names = new Set(bundled.map((p) => p.name));
    for (const n of ["@modelcontextprotocol/sdk", "@modelcontextprotocol/ext-apps", "zod"]) assert.ok(names.has(n), `${n} is bundled`);
  });
  it("every bundled package has an entry with its licence text and a copyright line", () => {
    for (const p of bundled) {
      const e = entry(p.name, p.version);
      assert.ok(e, `${p.name} ${p.version} has no entry in THIRD-PARTY-NOTICES.md: run npm run build and commit it`);
      assert.match(e, /\bcopyright\b/i, `${p.name}: a copyright line`);
      assert.match(e, /```text\n[\s\S]{200,}\n```/, `${p.name}: its licence text`);
      if (p.license === "MIT") assert.match(e, /Permission is hereby granted, free of charge/, `${p.name}: the MIT permission notice`);
    }
  });
  it("lists nothing the build did not find, and ships in the package", () => {
    const listed = [...notices.matchAll(/^## (.+) (\S+)$/gm)].map((m) => `${m[1]} ${m[2]}`);
    const found = new Set(bundled.map((p) => `${p.name} ${p.version}`));
    for (const l of listed) assert.ok(found.has(l), `${l} is listed but not bundled now`);
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as { files: string[] };
    assert.ok(pkg.files.includes("THIRD-PARTY-NOTICES.md"));
    assert.match(fs.readFileSync(path.join(root, "README.md"), "utf8"), /\(THIRD-PARTY-NOTICES\.md\)/);
  });
});
