// The developer docs (docs/*.md with front matter): checks them against the app and writes the
// model the website turns into tinking.app/docs/.
//
//   node scripts/docs.mjs check           every page, every example, every reference entry (exit 1 on a problem)
//   node scripts/docs.mjs show <page>     each ```field example of a page, run: every Tink's state and output
//   node scripts/docs.mjs build <dir>     writes <dir>/docs.json: the pages with their generated parts filled in
//
// A page is a Markdown file in docs/ that starts with front matter: title, summary (one sentence), order,
// section (Start, Primitives, Kinds or Reference), and optionally face (the example whose picture is the
// page's preview; else its first named one), also (words a search finds the page by) and aliases (old=new heading ids, so an old link still lands). A Primitives or Kinds page has one skeleton: its name, its
// sentence, a live example, then "## Rules", "## With" and (a primitive) "## Keys".
// Generated parts are written in a page as HTML comments, so the file still reads well on GitHub:
//   <!-- command: data -->   that command's entry, from src/engine/commands.ts
//   <!-- commands: a b c --> those commands as one table (word, other names, what it does, an example)
//   <!-- steps -->           the /compute steps, from src/engine/compute.ts
//   <!-- tool: field_read --> that MCP tool's entry, from the server's own tool list
//   <!-- mcp-instructions --> the MCP server's instructions, as an agent receives them
//   <!-- cli: publish -->    that CLI command's usage lines, from `tinking --help`
//   <!-- cli-help -->        the whole of `tinking --help`
// A ```field block is a live example (src/docs/field-block.ts); ```field <name> gives it an address of
// its own (/docs/<page>/<name>/); ```field <name> error marks one whose point is an error on a Tink.
// Pictures in examples are the docs' own, in docs/art/, written as https://tinking.app/docs/art/<file>. A ```mcp block is a list of MCP tool calls, one a line
// (`field_read {"field":"main"}`), run against a fresh Field; the build adds each real reply.
import * as esbuild from "esbuild";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, "..");
const docsDir = path.join(root, "docs");
const [mode = "check", arg] = process.argv.slice(2);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tinking-docs-"));
process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true }));

// ---------------------------------------------------------------- bundles
const hostSwap = {
  name: "host-browser",
  setup(b) {
    const hostJs = path.join(root, "src/engine/host.js");
    b.onResolve({ filter: /[\\/]host\.js$/ }, (a) =>
      path.resolve(a.resolveDir, a.path) === hostJs ? { path: path.join(root, "src/engine/host-browser.ts") } : undefined);
  },
};
async function bundle(entry, out, { browserHost, platform = "node", site = browserHost }) {
  await esbuild.build({
    entryPoints: [path.join(root, entry)], bundle: true, format: "esm", platform, target: ["node20"],
    outfile: path.join(tmp, out), logLevel: "error", plugins: browserHost ? [hostSwap] : [],
    // The examples run as the site's engine does; the MCP server and CLI as the app's (bin/), which is
    // built with __SITE__ false, so the replies shown are the ones an agent gets.
    define: { __SITE__: site ? "true" : "false", __CLOUD__: "false", __SITE_ABOUT__: '"/"' },
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  });
  return import(pathToFileURL(path.join(tmp, out)).href);
}
const ex = await bundle("src/docs/examples-entry.ts", "examples.mjs", { browserHost: true });

// ---------------------------------------------------------------- pages
export function readPages() {
  const pages = [];
  for (const f of fs.readdirSync(docsDir).filter((n) => n.endsWith(".md")).sort()) {
    const raw = fs.readFileSync(path.join(docsDir, f), "utf8");
    const fm = /^---\n([\s\S]*?)\n---\n/.exec(raw);
    if (!fm) continue; // not a docs page (the design notes in docs/ have no front matter)
    const meta = {};
    for (const line of fm[1].split("\n")) {
      const m = /^([a-z]+):\s*(.*)$/.exec(line);
      if (m) meta[m[1]] = m[2].trim();
    }
    const slug = f === "README.md" ? "" : f.replace(/\.md$/, "");
    pages.push({
      file: `docs/${f}`, slug, title: meta.title, summary: meta.summary, order: Number(meta.order), section: meta.section ?? "",
      face: meta.face ?? "",
      also: (meta.also ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean),
      aliases: Object.fromEntries((meta.aliases ?? "").split(",").map((x) => x.trim().split("=")).filter((x) => x.length === 2 && x[0] && x[1])),
      body: raw.slice(fm[0].length),
    });
  }
  return pages.sort((a, b) => a.order - b.order);
}

