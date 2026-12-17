import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { installHarness } from "../src/cli/install.js";

const opts = (cwd: string) => ({ cwd, dataDir: path.join(cwd, "data"), binPath: path.join(cwd, "tinking.mjs"), repoRoot: cwd });

for (const [target, rel] of [["claude-code", ".mcp.json"], ["cursor", ".cursor/mcp.json"]] as const) {
  test(`install ${target}: a file that is not valid JSON is left byte for byte, and named`, async () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "tinking-install-"));
    const file = path.join(cwd, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    for (const bad of ['{\n  // mine\n  "mcpServers": { "other": { "command": "x" } },\n}\n', "[1]", "null"]) {
      fs.writeFileSync(file, bad);
      await assert.rejects(installHarness(target, opts(cwd)), /is not valid JSON, so it was left as it is/);
      assert.equal(fs.readFileSync(file, "utf8"), bad);
    }
    fs.rmSync(cwd, { recursive: true });
  });

  test(`install ${target}: other servers stay, and an empty file is filled`, async () => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "tinking-install-"));
    const file = path.join(cwd, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{"keep":1,"mcpServers":{"other":{"command":"x"}}}');
    await installHarness(target, opts(cwd));
    const out = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.equal(out.keep, 1);
    assert.deepEqual(Object.keys(out.mcpServers), ["other", "tinking"]);
    fs.writeFileSync(file, "\n");
    await installHarness(target, opts(cwd));
    assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(file, "utf8")).mcpServers), ["tinking"]);
    fs.rmSync(cwd, { recursive: true });
  });
}
