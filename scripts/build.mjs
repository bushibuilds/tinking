import * as esbuild from "esbuild";
import * as fs from "node:fs";
import * as path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const distDir = path.join(root, "dist");
const binDir = path.join(root, "bin");
fs.mkdirSync(distDir, { recursive: true });
fs.mkdirSync(binDir, { recursive: true });

const PRIMARY_BUNDLE_MARKER = "/*__TINKING_BUNDLE__*/";
const LEGACY_BUNDLE_MARKER = ["/*__FIELD", "WORK_BUNDLE__*/"].join("");

// zod (pulled in by the MCP App SDK) re-exports every locale as a namespace, which the
// bundler cannot drop: about 150 KB of messages the canvas never shows. zod itself only
// uses English (classic/external.js imports en.js directly), so the namespace keeps `en`.
const zodEnglishOnly = {
  name: "zod-english-only",
  setup(build) {
    build.onLoad({ filter: /[\\/]zod[\\/]v4[\\/]locales[\\/]index\.js$/ }, () => ({
      contents: 'export { default as en } from "./en.js";',
      loader: "js",
    }));
  },
};

// 1. Bundle UI client JS + CSS into single self-contained dist/canvas.html
const uiEntry = path.join(root, "src/ui/app.ts");
const uiTemplate = path.join(root, "src/ui/template.html");

if (fs.existsSync(uiEntry) && fs.existsSync(uiTemplate)) {
  const uiBundle = await esbuild.build({
    entryPoints: [uiEntry],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: ["es2022"],
    minify: true,
    write: false,
    plugins: [zodEnglishOnly],
  });

  const jsCode = uiBundle.outputFiles[0].text;
  // Minify the one <style> block so the page stays small (the MCP App resource has a size cap).
  const htmlRaw = await (async () => {
    const src = fs.readFileSync(uiTemplate, "utf8");
    const m = src.match(/<style>([\s\S]*?)<\/style>/);
    if (!m) return src;
    const css = await esbuild.transform(m[1], { loader: "css", minify: true, target: ["chrome110", "safari16", "firefox110"] });
    return src.replace(m[0], () => `<style>${css.code.trim()}</style>`);
  })();
  const marker = htmlRaw.includes(PRIMARY_BUNDLE_MARKER)
    ? PRIMARY_BUNDLE_MARKER
    : LEGACY_BUNDLE_MARKER;
  // Safe script injection without $ replacement quirks
  const finalHtml = htmlRaw.replace(marker, () => jsCode);
  fs.writeFileSync(path.join(distDir, "canvas.html"), finalHtml, "utf8");
  console.log(`Built dist/canvas.html (${(Buffer.byteLength(finalHtml) / 1024).toFixed(1)} KB)`);
}

// 2. Bundle CLI + MCP Server into bin/tinking.mjs (remove any stale legacy bundle in bin/)
const cliEntry = path.join(root, "src/cli/index.ts");
if (fs.existsSync(cliEntry)) {
  const outBin = path.join(binDir, "tinking.mjs");
  await esbuild.build({
    entryPoints: [cliEntry],
    bundle: true,
    format: "esm",
    platform: "node",
    target: ["node20"],
    outfile: outBin,
    banner: {
      js: "#!/usr/bin/env node\nimport { createRequire as __tkCreateRequire } from 'node:module'; const require = __tkCreateRequire(import.meta.url);",
    },
  });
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
    });
    console.log(`Built ${testFiles.length} test suites`);
  }
}
