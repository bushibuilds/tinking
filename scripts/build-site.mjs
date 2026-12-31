// Builds the browser-only app: <out>/index.html and <out>/sw.js. The canvas with the engine
// inside the page (Fields kept in the browser), no MCP App code.
// Fails if the page is over budget, imports anything from Node, or names a third-party
// origin. Writes through a temporary folder, so a failed build leaves <out> as it was.
//
//   node scripts/build-site.mjs [--out <dir>] [--install <file>] [--head <file>] [--about <url>]
//
//   --out <dir>          where the app goes (default site/public/app)
//   --install <file>     the install lines the Install dialog shows (default site/install.json)
//   --head <file>        extra lines for the page's <head> (icons, a manifest); when they link
//                        an icon, the template's inline icon is dropped. Default: none
//   --about <url>        where "About Tinking" in the Field menu goes (default /)
//
// Each flag can also come from the environment: SITE_OUT, SITE_INSTALL, SITE_HEAD,
// SITE_ABOUT. Relative paths are read from
// the current folder. The defaults are small neutral files in this repo (site/), so the
// build runs on its own.
//
// Also writes <out>/.build-stamp.json (keep it off any server: it is a dotfile): when it was
// built, the sha256 of each file, and the CSP hash of each inline <script>, for a host that
// sends a Content-Security-Policy naming exactly those scripts.
import * as esbuild from "esbuild";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { parseArgs } from "node:util";
import * as zlib from "node:zlib";
import { packagesOf, writeNotices } from "./notices.mjs";

const root = path.resolve(import.meta.dirname, "..");
// Raised from 150 KB on 2026-12-10 (the page was 186 KB after v0.8.2 to v0.8.5). Keep it a limit: trim before raising again.
// Raised from 200 KB to 204 KB the same day, for the shared view: reading a published Field, the walk and
// Make it yours add 5.6 KB, which put the page at 200.9 KB with the website's first-visit Field (gone since 0.32). Publishing
// itself was kept out of the page (dist/publish.js). Where to trim next: that first-visit Field carries about
// 40 KB of pictures; the harness catalog (10 KB before compression) cannot run in a browser.
// Raised from 204 on 2026-12-11 for the phone-touch work (0.9.0).
// Raised from 207 KB to 210 KB on 2026-12-12, when the phone-touch work and a Field that lives in the cloud
// (live-engine.ts, the change deltas, the page's guards for another person's change) met in one page.
// Raised from 210 on 2026-12-12 for release 0.10.0 (the live Field code); a trimming pass is owed.
// Raised from 212 KB to 225 KB on 2026-12-12 for the phone's dock (phone-dock.ts: the dock that follows the
// selection, the row and the wire handle on a Tink, the kinds above the keyboard, the long press).
const BUDGET_BROTLI = 225 * 1024;

