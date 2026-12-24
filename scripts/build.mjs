import * as esbuild from "esbuild";
import * as fs from "node:fs";
import * as path from "node:path";
import { packagesOf, writeNotices } from "./notices.mjs";

const root = path.resolve(import.meta.dirname, "..");
const distDir = path.join(root, "dist");
const binDir = path.join(root, "bin");
fs.mkdirSync(distDir, { recursive: true });
fs.mkdirSync(binDir, { recursive: true });

// What each shipped bundle takes from node_modules (its metafile): THIRD-PARTY-NOTICES.md is written from it below.
const bundled = new Set();
const shipped = (result) => { for (const d of packagesOf(result.metafile)) bundled.add(d); return result; };

const PRIMARY_BUNDLE_MARKER = "/*__TINKING_BUNDLE__*/";
const LEGACY_BUNDLE_MARKER = ["/*__FIELD", "WORK_BUNDLE__*/"].join("");

// zod (pulled in by the MCP App SDK) re-exports every locale as a namespace, which the
// bundler cannot drop: about 150 KB of messages the canvas never shows. zod itself only
// uses English (classic/external.js imports en.js directly), so the namespace keeps `en`.
const zodEnglishOnly = {
  name: "zod-english-only",
  setup(build) {
    // The canvas gets scripts/zod-lite.mjs for every zod import: the few schema meanings the MCP SDK and
    // the MCP Apps client rely on (telling JSON-RPC messages apart, checking a host's replies), in ~3 KB
    // instead of ~37 KB. The canvas never asks for JSON Schema, so zod-to-json-schema is an empty stub.
    // (The handlers below that rewrite zod's own files are kept for any build that does not use this.)
    build.onResolve({ filter: /^zod(?:\/.*)?$/ }, () => ({ path: path.join(root, "scripts/zod-lite.mjs") }));
    build.onResolve({ filter: /^zod-to-json-schema$/ }, () => ({ path: "zod-to-json-schema", namespace: "zod-lite-stub" }));
    build.onLoad({ filter: /.*/, namespace: "zod-lite-stub" }, () => ({
      contents: "export const zodToJsonSchema = () => ({}); export default zodToJsonSchema;",
      loader: "js",
    }));
    build.onLoad({ filter: /[\\/]zod[\\/]v4[\\/]locales[\\/]index\.js$/ }, () => ({
      contents: 'export { default as en } from "./en.js";',
      loader: "js",
    }));
    build.onLoad({ filter: /[\\/]zod[\\/]v4[\\/]locales[\\/]en\.js$/ }, () => ({
      contents: 'export const parsedType = (d) => typeof d; export default () => ({ localeError: (i) => i?.code || "Invalid input" });',
      loader: "js",
    }));
    // The browser canvas never converts Zod schemas into JSON Schema documents (~12 KB saved).
    build.onLoad({ filter: /[\\/]zod[\\/]v4[\\/]core[\\/]to-json-schema\.js$/ }, () => ({
      contents: "export class JSONSchemaGenerator {} export function toJSONSchema() { return {}; }",
      loader: "js",
    }));
    // Compact regex stubs for unused string format validators in the browser MCP App (~3.6 KB saved).
    build.onLoad({ filter: /[\\/]zod[\\/]v4[\\/]core[\\/]regexes\.js$/ }, () => ({
      contents:
        "const r=/^.+$/,f=()=>r;export const cuid=r,cuid2=r,ulid=r,xid=r,ksuid=r,nanoid=r,duration=r,extendedDuration=r,guid=r,uuid=f,uuid4=r,uuid6=r,uuid7=r,email=r,html5Email=r,rfc5322Email=r,unicodeEmail=r,browserEmail=r,_emoji='.',emoji=f,ipv4=r,ipv6=r,cidrv4=r,cidrv6=r,base64=r,base64url=r,hostname=r,domain=r,e164=r,date=r,time=f,datetime=f,string=f,bigint=r,integer=/^\\d+$/,number=/^-?\\d+(?:\\.\\d+)?/i,boolean=/true|false/i,lowercase=r,uppercase=r;const _n=/null/i,_u=/undefined/i;export{_n as null,_u as undefined};",
      loader: "js",
    }));
    // Omit unused CLI error pretty-printers (flattenError/formatError/treeifyError/prettifyError).
    build.onLoad({ filter: /[\\/]zod[\\/]v4[\\/]core[\\/]errors\.js$/ }, () => ({
      contents:
        'import { $constructor } from "./core.js"; const init=(i,d)=>{i.name="$ZodError";i.issues=d;Object.defineProperty(i,"message",{get:()=>JSON.stringify(d)});}; export const $ZodError=$constructor("$ZodError",init); export const $ZodRealError=$constructor("$ZodError",init,{Parent:Error}); export const flattenError=()=>({formErrors:[],fieldErrors:{}}),formatError=()=>({_errors:[]}),treeifyError=()=>({errors:[]}),toDotPath=(p)=>p.join("."),prettifyError=(e)=>String(e?.message||"");',
      loader: "js",
    }));
    // Detach unused ID/network string-format methods on ZodString so esbuild tree-shakes those 18 classes (~14 KB saved).
    build.onLoad({ filter: /[\\/]zod[\\/]v4[\\/]classic[\\/]schemas\.js$/ }, (args) => ({
      contents: fs
        .readFileSync(args.path, "utf8")
        .replace(
          /^\s*inst\.(?:jwt|emoji|guid|uuid|uuidv4|uuidv6|uuidv7|nanoid|cuid|cuid2|ulid|base64|base64url|xid|ksuid|ipv4|ipv6|cidrv4|cidrv6|e164|email|datetime|date|time|duration|superRefine|overwrite|nullable|nullish|nonoptional|prefault|readonly|endsWith|length|lowercase|uppercase|trim|normalize|toLowerCase|toUpperCase|multipleOf|step|keyof|pick|omit|partial|required)\s*=.*$/gm,
          "",
        ),
      loader: "js",
    }));
    // Strip unused JSON-Schema .describe(...) prose (including multi-line template strings) and mark top-level schemas pure.
    const stripDescribe = (code) => {
      let out = "";
      let i = 0;
      while (i < code.length) {
        const idx = code.indexOf(".describe(", i);
        if (idx < 0) {
          out += code.slice(i);
          break;
        }
        out += code.slice(i, idx);
        let j = idx + 10;
        let depth = 1;
        let q = "";
        while (j < code.length && depth > 0) {
          const ch = code[j];
          if (q) {
            if (ch === "\\") j++;
            else if (ch === q) q = "";
          } else if (ch === '"' || ch === "'" || ch === "`") {
            q = ch;
          } else if (ch === "(") {
            depth++;
          } else if (ch === ")") {
            depth--;
          }
          j++;
        }
        i = j;
      }
      return out;
    };
    // Flatten zod/v4 barrel so `import * as z from "zod/v4"` never reifies a runtime namespace object (~30+ KB saved).
    build.onLoad({ filter: /[\\/]zod[\\/]v4[\\/]index\.js$/ }, () => ({
      contents: 'export * from "./classic/external.js";',
      loader: "js",
    }));
    build.onLoad({ filter: /[\\/]@modelcontextprotocol[\\/].*\.js$/ }, (args) => {
      let src = stripDescribe(fs.readFileSync(args.path, "utf8"))
        .replace(/import\s*\{\s*z(?:\s+as\s+([A-Za-z0-9_$]+))?\s*\}\s*from\s*["']zod\/v4["']/g, (_m, alias) => `import * as ${alias || "z"} from "zod/v4"`)
        .replace(/([,=])\s*([zQ]\.[a-zA-Z]+\()/g, "$1 /*@__PURE__*/ $2")
        // Replace dynamic import("zod/v4") in unused registerTool JSON-schema helper so esbuild tree-shakes unused zod exports!
        .replace(/await import\(["']zod\/v4["']\)/g, "({z:{toJSONSchema:()=>({})}})")
        // Replace 80-item CSS variable union enum in ext-apps with Q.string() (~3.2 KB saved)
        .replace(/Q\.union\(\[Q\.literal\("--color-background-primary"\)[\s\S]*?Q\.literal\("--shadow-lg"\)\]\)/g, "Q.string()");
      if (args.path.endsWith(`${path.sep}protocol.js`)) {
        // MCP Apps explicitly forbid Tasks ("Tasks are not supported in MCP Apps"): let esbuild drop experimental TaskStore code.
        src = src
          .replace(/this\._taskStore\s*=\s*_options\?\.taskStore;/g, "this._taskStore = undefined;")
          .replace(/this\._taskMessageQueue\s*=\s*_options\?\.taskMessageQueue;/g, "this._taskMessageQueue = undefined;")
          .replace(/if\s*\(this\._taskStore\)/g, "if (false)")
          .replace(/if\s*\(this\._taskMessageQueue\)/g, "if (false)")
          .replace(/this\._taskStore\s*\?/g, "false ?")
          .replace(/&&\s*this\._task(?:Store|MessageQueue)\b/g, "&& false")
          .replace(/async \*requestStream\([\s\S]*?(?=\n\s*\/\*\*[\s\S]*?\n\s*request\(request, resultSchema, options\))/, "")
          .replace(/async getTask\([\s\S]*?(?=\n\s*\/\*\*[\s\S]*?\n\s*async notification\()/, "")
          .replace(/async _enqueueTaskMessage\([\s\S]*?(?=\n\}\nfunction isPlainObject)/, "");
      }
      if (args.path.endsWith(`${path.sep}app.js`)) {
        // The canvas calls server tools; it never registers client-side tools or sampling handlers.
        src = src.replace(/registerTool\(X,Y,Z\)\{[\s\S]*?(?=getHostCapabilities\()/, "");
      }
      if (args.path.endsWith(`${path.sep}types.js`)) {
        const keep = new Set([
          "LATEST_PROTOCOL_VERSION", "DEFAULT_NEGOTIATED_PROTOCOL_VERSION", "SUPPORTED_PROTOCOL_VERSIONS",
          "RELATED_TASK_META_KEY", "JSONRPC_VERSION", "ErrorCode", "McpError",
          "ProgressTokenSchema", "CursorSchema", "RequestMetaSchema", "RequestSchema", "NotificationSchema", "ResultSchema",
          "RequestIdSchema", "JSONRPCRequestSchema", "JSONRPCNotificationSchema", "JSONRPCResponseSchema",
          "JSONRPCErrorResponseSchema", "JSONRPCErrorSchema", "JSONRPCMessageSchema", "EmptyResultSchema",
          "CancelledNotificationParamsSchema", "CancelledNotificationSchema", "ProgressSchema",
          "ProgressNotificationParamsSchema", "ProgressNotificationSchema", "ImplementationSchema",
          "PingRequestSchema", "CallToolResultSchema", "CompatibilityCallToolResultSchema",
          "ContentBlockSchema", "TextContentSchema",
          "EmbeddedResourceSchema", "ResourceLinkSchema",
          "ReadResourceResultSchema",
        ]);
        src = src.replace(
          /export const ([A-Za-z0-9_]+Schema)\s*=[\s\S]*?(?=\nexport |\nclass |\nfunction |\nconst |\n\/\*\*|$)/g,
          (decl, name) => (keep.has(name) ? decl : `export const ${name} = /*@__PURE__*/ z.looseObject({});\n`),
        );
      }
      return { contents: src, loader: "js" };
    });
  },
};

// The 3D viewer (src/ui/glb-viewer.ts) is not in the app's page: glb-load.ts gets an empty stand-in, and
// the viewer is built as its own classic script (dist/glb.js) that the server carries and hands over.
const glbViewerSrc = path.join(root, "src/ui/glb-viewer.ts");
const glbOutOfPage = {
  name: "glb-out-of-page",
  setup(build) {
    build.onResolve({ filter: /[\\/]glb-viewer\.js$/ }, (a) =>
      a.importer.endsWith(`${path.sep}glb-load.ts`) ? { path: "glb-viewer", namespace: "glb-stub" } : undefined);
    build.onLoad({ filter: /.*/, namespace: "glb-stub" }, () => ({
      contents: "export const renderGlbModelSegment = undefined, buildTinkMascotGlb = undefined;",
      loader: "js",
    }));
    // The page's rare parts (src/ui/rare.ts: what few use, or use late) the same way: dist/rare.js, asked for when first needed.
    build.onResolve({ filter: /[\\/]rare\.js$/ }, (a) =>
      a.importer.endsWith(`${path.sep}app.ts`) ? { path: "rare", namespace: "rare-stub" } : undefined);
    build.onLoad({ filter: /.*/, namespace: "rare-stub" }, () => ({ contents: "export const openKeys = undefined, backdropRow = undefined;", loader: "js" }));
  },
};
/**
 * Minified CSS without the rules (or the selectors in a list) that name a class `corpus` never names. A class
 * made in code from a prefix (`kind-${…}`) counts as named for every class with that prefix.
 */
function unusedCssOut(css, corpus) {
  const prefixes = [...new Set([...corpus.matchAll(/["'`\s]([a-z][a-z0-9-]*-)(?:\$\{|["'`]\s*\+)/g)].map((x) => x[1]))];
  const seen = new Map();
  const named = (c) => {
    if (!seen.has(c)) seen.set(c, new RegExp(`(?<![\\w-])${c.replace(/[-]/g, "\\-")}(?![\\w-])`).test(corpus) || prefixes.some((p) => c.startsWith(p)));
    return seen.get(c);
  };
  // Only the classes and ids outside brackets decide (`:is(…)`, `:not(…)` may name what is absent, and an
  // attribute's value is no id). A list is split at top-level commas only.
  const outside = (part) => {
    let out = "", depth = 0;
    for (const ch of part) {
      if (ch === "(" || ch === "[") depth++;
      else if (ch === ")" || ch === "]") depth--;
      else if (!depth) out += ch;
    }
    return out;
  };
  const parts = (sel) => {
    const out = [];
    let depth = 0, start = 0;
    for (let i = 0; i < sel.length; i++) {
      if (sel[i] === "(") depth++;
      else if (sel[i] === ")") depth--;
      else if (sel[i] === "," && !depth) (out.push(sel.slice(start, i)), (start = i + 1));
    }
    return [...out, sel.slice(start)];
  };
  const keep = (sel) => parts(sel).filter((part) => [...outside(part).matchAll(/[.#]([A-Za-z_][\w-]*)/g)].every((x) => named(x[1]))).join(",");
  const walk = (text) => {
    let out = "", depth = 0, start = 0;
    for (let i = 0; i < text.length; i++) {
      if (text[i] === "{") depth++;
      else if (text[i] === "}" && --depth === 0) {
        const rule = text.slice(start, i + 1), at = rule.indexOf("{");
        const head = rule.slice(0, at), body = rule.slice(at + 1, -1);
        if (head.startsWith("@media") || head.startsWith("@supports")) {
          const inner = walk(body);
          if (inner) out += `${head}{${inner}}`;
        } else if (head.startsWith("@")) out += rule;
        else {
          const sel = keep(head);
          if (sel) out += `${sel}{${body}}`;
        }
        start = i + 1;
      }
    }
    return out;
  };
  return walk(css);
}

let glbJs = "";
if (fs.existsSync(glbViewerSrc)) {
  const glb = shipped(await esbuild.build({
    entryPoints: [glbViewerSrc],
    bundle: true,
    format: "iife",
    globalName: "__tinkGlb",
    platform: "browser",
    target: ["es2022"],
    minify: true,
    legalComments: "none",
    metafile: true,
    write: false,
  }));
  glbJs = glb.outputFiles[0].text;
  fs.writeFileSync(path.join(distDir, "glb.js"), glbJs);
  console.log(`Built dist/glb.js (${(Buffer.byteLength(glbJs) / 1024).toFixed(1)} KB, kept out of the page)`);
}

let rareJs = "";
/** The page's parts moved into dist/rare.js that draw with the page's own CSS (rare.ts brings its own). */
const RARE_SOURCES = ["src/ui/pickers.ts", "src/ui/thought-menu.ts", "src/ui/card-pops.ts", "src/ui/style-sheet.ts", "src/ui/sketch-bar.ts"];
{
  const rare = shipped(await esbuild.build({
    entryPoints: [path.join(root, "src/ui/rare.ts")],
    bundle: true,
    format: "iife",
    globalName: "__tinkRare",
    platform: "browser",
    target: ["es2022"],
    minify: true,
    legalComments: "none",
    metafile: true,
    write: false,
    // Only the app's page asks for it (the site's page carries rare.ts itself).
    define: { __SITE__: "false", __CLOUD__: "false", __SITE_ABOUT__: '"/"' },
  }));
  rareJs = rare.outputFiles[0].text;
  fs.writeFileSync(path.join(distDir, "rare.js"), rareJs);
  console.log(`Built dist/rare.js (${(Buffer.byteLength(rareJs) / 1024).toFixed(1)} KB, kept out of the page)`);
}

// 1. Bundle UI client JS + CSS into single self-contained dist/canvas.html
const uiEntry = path.join(root, "src/ui/app.ts");
const uiTemplate = path.join(root, "src/ui/template.html");

if (fs.existsSync(uiEntry) && fs.existsSync(uiTemplate)) {
  const uiBundle = shipped(await esbuild.build({
    entryPoints: [uiEntry],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: ["es2022"],
    minify: true,
    pure: ["console.debug"],
    legalComments: "none",
    metafile: true,
    write: false,
    define: { __SITE__: "false", __CLOUD__: "false", __SITE_ABOUT__: '"/"' },
    plugins: [zodEnglishOnly, glbOutOfPage],
  }));

  // Once more over the result, as build-site.mjs does: the bundler drops the code after an `if (__SITE__)`, but only
  // after deciding what is used, so what that code alone used is still in. A second pass sees nothing uses it.
  const jsCode = (await esbuild.transform(uiBundle.outputFiles[0].text, {
    format: "esm",
    target: ["es2022"],
    minify: true,
    treeShaking: true,
    legalComments: "none",
  })).code;
  // Minify the one <style> block so the page stays small (the MCP App resource has a size cap).
  const htmlRaw = await (async () => {
    const src = fs.readFileSync(uiTemplate, "utf8");
    const m = src.match(/<style>([\s\S]*?)<\/style>/);
    if (!m) return src;
    const css = await esbuild.transform(m[1], { loader: "css", minify: true, target: ["chrome110", "safari16", "firefox110"] });
    // Rules for classes nothing in this page names (the site's own parts, built out of it) are left out too. What
    // names classes: the bundle, the page's markup, and the scripts the page loads beside it (3D viewer, publishing, runner,
    // and the rare parts it asks for on first use: their rules stay in the page, so they look as they always did).
    const corpus = [jsCode, src.replace(m[0], ""), ...["src/ui/glb-viewer.ts", "src/ui/publish.ts", "src/ui/runner.ts", ...RARE_SOURCES].map((f) => (fs.existsSync(path.join(root, f)) ? fs.readFileSync(path.join(root, f), "utf8") : ""))].join("\n");
    return src
      .replace(m[0], () => `<style>${unusedCssOut(css.code.trim(), corpus)}</style>`)
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/>\s*\n\s*</g, "><")
      .replace(/\n{2,}/g, "\n");
  })();
  const marker = htmlRaw.includes(PRIMARY_BUNDLE_MARKER)
    ? PRIMARY_BUNDLE_MARKER
    : LEGACY_BUNDLE_MARKER;
  // Safe script injection without $ replacement quirks
  const finalHtml = htmlRaw.replace(marker, () => jsCode);
  fs.writeFileSync(path.join(distDir, "canvas.html"), finalHtml, "utf8");
  console.log(`Built dist/canvas.html (${(Buffer.byteLength(finalHtml) / 1024).toFixed(1)} KB)`);
}

// 1b. Publishing, on its own: dist/publish.js, served by `tinking web` at /publish.js and loaded by
// the page only when the cloud is configured. One classic script, nothing imported, its own CSS.
const publishEntry = path.join(root, "src/ui/publish.ts");
if (fs.existsSync(publishEntry)) {
  shipped(await esbuild.build({
    stdin: { contents: 'import { registerPublish } from "./publish.ts"; registerPublish();', resolveDir: path.dirname(publishEntry), loader: "ts" },
    bundle: true,
    format: "iife",
    platform: "browser",
    target: ["es2022"],
    minify: true,
    legalComments: "none",
    metafile: true,
    outfile: path.join(distDir, "publish.js"),
    define: { __SITE__: "false", __CLOUD__: "false", __SITE_ABOUT__: '"/"' },
  }));
  console.log(`Built dist/publish.js (${(fs.statSync(path.join(distDir, "publish.js")).size / 1024).toFixed(1)} KB)`);
}

// 1c. The runner's switch and its "Waiting for your yes" list, on their own: dist/runner.js, served by
// `tinking web` at /runner.js and loaded by publish.js (only once signed in).
const runnerEntry = path.join(root, "src/ui/runner.ts");
if (fs.existsSync(runnerEntry)) {
  shipped(await esbuild.build({
    stdin: { contents: 'import { registerRunner } from "./runner.ts"; registerRunner();', resolveDir: path.dirname(runnerEntry), loader: "ts" },
    bundle: true,
    format: "iife",
    platform: "browser",
    target: ["es2022"],
    minify: true,
    legalComments: "none",
    metafile: true,
    outfile: path.join(distDir, "runner.js"),
  }));
  console.log(`Built dist/runner.js (${(fs.statSync(path.join(distDir, "runner.js")).size / 1024).toFixed(1)} KB)`);
}

// 2. Bundle CLI + MCP Server into bin/tinking.mjs (remove any stale legacy bundle in bin/)
const cliEntry = path.join(root, "src/cli/index.ts");
if (fs.existsSync(cliEntry)) {
  const outBin = path.join(binDir, "tinking.mjs");
  shipped(await esbuild.build({
    entryPoints: [cliEntry],
    metafile: true,
    bundle: true,
    format: "esm",
    platform: "node",
    target: ["node20"],
    outfile: outBin,
    define: { __SITE__: "false", __CLOUD__: "false", __SITE_ABOUT__: '"/"', __GLB_JS__: JSON.stringify(glbJs), __RARE_JS__: JSON.stringify(rareJs) },
    banner: {
      js: "#!/usr/bin/env node\nimport { createRequire as __tkCreateRequire } from 'node:module'; const require = __tkCreateRequire(import.meta.url);",
    },
  }));
  fs.chmodSync(outBin, 0o755);

  // Clean up any legacy .mjs binary in bin/ so only bin/tinking.mjs ships
  for (const entry of fs.readdirSync(binDir)) {
    if (entry.endsWith(".mjs") && entry !== "tinking.mjs") {
      fs.rmSync(path.join(binDir, entry), { force: true });
    }
  }

  const stat = fs.statSync(outBin);
  console.log(`Built bin/tinking.mjs (${(stat.size / 1024).toFixed(1)} KB)`);
}

// 2b. The licences of what those bundles took from node_modules (they keep no licence comments of their own).
{
  const list = writeNotices(root, bundled);
  console.log(`Wrote THIRD-PARTY-NOTICES.md (${list.length} bundled packages)`);
}

// 3. Bundle unit tests if present
const testDir = path.join(root, "test");
if (fs.existsSync(testDir)) {
  const testFiles = fs.readdirSync(testDir).filter((f) => f.endsWith(".test.ts"));
  if (testFiles.length > 0) {
    fs.mkdirSync(path.join(distDir, "test"), { recursive: true });
    await esbuild.build({
      entryPoints: testFiles.map((f) => path.join(testDir, f)),
      bundle: true,
      format: "esm",
      platform: "node",
      target: ["node20"],
      outdir: path.join(distDir, "test"),
      outExtension: { ".js": ".mjs" },
      external: ["node:*"],
      define: { __SITE__: "false", __CLOUD__: "false", __SITE_ABOUT__: '"/"' },
    });
    console.log(`Built ${testFiles.length} test suites`);

    // The storage-level suites again, with the engine on the browser host (in-memory files
    // kept in a stand-in IndexedDB), the way the site build runs it: dist/test/browser/.
    const browserSuites = [
      "parser-expr", "compute-spatial", "spatial-zero-overlap", "ux-engine", "ux-fixes",
      "runtime-security", "chat-card", "reactive-self-run", "browser-storage", "two-tabs", "live-engine",
    ].map((n) => path.join(testDir, `${n}.test.ts`)).filter((f) => fs.existsSync(f));
    const hostBrowser = path.join(root, "src/engine/host-browser.ts");
    const vfsNodeFs = path.join(testDir, "support/vfs-node-fs.ts");
    const setup = path.join(testDir, "support/browser-host-setup.ts");
    await esbuild.build({
      // Each suite behind a two-line entry: the browser store first, then the suite.
      entryPoints: browserSuites.map((f) => ({ in: `browser-suite:${f}`, out: path.basename(f, ".ts") })),
      bundle: true,
      format: "esm",
      platform: "node",
      target: ["node20"],
      outdir: path.join(distDir, "test/browser"),
      outExtension: { ".js": ".mjs" },
      external: ["node:*"],
      define: { __SITE__: "false", __CLOUD__: "false", __SITE_ABOUT__: '"/"' },
      plugins: [{
        name: "browser-host",
        setup(build) {
          build.onResolve({ filter: /^browser-suite:/ }, (a) => ({ path: a.path.slice("browser-suite:".length), namespace: "browser-suite" }));
          build.onLoad({ filter: /.*/, namespace: "browser-suite" }, (a) => ({
            contents: `import ${JSON.stringify(setup)};\nimport ${JSON.stringify(a.path)};\n`,
            loader: "js",
            resolveDir: testDir,
          }));
          const hostJs = path.join(root, "src/engine/host.js");
          build.onResolve({ filter: /[\\/]host\.js$/ }, (a) =>
            path.resolve(a.resolveDir, a.path) === hostJs ? { path: hostBrowser } : undefined);
          // The tests' own file reads and writes see the same in-memory files the engine does.
          build.onResolve({ filter: /^node:fs$/ }, () => ({ path: vfsNodeFs }));
        },
      }],
    });
    console.log(`Built ${browserSuites.length} test suites on the browser host`);

    // One browser tab's engine, bundled alone: each import of it under its own URL is a tab
    // with its own in-memory files, over the stand-in IndexedDB the suite installed.
    await esbuild.build({
      entryPoints: [path.join(testDir, "support/tab-engine.ts")],
      bundle: true,
      format: "esm",
      platform: "node",
      target: ["node20"],
      outfile: path.join(distDir, "test/browser/support/tab-engine.mjs"),
      external: ["node:*"],
      define: { __SITE__: "true", __CLOUD__: "false", __SITE_ABOUT__: '"/"' },
      plugins: [{
        name: "browser-host-tab",
        setup(build) {
          const hostJs = path.join(root, "src/engine/host.js");
          build.onResolve({ filter: /[\\/]host\.js$/ }, (a) =>
            path.resolve(a.resolveDir, a.path) === hostJs ? { path: hostBrowser } : undefined);
          build.onResolve({ filter: /^@modelcontextprotocol\/ext-apps$/ }, () => ({ path: path.join(root, "src/ui/mcp-app-none.ts") }));
        },
      }],
    });
  }
}
