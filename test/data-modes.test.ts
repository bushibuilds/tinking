// The local data folder holds a person's thoughts, files and undo: no one else on the computer may read it (C-O3).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FieldStore } from "../src/engine/index.js";
import { storeAssetBuffer } from "../src/engine/media.js";

const mode = (p: string) => (fs.statSync(p).mode & 0o777).toString(8);

describe("the data folder is the person's alone", { skip: process.platform === "win32" ? "no POSIX modes" : false }, () => {
  it("is made 0700 with its fields, files and undo, under the usual umask", () => {
    const old = process.umask(0o022);
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-modes-"));
    try {
      const dir = path.join(tmp, "data");
      const store = new FieldStore(dir);
      store.putCard("t", { id: "a", text: "private words", author: "user" });
      storeAssetBuffer(dir, "a.txt", "text/plain", Buffer.from("secret") as never);
      for (const d of [dir, path.join(dir, "fields"), path.join(dir, "undo"), path.join(dir, "assets")]) assert.equal(mode(d), "700", d);
    } finally {
      process.umask(old);
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("narrows an older open ~/.tinking once, and leaves a folder the person chose open as it is", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tk-modes-"));
    try {
      const home = path.join(tmp, ".tinking"), chosen = path.join(tmp, "project");
      for (const d of [home, path.join(home, "fields"), chosen, path.join(chosen, "fields")]) fs.mkdirSync(d, { recursive: true, mode: 0o755 }), fs.chmodSync(d, 0o755);
      new FieldStore(home);
      new FieldStore(chosen);
      assert.deepEqual([mode(home), mode(path.join(home, "fields"))], ["700", "700"]);
      assert.deepEqual([mode(chosen), mode(path.join(chosen, "fields"))], ["755", "700"]);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