/** The fenced blocks of a page, with their line numbers (fences inside fences are not read). */
function fences(body) {
  const out = [];
  const lines = body.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const m = /^(`{3,})([a-z-]*)(?:[ \t]+(.*))?$/.exec(lines[i]);
    if (!m) continue;
    const close = new RegExp(`^${m[1]}\\s*$`);
    let j = i + 1;
    while (j < lines.length && !close.test(lines[j])) j++;
    out.push({ lang: m[2], info: (m[3] ?? "").trim(), text: lines.slice(i + 1, j).join("\n"), line: i + 1, end: j + 1 });
    i = j;
  }
  return out;
}

// ---------------------------------------------------------------- examples
/** A ```field fence's words: its name (its address) and whether its point is an error. */
export function exampleInfo(info, n) {
  const words = info.split(/\s+/).filter(Boolean);
  const error = words.includes("error");
  const name = words.find((w) => w !== "error");
  return { error, name: name ?? `example-${n}`, named: Boolean(name) };
}
const ART_DIR = path.join(docsDir, "art");
const ART_URL = /https:\/\/tinking\.app\/docs\/art\/([A-Za-z0-9._-]+)/g;
const store = new ex.FieldStore("/docs-check");
let exampleNo = 0;
async function runExample(text, page) {
  exampleNo++;
  const e = await ex.seedExample(store, text, `ex-${exampleNo}`);
  const snap = ex.snapshotOf(store, e.field);
  const inner = (await ex.seedInner(store, text, `ex-${exampleNo}`)).flatMap((id) => ex.problemsOf(ex.snapshotOf(store, id)).map((x) => `(inside) ${x}`));
  return { e, snap, problems: [...ex.problemsOf(snap), ...inner] };
}

function showCard(c, snap) {
  const p = snap.parsed[c.id];
  const trust = snap.cardTrust[c.id];
  const out = c.lastOutput === null || c.lastOutput === undefined ? "" : typeof c.lastOutput === "string" ? c.lastOutput : JSON.stringify(c.lastOutput);
  const meta = c.meta ?? {};
  return [
    `  ${c.id}  kind=${p?.kind} status=${c.status} trust=${trust}${c.lastError ? ` ERROR=${c.lastError}` : ""}`,
    out ? `    output: ${out.length > 400 ? out.slice(0, 400) + "…" : out}` : "",
    meta.notice ? `    notice: ${meta.notice}` : "",
    meta.diagnostics?.length ? `    diagnostics: ${meta.diagnostics.join("; ")}` : "",
    meta.unknownCommand ? `    unknown command: /${meta.unknownCommand.word}` : "",
  ].filter(Boolean).join("\n");
}

// ---------------------------------------------------------------- the checks
// Names that must never appear in the docs (kept encoded, so this file does not carry them either).
const BANNED = Buffer.from("a2lub3Bpb3xcYnBhdWxcYnxjcnlwdG9idXNoaQ==", "base64").toString().split("|").map((w) => new RegExp(w, "i"));
export const SECTIONS = ["Start", "Primitives", "Kinds", "Reference"];
// Keep guide and reference language concrete.
const VOICE = [
  [/\b(simply|just|powerful|seamless(ly)?|effortless(ly)?|easily|supercharge|unleash|game-?changer|magic(al)?|amazing|beautiful(ly)?|delightful)\b/gi, "a word the docs do not use"],
  [/\s[—–]\s|\s--\s/g, "a dash for drama: a full stop or a colon"],
  [/\b(perfect|great|ideal) for\b|\byou (could|might|can) use (it|this|them) (for|to)\b|\bwhether you're\b|\bfor the one who\b/gi, "telling the reader what it is for or who they are"],
];
async function check(pages, refs) {
  const problems = [];
  const where = (p, line) => `${p.file}${line ? `:${line}` : ""}`;
  const seen = { command: new Set(), tool: new Set(), cli: new Set() };
  let examples = 0;
  for (const p of pages) {
    if (!p.title || !p.summary || !Number.isFinite(p.order)) problems.push(`${p.file}: front matter needs title, summary and order`);
    if (!SECTIONS.includes(p.section)) problems.push(`${p.file}: section is one of ${SECTIONS.join(", ")}, not "${p.section}"`);
    const raw = fs.readFileSync(path.join(root, p.file), "utf8");
    for (const b of BANNED) if (b.test(raw)) problems.push(`${p.file}: a word that must not be in this repo (${b})`);
    const prose = p.body.replace(/^(`{3,})[\s\S]*?^\1\s*$/gm, "").replace(/`[^`\n]*`/g, "").replace(/<!--[\s\S]*?-->/g, "");
    for (const [re, why] of VOICE) for (const m of prose.matchAll(re)) problems.push(`${p.file}: "${m[0].trim()}" (${why})`);
    if (/!(\s|$)/.test(prose.replace(/!\[/g, ""))) problems.push(`${p.file}: an exclamation mark (the docs use none)`);
    if (p.section === "Primitives" && p.summary.length > 44) problems.push(`${p.file}: the summary is ${p.summary.length} characters; a primitive's fits the front page's list on a phone (44)`);
    if (p.summary.length > 160) problems.push(`${p.file}: the summary is ${p.summary.length} characters; one sentence, at most 160`);
    if (p.section === "Primitives" || p.section === "Kinds") {
      const heads = [...p.body.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim());
      const need = p.section === "Primitives" ? ["Rules", "With", "Keys"] : ["Rules", "With"];
      for (const h of need) if (!heads.includes(h)) problems.push(`${p.file}: the skeleton needs "## ${h}"`);
      const at = heads.filter((h) => need.includes(h));
      if (at.join() !== need.filter((h) => heads.includes(h)).join()) problems.push(`${p.file}: the skeleton's order is ${need.join(", ")}`);
      const first = fences(p.body).find((f) => f.lang === "field");
      const rules = p.body.search(/^## Rules$/m);
      if (!first || (rules >= 0 && p.body.split("\n").slice(0, first.line).join("\n").length > rules)) problems.push(`${p.file}: a live example comes before "## Rules"`);
    }
    const names = new Set();
    let n = 0;
    for (const f of fences(p.body)) {
      if (f.lang !== "field") continue;
      const info = exampleInfo(f.info, ++n);
      if (names.has(info.name)) problems.push(`${where(p, f.line)}: two examples are named ${info.name}`);
      if (info.named && !/^[a-z0-9][a-z0-9-]{1,40}$/.test(info.name)) problems.push(`${where(p, f.line)}: "${info.name}" is not a usable example name (lower-case letters, digits, dashes)`);
      names.add(info.name);
      for (const m of f.text.matchAll(ART_URL)) if (!fs.existsSync(path.join(ART_DIR, m[1]))) problems.push(`${where(p, f.line)}: docs/art/${m[1]} is missing`);
      for (const m of f.text.matchAll(/\bfile ([a-z0-9-]+\.[a-z]+)\b/g)) if (!fs.existsSync(path.join(ART_DIR, m[1]))) problems.push(`${where(p, f.line)}: docs/art/${m[1]} is missing`);
    }
    if (p.face && !names.has(p.face)) problems.push(`${p.file}: face names ${p.face}, which is not an example on the page`);
    for (const m of p.body.matchAll(/<!-- (command|tool|cli): ([^ ]+) -->/g)) seen[m[1]].add(m[2]);
    for (const m of p.body.matchAll(/<!-- commands: ([^>]+?) -->/g)) for (const w of m[1].split(/\s+/)) seen.command.add(w);
    for (const f of fences(p.body)) {
      if (f.lang !== "field") continue;
      examples++;
      try {
        const { problems: bad } = await runExample(f.text, p);
        const wantsError = exampleInfo(f.info, 0).error;
        if (bad.length && !wantsError) problems.push(`${where(p, f.line)}: the example has errors: ${bad.join(" | ")}`);
        if (!bad.length && wantsError) problems.push(`${where(p, f.line)}: marked "field error" but nothing in it is an error`);
      } catch (e) {
        problems.push(`${where(p, f.line)}: the example does not parse or run: ${e.message}`);
      }
    }
  }
  const readme = pages.find((p) => p.slug === "");
  const reference = pages.find((p) => p.slug === "reference");
  // The reference map is one thought (```field map) and, for GitHub and an AI, the same map as ```mermaid:
  // the same nodes with the same names, the same lines with the same words, the same pages.
  if (reference) {
    const map = fences(reference.body).find((f) => f.lang === "field" && exampleInfo(f.info, 0).name === "map");
    const mer = fences(reference.body).find((f) => f.lang === "mermaid");
    if (!map || !mer) problems.push("docs/reference.md: the map needs a ```field map block and the same map as a ```mermaid block");
    else {
      const b = ex.parseFieldBlock(map.text);
      const want = new Set([
        ...b.cards.map((c) => `node ${c.name} "${c.text.split("\n").find((x) => !/^https?:/.test(x)) ?? c.name}"`),
        ...b.wires.map((w) => `edge ${w.from} ${w.to} "${w.label}"`),
        ...b.cards.filter((c) => c.link).map((c) => `click ${c.name} https://tinking.app/docs/${c.link}/`),
        ...b.boxes.flatMap((x) => {
          const id = x.title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
          return [`box ${id} "${x.title}" ${x.members.join(",")}`, ...(x.link ? [`click ${id} https://tinking.app/docs/${x.link}/`] : [])];
        }),
      ]);
      const got = new Set();
      let sub = null;
      for (const l of mer.text.split("\n").map((x) => x.trim()).filter(Boolean)) {
        let m;
        if (/^flowchart\b/.test(l)) continue;
        if ((m = /^subgraph ([a-z0-9-]+)\["([^"]*)"\]$/.exec(l))) { sub = { id: m[1], title: m[2], members: [] }; continue; }
        if (sub && l === "end") { got.add(`box ${sub.id} "${sub.title}" ${sub.members.join(",")}`); sub = null; continue; }
        if (sub && /^[a-z0-9-]+$/.test(l)) { sub.members.push(l); continue; }
        if ((m = /^([a-z0-9-]+)\["([^"]*)"\]$/.exec(l))) got.add(`node ${m[1]} "${m[2]}"`);
        else if ((m = /^([a-z0-9-]+) -->\|([^|]*)\| ([a-z0-9-]+)$/.exec(l))) got.add(`edge ${m[1]} ${m[3]} "${m[2]}"`);
        else if ((m = /^click ([a-z0-9-]+) "([^"]+)"$/.exec(l))) got.add(`click ${m[1]} ${m[2]}`);
        else problems.push(`docs/reference.md: a mermaid line the check cannot read: ${l}`);
      }
      for (const x of want) if (!got.has(x)) problems.push(`docs/reference.md: the mermaid map lacks what the field map has: ${x}`);
      for (const x of got) if (!want.has(x)) problems.push(`docs/reference.md: the mermaid map has what the field map does not: ${x}`);
      for (const c of b.cards) if (c.link && !pages.some((p) => p.slug === c.link)) problems.push(`docs/reference.md: the map's ${c.name} links to ${c.link}, which is not a page`);
    }
  }
  for (const p of pages) {
    if (!p.slug) continue;
    const index = p.section === "Start" || p === reference ? readme : reference;
    if (index && !index.body.includes(`(${path.basename(p.file)})`)) problems.push(`${index.file}: missing link to ${p.file}`);
  }
  for (const c of ex.COMMANDS) {
    const word = c.name;
    if (!seen.command.has(word)) problems.push(`command ${word === "?" ? "?" : "/" + word} has no docs entry (<!-- command: ${word} -->)`);
  }
  for (const w of seen.command) if (!ex.COMMANDS.some((c) => c.name === w)) problems.push(`<!-- command: ${w} --> names no command`);
  for (const t of refs.tools) {
    if (!seen.tool.has(t.name)) problems.push(`MCP tool ${t.name} has no docs entry (<!-- tool: ${t.name} -->)`);
    if (!refs.called.has(t.name)) problems.push(`MCP tool ${t.name} has no example call in a \`\`\`mcp block`);
  }
  for (const n of seen.tool) if (!refs.tools.some((t) => t.name === n)) problems.push(`<!-- tool: ${n} --> names no tool an agent is given`);
  const cliPage = pages.find((p) => p.slug === "cli");
  const cli = cliSource();
  for (const c of cli.commands) if (!seen.cli.has(c)) problems.push(`CLI command ${c} has no docs entry (<!-- cli: ${c} -->)`);
  for (const f of cli.flags) if (!cliPage || !cliPage.body.includes(`--${f}`)) problems.push(`CLI flag --${f} is not in docs/cli.md`);
  for (const line of refs.help.split("\n")) {
    const m = /^  tinking (\S+)/.exec(line);
    if (m && !m[1].startsWith("[") && !cli.commands.includes(m[1])) problems.push(`tinking --help names ${m[1]}, which the CLI does not handle`);
  }
  const compute = pages.find((p) => p.slug === "compute");
  if (compute) {
    for (const s of ex.COMPUTE_STEPS) {
      const has = fences(compute.body).some((f) => f.lang === "field" && new RegExp(`(^|\\||\\/compute)\\s*${s}\\b`, "m").test(f.text.split("\n").filter((l) => /^\/compute|^[a-z]/.test(l)).join("\n")));
      if (!has) problems.push(`docs/compute.md: the step "${s}" has no live example`);
    }
  } else problems.push("docs/compute.md is missing");
  return { problems, examples, seen };
}


// ---------------------------------------------------------------- the references
const ref = await bundle("src/docs/reference-entry.ts", "reference.mjs", { browserHost: false });
const DATA_HOME = "~/.tinking";
async function mcpServer() {
  const dir = fs.mkdtempSync(path.join(tmp, "mcp-"));
  const s = await ref.connect(dir);
  const clean = (t) => t.split(dir).join(DATA_HOME).split(fs.realpathSync(dir)).join(DATA_HOME);
  return { ...s, dir, clean };
}

/** `tinking --help`, from the CLI's source (bundled here, so it is this checkout's and not a stale bin/). */
async function cliHelp() {
  const out = path.join(tmp, "cli.mjs");
  await esbuild.build({
    entryPoints: [path.join(root, "src/cli/index.ts")], bundle: true, format: "esm", platform: "node", target: ["node20"],
    outfile: out, logLevel: "error", define: { __SITE__: "false", __CLOUD__: "false", __SITE_ABOUT__: '"/"' },
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  });
  return execFileSync(process.execPath, [out, "--help"], { encoding: "utf8", env: { ...process.env, TINKING_HOME: path.join(tmp, "cli-home") } }).trimEnd();
}

/** The CLI's commands and flags, read from its source (the switch in main, and every flag it reads). */
function cliSource() {
  const src = fs.readFileSync(path.join(root, "src/cli/index.ts"), "utf8");
  const main = src.slice(src.indexOf("async function main"));
  const commands = [...main.matchAll(/^    case "([a-z-]+)":/gm)].map((m) => m[1]);
  const flags = new Set();
  for (const m of src.matchAll(/getStringFlag\(\s*(?:parsed\.)?flags,\s*([^)]*)\)/g)) for (const f of m[1].matchAll(/"([a-z_-]+)"/g)) flags.add(f[1]);
  for (const m of src.matchAll(/(?:parsed\.)?flags(?:\.([a-z]+)\b|\["([a-z-]+)"\])/g)) flags.add(m[1] ?? m[2]);
  for (const f of ["help", "version"]) flags.add(f);
  // data_dir, agent_name and run_card are the underscore spellings the CLI also takes.
  return { commands, flags: [...flags].filter((f) => !f.includes("_")).sort() };
}

const esc = (s) => String(s).replace(/\|/g, "\\|").replace(/\n/g, " ");
function schemaType(s) {
  if (!s || typeof s !== "object") return "any";
  if (s.enum) return s.enum.map((v) => JSON.stringify(v)).join(" or ");
  if (s.anyOf || s.oneOf) return (s.anyOf ?? s.oneOf).map(schemaType).join(" or ");
  if (s.type === "array") return `array of ${schemaType(s.items)}`;
  if (s.type === "object" && s.properties) return "object";
  return Array.isArray(s.type) ? s.type.join(" or ") : (s.type ?? "any");
}
function schemaRows(schema, prefix = "", depth = 0) {
  const rows = [];
  const req = new Set(schema?.required ?? []);
  for (const [k, v] of Object.entries(schema?.properties ?? {})) {
    const name = `${prefix}${k}`;
    const range = [v.minimum !== undefined ? `min ${v.minimum}` : "", v.maximum !== undefined ? `max ${v.maximum}` : "", v.maxLength !== undefined ? `up to ${v.maxLength} characters` : "", v.maxItems !== undefined ? `up to ${v.maxItems} items` : "", v.default !== undefined ? `default ${JSON.stringify(v.default)}` : ""].filter(Boolean).join(", ");
    rows.push(`| \`${name}\` | ${esc(schemaType(v))} | ${req.has(k) ? "yes" : "no"} | ${esc(v.description ?? "")}${range ? ` (${range})` : ""} |`);
    const inner = v.type === "array" ? v.items : v;
    if (depth < 2 && inner?.type === "object" && inner.properties) rows.push(...schemaRows(inner, `${name}${v.type === "array" ? "[]" : ""}.`, depth + 1));
  }
  return rows;
}
function toolEntry(t) {
  const rows = schemaRows(t.inputSchema);
  return [
    `**\`${t.name}\`**${t.title ? ` · ${t.title}` : ""}`,
    "",
    t.description.trim(),
    "",
    rows.length ? ["| Argument | Type | Required | What it is |", "| --- | --- | --- | --- |", ...rows].join("\n") : "It takes no arguments.",
  ].join("\n");
}
function commandEntry(c) {
  const word = c.name === "?" ? "?" : `/${c.name}`;
  const also = c.aliases.length ? ` (also ${c.aliases.map((a) => `\`/${a}\``).join(", ")})` : "";
  return [
    `- **You type** \`${word}\`${also} at the start of a Tink's first line.`,
    `- **It does** ${c.summary.replace(/\.?$/, ".")}`,
    `- **The editor says** ${c.hint}`,
    `- **For example** \`${c.example}\``,
    c.needsInput ? "- **Needs** something wired into it." : "",
  ].filter(Boolean).join("\n");
}

/** Replaces the generated-part markers and runs the ```mcp calls. Returns the page's full Markdown. */
async function expand(page, refs) {
  const lines = page.body.split("\n");
  const out = [];
  let mcp = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const many = /^<!-- commands: (.+?) -->$/.exec(l.trim());
    if (many) {
      // Several commands as one table: the word and its other names, what it does, and an example.
      out.push("| Command | Also | It does | For example |", "| --- | --- | --- | --- |");
      for (const w of many[1].split(/\s+/)) {
        const c = ex.COMMANDS.find((x) => x.name === w);
        out.push(c ? `| \`/${c.name}\` | ${c.aliases.map((a) => `\`/${a}\``).join(" ") || " "} | ${esc(c.summary.replace(/\.?$/, "."))} | \`${esc(c.example)}\` |` : `| (no command ${w}) | | | |`);
      }
      continue;
    }
    const m = /^<!-- (command|tool|cli): (\S+) -->$/.exec(l.trim()) ?? /^<!-- (steps|mcp-instructions|cli-help) -->$/.exec(l.trim());
    if (m) {
      const [, kind, name] = m;
      if (kind === "command") {
        const c = ex.COMMANDS.find((x) => x.name === name);
        out.push(c ? commandEntry(c) : `(no command ${name})`);
      } else if (kind === "steps") {
        out.push(`The steps, as the engine knows them: ${ex.COMPUTE_STEPS.map((s) => `\`${s}\``).join(", ")}.`);
      } else if (kind === "tool") {
        const t = refs.tools.find((x) => x.name === name);
        out.push(t ? toolEntry(t) : `(no tool ${name})`);
      } else if (kind === "mcp-instructions") {
        out.push("````markdown", refs.instructions.trimEnd(), "````");
      } else if (kind === "cli-help") {
        out.push("```text", refs.help, "```");
      } else if (kind === "cli") {
        const usage = refs.help.split("\n").filter((x) => new RegExp(`^  tinking \\[?${name}\\]?(\\s|$)`).test(x));
        const parts = usage.map((u) => { const [cmd, ...say] = u.trim().split(/\s{3,}/); return { cmd, say: say.join(" ") }; });
        out.push("```sh", ...parts.map((p) => p.cmd), "```");
        for (const p of parts) if (p.say) out.push("", `${p.say.replace(/\.?$/, ".")}`);
      }
      continue;
    }
    const f = /^(`{3,})mcp\s*$/.exec(l);
    if (f) {
      const close = new RegExp(`^${f[1]}\\s*$`);
      const calls = [];
      let j = i + 1;
      for (; j < lines.length && !close.test(lines[j]); j++) if (lines[j].trim()) calls.push(lines[j].trim());
      mcp ??= await mcpServer();
      for (const c of calls) {
        const cm = /^([a-z_]+)\s*(\{[\s\S]*\})?$/.exec(c);
        if (!cm) throw new Error(`${page.file}: not a call: ${c}`);
        if (/\/(sh|term)\b/.test(c)) throw new Error(`${page.file}: an example call must not hold a /sh Tink: ${c}`);
        const args = cm[2] ? JSON.parse(cm[2]) : {};
        const res = await mcp.call(cm[1], args);
        out.push("```mcp", `${cm[1]} ${JSON.stringify(args)}`, "```", "", "```reply" + (res.isError ? " error" : ""), mcp.clean(res.text).trimEnd(), "```", "");
        refs.called.add(cm[1]);
      }
      i = j;
      continue;
    }
    out.push(l);
  }
  if (mcp) await mcp.close();
  return out.join("\n");
}

// ---------------------------------------------------------------- the model for the website
async function buildModel(pages, refs) {
  const commit = (() => { try { return execFileSync("git", ["-C", root, "rev-parse", "HEAD"], { encoding: "utf8" }).trim(); } catch { return null; } })();
  return {
    version: ex.VERSION,
    commit,
    repo: "https://github.com/bushibuilds/tinking",
    pages: pages.map((p) => ({
      slug: p.slug, file: p.file, title: p.title, summary: p.summary, order: p.order, section: p.section, md: p.md,
      face: p.face, aliases: p.aliases, also: p.also,
      examples: fences(p.md).filter((f) => f.lang === "field").map((f, k) => {
        const block = ex.parseFieldBlock(f.text);
        const size = (narrow) => {
          const r = ex.blockToFieldFile(block, { title: p.title, widthOf: ex.drawnWidth, narrow });
          return { w: Math.round(r.width), h: Math.round(r.height) };
        };
        const kinds = block.cards.map((c) => ex.parseCard(c.text));
        const info = exampleInfo(f.info, k + 1);
        return {
          src: f.text, info: f.info, name: info.name, named: info.named, error: info.error, title: block.title ?? "", backdrop: block.backdrop ?? null,
          tinks: block.cards.length,
          file: ex.blockToFieldFile(block, { title: block.title ?? p.title, widthOf: ex.drawnWidth }).file,
          wide: size(false), narrow: size(true),
          computer: kinds.some((k) => ["agent", "chat", "shell"].includes(k.kind) || (k.kind === "data" && k.dataFile)),
        };
      }),
    })),
  };
}

// ---------------------------------------------------------------- run
const pages = readPages();
async function references() {
  const probe = await mcpServer();
  const refs = { tools: probe.tools, instructions: probe.clean(probe.instructions), help: await cliHelp(), called: new Set() };
  await probe.close();
  return refs;
}
if (mode === "show") {
  const p = pages.find((x) => x.slug === arg || x.file === arg || x.file === `docs/${arg}`);
  if (!p) { console.error(`No page ${arg}`); process.exit(1); }
  for (const f of fences(p.body).filter((f) => f.lang === "field")) {
    console.log(`\n${p.file}:${f.line} (field${f.info ? " " + f.info : ""})`);
    try {
      const { snap, problems } = await runExample(f.text, p);
      for (const c of snap.doc.cards) console.log(showCard(c, snap));
      for (const w of snap.doc.wires) console.log(`  wire ${w.fromId} -${w.kind}-> ${w.toId} trust=${snap.wireTrust?.[w.id] ?? "?"}`);
      if (problems.length) console.log(`  PROBLEMS: ${problems.join(" | ")}`);
    } catch (e) {
      console.log(`  DOES NOT RUN: ${e.message}`);
    }
  }
} else if (mode === "check" || mode === "build") {
  const refs = await references();
  for (const p of pages) {
    try {
      p.md = await expand(p, refs);
    } catch (e) {
      p.md = p.body;
      p.expandError = e.message;
    }
  }
  const { problems, examples } = await check(pages, refs);
  for (const p of pages) if (p.expandError) problems.push(`${p.file}: ${p.expandError}`);
  if (mode === "build") {
    // Written even when the check fails (a draft to look at); the exit status still says it failed.
    const outDir = path.resolve(arg ?? "docs-build");
    fs.mkdirSync(outDir, { recursive: true });
    const model = await buildModel(pages.filter((p) => !p.expandError), refs);
    fs.writeFileSync(path.join(outDir, "docs.json"), JSON.stringify(model, null, 1));
  }
  console.log(`${pages.length} pages, ${examples} live examples`);
  if (problems.length) {
    console.error(`\nThe docs have ${problems.length} problem${problems.length === 1 ? "" : "s"}:`);
    for (const x of problems) console.error("  - " + x);
    process.exit(1);
  }
  console.log("docs ok");
} else {
  console.error("Usage: node scripts/docs.mjs check | show <page> | build <dir>");
  process.exit(1);
}