const { values: flags } = parseArgs({
  options: {
    out: { type: "string" },
    install: { type: "string" },
    head: { type: "string" },
    about: { type: "string" },
  },
  strict: true,
});
const env = process.env;
const fromCwd = (p) => path.resolve(process.cwd(), p);
const outDir = flags.out ? fromCwd(flags.out) : env.SITE_OUT ? fromCwd(env.SITE_OUT) : path.join(root, "site/public/app");
const installFile = flags.install ? fromCwd(flags.install) : env.SITE_INSTALL ? fromCwd(env.SITE_INSTALL) : path.join(root, "site/install.json");
const headFile = flags.head ? fromCwd(flags.head) : env.SITE_HEAD ? fromCwd(env.SITE_HEAD) : null;
for (const [what, f] of [["--install", installFile], ["--head", headFile]]) {
  if (f && !fs.existsSync(f)) {
    console.error(`build-site: ${what} file not found: ${f}`);
    process.exit(1);
  }
}
if (!installFile.endsWith(".json")) {
  console.error(`build-site: --install must be a .json file: ${installFile}`);
  process.exit(1);
}
const about = flags.about ?? env.SITE_ABOUT ?? "/";
if (!/^(?:\/|https?:\/\/)[^\s"'<>\\]*$/.test(about)) {
  console.error(`build-site: --about takes a path on this site or a web address, got: ${about}`);
  process.exit(1);
}
const show = (f) => path.relative(process.cwd(), f) || ".";

const swap = {
  name: "site-swaps",
  setup(build) {
    const hostJs = path.join(root, "src/engine/host.js");
    // The engine's host: files in memory and IndexedDB instead of Node.
    build.onResolve({ filter: /[\\/]host\.js$/ }, (a) =>
      path.resolve(a.resolveDir, a.path) === hostJs ? { path: path.join(root, "src/engine/host-browser.ts") } : undefined);
    // No MCP host around this page: the MCP App SDK (and zod) stay out.
    build.onResolve({ filter: /^@modelcontextprotocol\/ext-apps$/ }, () => ({ path: path.join(root, "src/ui/mcp-app-none.ts") }));
    // The install lines: the file given to this build.
    const given = { [path.join(root, "site/install.json")]: installFile };
    build.onResolve({ filter: /\.json$/ }, (a) => {
      const to = given[path.resolve(a.resolveDir, a.path)];
      return to ? { path: to } : undefined;
    });
    // Keep rare.ts out of index.html on the site too (/app/rare.js, lazy-loaded via loadRare()).
    build.onResolve({ filter: /[\\/]rare\.js$/ }, (a) =>
      a.importer.endsWith(`${path.sep}app.ts`) ? { path: "rare", namespace: "rare-stub" } : undefined);
    build.onLoad({ filter: /.*/, namespace: "rare-stub" }, () => ({
      contents: "export const openKeys = undefined, backdropRow = undefined;",
      loader: "js",
    }));
    // Keep glb-viewer.ts out of index.html on the site too (/app/glb.js, lazy-loaded via loadGlbViewer()).
    build.onResolve({ filter: /[\\/]glb-viewer\.js$/ }, (a) =>
      a.importer.endsWith(`${path.sep}glb-load.ts`) ? { path: "glb-viewer", namespace: "glb-stub" } : undefined);
    build.onLoad({ filter: /.*/, namespace: "glb-stub" }, () => ({
      contents: "export const renderGlbModelSegment = undefined, buildTinkMascotGlb = undefined;",
      loader: "js",
    }));
  },
};

const bundle = await esbuild.build({
  entryPoints: [path.join(root, "src/ui/site.ts")],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: ["es2022"],
  minify: true,
  write: false,
  metafile: true,
  legalComments: "none",
  // Letters such as "…" and "·" as themselves, not as \u2026: the page is UTF-8.
  charset: "utf8",
  define: { __SITE__: "true", __CLOUD__: "false", __SITE_ABOUT__: JSON.stringify(about) },
  plugins: [swap],
});
// Once more over the result: the bundler drops the code after an `if (__SITE__) return`, but only
// after deciding what is used, so what that code alone used (Apple Notes scripts, MCP host
// helpers) is still in. A second pass sees it is used by nothing and leaves it out.
const js = (await esbuild.transform(bundle.outputFiles[0].text, {
  format: "esm",
  target: ["es2022"],
  minify: true,
  treeShaking: true,
  legalComments: "none",
  charset: "utf8",
})).code;

// The page: the canvas template, its one <style> minified, the head made for the site.
const template = fs.readFileSync(path.join(root, "src/ui/template.html"), "utf8");
const styleMatch = template.match(/<style>([\s\S]*?)<\/style>/);
// Without the rules for what only the local app draws (marked in the template).
const siteCss = styleMatch ? styleMatch[1].replace(/\/\* local app only \*\/[\s\S]*?\/\* end local app only \*\//g, "") : "";
const css = styleMatch
  ? (await esbuild.transform(siteCss, { loader: "css", minify: true, target: ["chrome110", "safari16", "firefox110"] })).code.trim()
  : "";
const head = [
  "<title>Tinking</title>",
  '<meta name="description" content="A Field of plain-text cards: notes, tables, sums and conditions that run as you type. Saved in this browser." />',
  '<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)" />',
  '<meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)" />',
];
// A Field that lives in the cloud is opened at /@handle/field (the owner's own page). The socket to it
// is opened, and the Field asked for, here in the head, while the rest of the page is still coming;
// src/ui/live-engine.ts takes it over. Anywhere else this does nothing.
const LIVE_EARLY =
  '(function(){var m=/^\\/@([a-z0-9][a-z0-9-]{1,30})\\/([a-z0-9][a-z0-9-]{0,79})\\/?$/.exec(location.pathname);if(!m||!window.WebSocket)return;' +
  'var u=new URL("/api/live/"+m[1]+"/"+m[2]+"/socket",location.href);u.protocol=u.protocol==="https:"?"wss:":"ws:";' +
  'var w=new WebSocket(u.toString()),q=[];w.onmessage=function(e){q.push(e.data)};' +
  'w.onopen=function(){w.send(\'{"t":"hi","rev":null}\');w.send(\'{"t":"req","id":"first-get","tool":"app_sync","body":{"action":"get"}}\')};' +
  'window.__live={ws:w,q:q}})();';
head.push(`<script>${LIVE_EARLY}</script>`);
const extraHead = headFile ? fs.readFileSync(headFile, "utf8").split("\n").map((l) => l.trim()).filter(Boolean) : [];
head.push(...extraHead);
let html = template.replace(/<title>[\s\S]*?<\/title>/, () => head.join("\n"));
// The local app's inline icon, unless the given head links its own icon files.
if (extraHead.some((l) => /<link\b[^>]*\brel="icon"/.test(l))) html = html.replace(/<link rel="icon" type="image\/svg\+xml"[^>]*>\n?/, "");
html = html
  // Links stay text in the page (nothing is fetched), so no sample site in the placeholder.
  .replace('placeholder="https://example.com/article or .png / .mp4"', 'placeholder="Paste a link"')
  .replace(styleMatch ? styleMatch[0] : "", () => `<style>${css}</style>`);
if (!html.includes('name="viewport"')) throw new Error("template lost its viewport meta");
const marker = "/*__TINKING_BUNDLE__*/";
if (!html.includes(marker)) throw new Error("template has no bundle marker");
html = html.replace(marker, () => js);

// ---- Guards ----
const problems = [];
const nodeInputs = Object.keys(bundle.metafile.inputs).filter((p) => p.startsWith("node:") || /(^|[\\/])node_modules[\\/]@types[\\/]node/.test(p));
const nodeRefs = js.match(/(?:from\s*|import\s*\(\s*|require\s*\(\s*)["']node:[a-z_/]+["']/g) ?? [];
if (nodeInputs.length || nodeRefs.length) problems.push(`Node imports in the page: ${[...nodeInputs, ...nodeRefs].join(", ")}`);

// Origins: none the page could load. Allowed as plain text only: XML namespaces, the local
// app's address in the install lines, and the User-Agent of the Node-only link unfurler
// (media.ts), which this page never calls.
const allowed = new Set(["http://www.w3.org", "http://127.0.0.1:7420", "https://github.com"]);
// A package may be served from a web address, and an install line then names it: as text only
// (the check below still refuses anything the page would load).
try {
  const lines = JSON.parse(fs.readFileSync(installFile, "utf8"));
  for (const c of [...(lines.harnesses ?? []), lines.local ?? {}].map((x) => String(x.command ?? ""))) {
    for (const o of c.match(/\bhttps?:\/\/[a-z0-9.-]+(?::\d+)?/gi) ?? []) allowed.add(o.toLowerCase());
  }
} catch { /* an install file that cannot be read is reported where it is used */ }
const loadable = html.match(/(?:src|href|action)\s*=\s*["']?https?:|url\(\s*["']?https?:|(?:fetch|import|EventSource|WebSocket)\s*\(\s*["'`]https?:/gi) ?? [];
if (loadable.length) problems.push(`The page would load from another origin: ${loadable.join(", ")}`);
const scanned = html;
const origins = new Set((scanned.match(/\bhttps?:\/\/[a-z0-9.-]+(?::\d+)?/gi) ?? []).map((o) => o.toLowerCase()));
const foreign = [...origins].filter((o) => !allowed.has(o));
// The version in it is read from constants.ts, so the page has it as `Tinking/${name} (+https://...`.
if ((html.match(/https:\/\/github\.com/g)?.length ?? 0) !== (html.match(/Tinking\/(?:[\d.]+|\$\{[\w$]+\}) \(\+https:\/\/github\.com\//g)?.length ?? 0)) {
  problems.push("github.com appears outside the unfurler's User-Agent");
}
if (foreign.length) problems.push(`Third-party origins in the page: ${foreign.join(", ")}`);

const brotli = zlib.brotliCompressSync(Buffer.from(html), { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }).length;
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
const out = Object.values(bundle.metafile.outputs)[0];
const biggest = Object.entries(out.inputs)
  .map(([p, v]) => [p.replace(/^.*node_modules[\\/]/, "node_modules/"), v.bytesInOutput])
  .sort((a, b) => b[1] - a[1])
  .slice(0, 8);
console.log(`${show(path.join(outDir, "index.html"))}: ${kb(Buffer.byteLength(html))} raw, ${kb(brotli)} brotli (budget ${kb(BUDGET_BROTLI)})`);
console.log(`  CSS ${kb(css.length)}, JS ${kb(js.length)}; biggest JS inputs:`);
for (const [p, b] of biggest) console.log(`    ${kb(b).padStart(9)}  ${path.relative(root, path.resolve(root, p))}`);
if (brotli > BUDGET_BROTLI) problems.push(`Page is ${kb(brotli)} brotli, over the ${kb(BUDGET_BROTLI)} budget`);

if (problems.length) {
  for (const p of problems) console.error(`build-site: ${p}`);
  process.exit(1);
}

// ---- Inline scripts: the CSP allows exactly these, by hash ----
// Every <script> without src in the page, hashed over its exact text (what the browser hashes).
const scriptHashes = [];
for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
  if (/\bsrc\s*=/i.test(m[1])) continue;
  scriptHashes.push(`'sha256-${createHash("sha256").update(m[2], "utf8").digest("base64")}'`);
}
if (!scriptHashes.length) {
  console.error("build-site: no inline script found; the CSP hash step expects at least one");
  process.exit(1);
}
if (/\son[a-z]+\s*=\s*["']/i.test(html.replace(/<script\b[\s\S]*?<\/script>/gi, ""))) {
  console.error("build-site: the page markup has an inline event handler (on...=); the CSP blocks those");
  process.exit(1);
}

// ---- Write: the page, and a service worker that keeps only this page for offline use ----
const version = createHash("sha256").update(html).digest("hex").slice(0, 12);
const sw = `// Tinking app shell. The page is fetched network-first (3 s timeout), so a deploy reaches
// visitors on their next load; the cached copy answers when the network is slow or gone, so
// the app opens offline after the first visit. It keeps one thing: this page.
// Kill switch: serve, at this same address, a worker that deletes the tinking-app-* caches and unregisters itself.
const CACHE = "tinking-app-${version}";
const SHELL = new URL("./", self.location).href;
const WAIT_MS = 3000;
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.add(new Request(SHELL, { cache: "reload" }))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("tinking-app-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET") return;
  const u = new URL(r.url);
  if (u.origin !== self.location.origin) return;
  if (u.pathname !== new URL(SHELL).pathname && u.pathname !== new URL("index.html", SHELL).pathname) return;
  const net = fetch(r).then(async (res) => {
    if (res.ok && res.type === "basic") await (await caches.open(CACHE)).put(SHELL, res.clone());
    return res;
  });
  e.waitUntil(net.catch(() => {}));
  e.respondWith((async () => {
    const quick = await Promise.race([
      net.then((res) => (res.ok ? res : null), () => null),
      new Promise((done) => setTimeout(done, WAIT_MS, null)),
    ]);
    if (quick) return quick;
    const hit = await caches.match(SHELL, { cacheName: CACHE });
    return hit || net;
  })());
});
`;

// Sharing, the account, Your Fields and Popular: their own file, loaded only by the page of a Field that
// lives in the cloud (live.ts loadChrome), so this page carries none of it.
const chromeBuild = await esbuild.build({
  stdin: { contents: 'import { registerChrome } from "./chrome.ts"; registerChrome();', resolveDir: path.join(root, "src/ui"), loader: "ts" },
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["es2022"],
  minify: true,
  write: false,
  metafile: true,
  legalComments: "none",
  charset: "utf8",
  define: { __SITE__: "true", __CLOUD__: "false", __SITE_ABOUT__: JSON.stringify(about) },
});
const chromeJs = chromeBuild.outputFiles[0].text;

// Lazy-loaded UI sheets, pickers, voice/office helpers, presentation & blueprint panels (/app/rare.js).
const siteRareBuild = await esbuild.build({
  entryPoints: [path.join(root, "src/ui/rare.ts")],
  bundle: true,
  format: "iife",
  globalName: "__tinkRare",
  platform: "browser",
  target: ["es2022"],
  minify: true,
  write: false,
  metafile: true,
  legalComments: "none",
  charset: "utf8",
  define: { __SITE__: "true", __CLOUD__: "false", __SITE_ABOUT__: JSON.stringify(about) },
  plugins: [swap],
});
const siteRareJs = siteRareBuild.outputFiles[0].text;

// Lazy-loaded WebGL2 3D viewer (.glb / .gltf / .stl) (/app/glb.js).
const siteGlbBuild = await esbuild.build({
  entryPoints: [path.join(root, "src/ui/glb-viewer.ts")],
  bundle: true,
  format: "iife",
  globalName: "__tinkGlb",
  platform: "browser",
  target: ["es2022"],
  minify: true,
  write: false,
  metafile: true,
  legalComments: "none",
  charset: "utf8",
});
const siteGlbJs = siteGlbBuild.outputFiles[0].text;

// Client-side PDF.js rasterizer: lazy-loaded only when a Field contains a PDF card.
const pdfBuild = await esbuild.build({
  entryPoints: [path.join(root, "src/ui/pdf-client.ts")],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["es2022"],
  minify: true,
  write: false,
  metafile: true,
  legalComments: "none",
  charset: "utf8",
});
const pdfJs = pdfBuild.outputFiles[0].text;
const pdfWorkerBuild = await esbuild.build({
  entryPoints: [path.join(root, "node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs")],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["es2022"],
  minify: true,
  write: false,
  legalComments: "none",
  charset: "utf8",
});
const pdfWorkerJs = pdfWorkerBuild.outputFiles[0].text;

// The site's bundles keep no licence comments either: what they take from node_modules joins THIRD-PARTY-NOTICES.md.
writeNotices(root, new Set([...packagesOf(bundle.metafile), ...packagesOf(chromeBuild.metafile), ...packagesOf(siteRareBuild.metafile), ...packagesOf(siteGlbBuild.metafile), ...packagesOf(pdfBuild.metafile)]), { merge: true });
{
  const o = (chromeJs.match(/\bhttps?:\/\/[a-z0-9.-]+(?::\d+)?/gi) ?? []).filter((x) => !allowed.has(x.toLowerCase()));
  if (o.length) {
    console.error(`build-site: chrome.js names another origin: ${o.join(", ")}`);
    process.exit(1);
  }
  const b = zlib.brotliCompressSync(Buffer.from(chromeJs), { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }).length;
  console.log(`  chrome.js: ${kb(Buffer.byteLength(chromeJs))} raw, ${kb(b)} brotli (loaded only on a cloud Field's page)`);
  const rb = zlib.brotliCompressSync(Buffer.from(siteRareJs), { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }).length;
  console.log(`  rare.js: ${kb(Buffer.byteLength(siteRareJs))} raw, ${kb(rb)} brotli (lazy-loaded UI sheets)`);
  const gb = zlib.brotliCompressSync(Buffer.from(siteGlbJs), { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }).length;
  console.log(`  glb.js: ${kb(Buffer.byteLength(siteGlbJs))} raw, ${kb(gb)} brotli (lazy-loaded 3D .glb/.stl viewer)`);
  console.log(`  pdf.js: ${kb(Buffer.byteLength(pdfJs))} raw, pdf.worker.js: ${kb(Buffer.byteLength(pdfWorkerJs))} raw (lazy-loaded only on PDF cards)`);
}

const files = { "index.html": html, "sw.js": sw, "chrome.js": chromeJs, "rare.js": siteRareJs, "glb.js": siteGlbJs, "pdf.js": pdfJs, "pdf.worker.js": pdfWorkerJs };
const stamp = {
  build: "site",
  time: Date.now(),
  version,
  scriptHashes,
  files: Object.fromEntries(Object.entries(files).map(([n, t]) => [n, createHash("sha256").update(t).digest("hex")])),
};

// Write the whole folder beside the output folder, then swap it in.
const publicDir = path.dirname(outDir);
fs.mkdirSync(publicDir, { recursive: true });
const tmpDir = fs.mkdtempSync(path.join(publicDir, `.${path.basename(outDir)}-build-`));
try {
  fs.chmodSync(tmpDir, 0o755); // mkdtemp makes it 0700; rsync -p would carry that to the server
  for (const [n, t] of Object.entries(files)) fs.writeFileSync(path.join(tmpDir, n), t, "utf8");
  fs.writeFileSync(path.join(tmpDir, ".build-stamp.json"), JSON.stringify(stamp, null, 2) + "\n");
  const old = fs.existsSync(outDir) ? `${outDir}.old-${process.pid}` : null;
  if (old) fs.renameSync(outDir, old);
  fs.renameSync(tmpDir, outDir);
  if (old) fs.rmSync(old, { recursive: true, force: true });
} catch (err) {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  throw err;
}
console.log(`Wrote ${show(outDir)}/index.html, sw.js and chrome.js (cache tinking-app-${version}); inline script hashes: ${scriptHashes.length}`);
