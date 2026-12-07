import * as esbuild from "esbuild";
import * as fs from "node:fs";
import * as path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const distDir = path.join(root, "dist");
const binDir = path.join(root, "bin");
fs.mkdirSync(distDir, { recursive: true });
fs.mkdirSync(binDir, { recursive: true });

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
  });

  const jsCode = uiBundle.outputFiles[0].text;
  const htmlRaw = fs.readFileSync(uiTemplate, "utf8");
  // Safe script injection without $ replacement quirks
  const finalHtml = htmlRaw.replace("/*__FIELDWORK_BUNDLE__*/", () => jsCode);
  fs.writeFileSync(path.join(distDir, "canvas.html"), finalHtml, "utf8");
  console.log(`Built dist/canvas.html (${(Buffer.byteLength(finalHtml) / 1024).toFixed(1)} KB)`);
}

// 2. Bundle CLI + MCP Server into bin/fieldwork.mjs
const cliEntry = path.join(root, "src/cli/index.ts");
if (fs.existsSync(cliEntry)) {
  await esbuild.build({
    entryPoints: [cliEntry],
    bundle: true,
    format: "esm",
    platform: "node",
    target: ["node20"],
    outfile: path.join(binDir, "fieldwork.mjs"),
    banner: {
      js: "#!/usr/bin/env node\nimport { createRequire as __fwCreateRequire } from 'node:module'; const require = __fwCreateRequire(import.meta.url);",
    },
  });
  fs.chmodSync(path.join(binDir, "fieldwork.mjs"), 0o755);
  const stat = fs.statSync(path.join(binDir, "fieldwork.mjs"));
  console.log(`Built bin/fieldwork.mjs (${(stat.size / 1024).toFixed(1)} KB)`);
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
