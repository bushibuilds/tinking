// The version the program says is the version its package carries.
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { VERSION } from "../src/constants.js";
import { USER_AGENT } from "../src/engine/media.js";

const repoRoot = path.resolve(import.meta.dirname, "../..");

test("version: constants.ts, package.json and package-lock.json say the same", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
  const lock = JSON.parse(fs.readFileSync(path.join(repoRoot, "package-lock.json"), "utf8"));
  assert.equal(VERSION, pkg.version);
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[""].version, pkg.version);
});

test("version: the README names no version but the package's", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
  const readme = fs.readFileSync(path.join(repoRoot, "README.md"), "utf8");
  // Every a.b.c in it that is not an address (127.0.0.1) or the Node it needs (20.0.0).
  const named = [...readme.matchAll(/(?:^|[^\d.])(\d+\.\d+\.\d+)(?![\d.])/g)].map((m) => m[1]).filter((v) => v !== "20.0.0");
  for (const v of named) assert.equal(v, pkg.version, `the README says ${v}`);
  assert.doesNotMatch(readme, /badge\/version-/, "a version badge goes stale");
});

test("version: the User-Agent sent to websites carries the package's version", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
  assert.equal(USER_AGENT, `Tinking/${pkg.version} (+https://github.com/bushibuilds/tinking)`);
  const media = fs.readFileSync(path.join(repoRoot, "src/engine/media.ts"), "utf8");
  assert.doesNotMatch(media, /Tinking\/\d/, "no version written by hand in media.ts");
});
