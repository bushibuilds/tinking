// A browser test without a browser is skipped, and says so where nobody can miss it: a block on stderr at load,
// naming the file and the variable to set. TINKING_REQUIRE_BROWSER=1 makes it a failure instead.
import * as fs from "node:fs";

export function needBrowser(found: string | undefined, file: string): string | undefined {
  if (found) return found;
  const name = file.replace(/^.*[\\/]/, "");
  const line = `BROWSER TESTS SKIPPED in ${name}: no Chromium-family browser found. Set TINKING_TEST_BROWSER to run them.`;
  fs.writeSync(2, `\n${"!".repeat(line.length)}\n${line}\n${"!".repeat(line.length)}\n\n`);
  if (process.env.TINKING_REQUIRE_BROWSER) process.exitCode = 1;
  return undefined;
}
