// THIRD-PARTY-NOTICES.md: every package from node_modules that a build bundles into what this repository ships
// (bin/tinking.mjs, dist/canvas.html, dist/*.js, and the site's bundles), with its licence text and copyright line.
// The bundles keep no licence comments (legalComments "none": the page has no bytes to spare); this file carries them
// instead, and ships in the npm package beside them.
//
// What is bundled comes from esbuild's metafile of each build (its inputs under node_modules), never from a list
// written by hand. scripts/build.mjs writes the file from its own builds; scripts/build-site.mjs adds what its
// builds bundle that is not there yet. dist/test/bundled-packages.json keeps the list the last build found, for
// test/notices.test.ts.
import * as fs from "node:fs";
import * as path from "node:path";

const LIST_MARK = "<!-- bundled:";

/** The package folders (relative to root, "node_modules/a" or "node_modules/@s/b", nested ones too) a metafile's inputs come from. */
export function packagesOf(metafile) {
  const out = new Set();
  for (const input of Object.keys((metafile && metafile.inputs) || {})) {
    const p = input.replace(/\\/g, "/").replace(/^[^:]*:/, "");
    // From the first node_modules on (a linked node_modules makes the path start outside the repository).
    const first = p.indexOf("node_modules/"), last = p.lastIndexOf("node_modules/");
    if (first < 0) continue;
    const rest = p.slice(last + "node_modules/".length).split("/");
    const name = rest[0].startsWith("@") ? `${rest[0]}/${rest[1]}` : rest[0];
    out.add(`${p.slice(first, last)}node_modules/${name}`);
  }
  return out;
}

const LICENCE_FILES = /^(licen[cs]e|copying|notice)(\.(md|txt|markdown))?$/i;

/** One package: { dir, name, version, license, text, copyright }. text: its licence file(s), or "" when it has none. */
export function packageInfo(root, dir) {
  const abs = path.join(root, dir);
  const pkg = JSON.parse(fs.readFileSync(path.join(abs, "package.json"), "utf8"));
  const files = fs.readdirSync(abs).filter((f) => LICENCE_FILES.test(f)).sort();
  const text = files.map((f) => fs.readFileSync(path.join(abs, f), "utf8").trim()).join("\n\n");
  const license = typeof pkg.license === "string" ? pkg.license : pkg.license && pkg.license.type ? pkg.license.type : "";
  const copyright = (text.match(/^.*copyright\s*(\(c\)|©)?\s*\d{4}.*$/im) || text.match(/^\s*copyright\b.*$/im) || [""])[0].trim();
  return { dir, name: pkg.name, version: pkg.version, license, text, copyright };
}

/** The package folders the notices file lists now (its marker line), or an empty set. */
export function listedIn(file) {
  if (!fs.existsSync(file)) return new Set();
  const line = fs.readFileSync(file, "utf8").split("\n").find((l) => l.startsWith(LIST_MARK));
  return new Set(line ? JSON.parse(line.slice(LIST_MARK.length).replace(/-->\s*$/, "")) : []);
}

/**
 * Writes THIRD-PARTY-NOTICES.md for these package folders (with merge: and those it lists already, still present).
 * Returns the packages written.
 */
export function writeNotices(root, dirs, { merge = false } = {}) {
  const file = path.join(root, "THIRD-PARTY-NOTICES.md");
  const all = new Set(dirs);
  if (merge) for (const d of listedIn(file)) if (fs.existsSync(path.join(root, d, "package.json"))) all.add(d);
  const list = [...all].map((d) => packageInfo(root, d)).sort((a, b) => a.name.localeCompare(b.name) || a.dir.localeCompare(b.dir));
  const parts = [
    "# Third-party notices",
    "",
    "Tinking's own code is under the MIT licence in [LICENSE](LICENSE). The program (`bin/tinking.mjs`), the app page",
    "(`dist/canvas.html`) and its scripts (`dist/*.js`) also bundle the open-source packages below. Each is used under its",
    "own licence, whose text and copyright notice follow. This file is written by `npm run build` from what the build",
    "actually bundles.",
    "",
    `${LIST_MARK}${JSON.stringify(list.map((p) => p.dir))}-->`,
    "",
    ...list.map((p) => `- [${p.name} ${p.version}](#${anchor(p)}) (${p.license || "see its licence"})`),
    "",
  ];
  for (const p of list) {
    parts.push(`## ${p.name} ${p.version}`, "", `<a id="${anchor(p)}"></a>`, "", `Licence: ${p.license || "as below"}`, "");
    if (p.copyright) parts.push(`${p.copyright}`, "");
    parts.push(p.text ? fence(p.text) : `This package ships no licence file. Its package.json declares the licence "${p.license}".`, "");
  }
  fs.writeFileSync(file, `${parts.join("\n").trimEnd()}\n`);
  const keep = path.join(root, "dist/test");
  fs.mkdirSync(keep, { recursive: true });
  fs.writeFileSync(path.join(keep, "bundled-packages.json"), JSON.stringify(list.map(({ dir, name, version, license }) => ({ dir, name, version, license })), null, 2));
  return list;
}

const anchor = (p) => `${p.name}-${p.version}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const fence = (text) => {
  let f = "```";
  while (text.includes(f)) f += "`";
  return `${f}text\n${text}\n${f}`;
};
