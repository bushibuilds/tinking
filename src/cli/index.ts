import * as fs from "node:fs";
import * as path from "node:path";
import { BRAND, BRAND_DISPLAY, VERSION } from "../constants.js";
import { FieldStore } from "../engine/index.js";
import { handleAppAdopt, startStdioMcpServer } from "../mcp/server.js";
import { startWebServer } from "../mcp/web.js";
import { HIDE_USAGE, allowCommand, hideCommand, login, loginWithPassword, openLink, planCommand, previewPublish, publish, publishReportLines, unpublish } from "./cloud.js";
import { POST_USAGE, postCommand, type Visibility } from "./post.js";
import { askLine, askSecret } from "./prompt.js";
import { runnerCommand } from "./runner.js";
import { installHarness, resolveSharedDataDir } from "./install.js";

interface ParsedArgs {
  command: string;
  positionals: string[];
  flags: Record<string, string | boolean>;
}

function parseArgv(argv: string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith("--")) {
      const eqIdx = token.indexOf("=");
      if (eqIdx !== -1) {
        const key = token.slice(2, eqIdx);
        const val = token.slice(eqIdx + 1);
        flags[key] = val;
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith("-")) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else if (token === "-h") {
      flags.help = true;
    } else if (token === "-v") {
      flags.version = true;
    } else {
      positionals.push(token);
    }
  }

  const command = positionals[0] ?? "mcp";
  return { command, positionals: positionals.slice(1), flags };
}

function getStringFlag(
  flags: Record<string, string | boolean>,
  ...names: string[]
): string | undefined {
  for (const name of names) {
    const val = flags[name];
    if (typeof val === "string" && val.length > 0) return val;
  }
  return undefined;
}

function resolveDataDir(flags: Record<string, string | boolean>): string {
  const explicit = getStringFlag(flags, "data-dir", "data_dir");
  return resolveSharedDataDir(explicit);
}

function resolveRepoRoot(): string {
  const dir = import.meta.dirname ?? process.cwd();
  if (path.basename(dir) === "bin") {
    return path.resolve(dir, "..");
  }
  return path.resolve(dir, "../..");
}

function resolveBinPath(repoRoot: string): string {
  const arg1 = process.argv[1];
  if (arg1 && arg1.endsWith(`${BRAND}.mjs`)) {
    return path.resolve(arg1);
  }
  return path.join(repoRoot, "bin", `${BRAND}.mjs`);
}

function printHelp(): void {
  const lines = [
    `${BRAND_DISPLAY} v${VERSION} — Spatial Thinking Canvas + Reactive AI Runtime (MCP)`,
    "",
    "Usage:",
    `  ${BRAND} [mcp] [--data-dir <dir>] [--harness <name>] [--agent-name <label>]`,
    `  ${BRAND} install [antigravity|claude-code|cursor|windsurf|claude-desktop|gemini-cli|codex|all] [--print] [--data-dir <dir>]`,
    `  ${BRAND} web [--port 7420] [--data-dir <dir>]`,
    `  ${BRAND} run [--field main] [--data-dir <dir>] [--adopt-all]`,
    `  ${BRAND} open <file.field.json | link> [--port 7420] [--data-dir <dir>]   Import a Field file or a shared link as a new Field`,
    `  ${BRAND} login [--name <name or e-mail>] [--api <origin>] [--data-dir <dir>]   Sign in with your name and password (asked here, not shown)`,
    `  ${BRAND} login --key <key> [--api <origin>] [--data-dir <dir>]   Or with the owner key (or set TINKING_KEY)`,
    `  ${BRAND} post <field> [--visibility private|link|public] [--new] [--data-dir <dir>]   An editable thought on your Desk, made from a Field here with its files and every Field its doors open (private unless --visibility)`,
    `  ${BRAND} post <address of your fixed page> [--remove-page] [--visibility private|link|public]   That fixed page, and the fixed pages its doors open, as editable thoughts on your Desk (--remove-page: then take the pages down)`,
    `  ${BRAND} publish <field> [--shelf] [--data-dir <dir>]   A fixed page at a link, shown as sent and not editable in the app (an editable thought: ${BRAND} post)`,
    `  ${BRAND} unpublish <field> [--data-dir <dir>]   Take a fixed page down`,
    `  ${BRAND} plan [monthly|yearly|manage] [--print]   Tinking Plus: the plans and yours; pay or manage on Stripe's page`,
    `  ${BRAND} allow <address> | --remove <address> | --list   Tinking Cloud, owner key only: who may sign in while sign-up is closed`,
    `  ${BRAND} hide <address> | --show <address>   Tinking Cloud, owner key only: take a thought off the Collective (it stays public)`,
    `  ${BRAND} runner on|off|install|status    Run your cloud Fields' /ai and /sh Tinks on this computer (type y/n right there)`,
    `  ${BRAND} runner yes <id> [--always] | no <id>   Answer a Tink waiting for your yes`,
    `  ${BRAND} runner trust [<field> | --all] [--sh] [--for 8h] [--yes] | --off [<field>]   Run without asking (asks you to type yes, unless --yes)`,
    `  ${BRAND} runner log [-n 50]   What ran here, when, and by a yes or by trust`,
    "",
    "Two kinds of thing on your account:",
    `  An editable thought: on your Desk, opened and changed in the app. Made by \`${BRAND} post\`.`,
    `  A fixed page: a link shown as it was sent, never editable in the app. Made by \`${BRAND} publish\`.`,
    "",
    "Shared Data Directory:",
    `  Defaults to $TINKING_HOME or ~/.${BRAND} so Antigravity, Claude Code, Cursor,`,
    `  Codex, and \`${BRAND} web\` share one live canvas simultaneously.`,
    "",
    "Examples:",
    `  ${BRAND} install antigravity     Install self-contained plugin into Antigravity`,
    `  ${BRAND} install claude-code     Merge ${BRAND} into .mcp.json`,
    `  ${BRAND} web --port 7420         Launch local spatial canvas in your browser`,
  ];
  console.log(lines.join("\n"));
}

function printExecutionTable(report: Awaited<ReturnType<FieldStore["run"]>>): void {
  console.log(`\n${BRAND_DISPLAY} Run · field="${report.field}" · waves=${report.wavesExecuted}\n`);
  if (report.events.length > 0) {
    const header = [
      "WAVE".padEnd(6),
      "CARD".padEnd(18),
      "KIND".padEnd(11),
      "STATUS".padEnd(14),
      "TIME".padEnd(8),
      "SUMMARY",
    ].join(" ");
    console.log(header);
    console.log("-".repeat(Math.min(100, header.length + 20)));
    for (const ev of report.events) {
      const row = [
        String(ev.wave).padEnd(6),
        ev.cardId.slice(0, 17).padEnd(18),
        ev.kind.padEnd(11),
        ev.status.padEnd(14),
        `${ev.durationMs}ms`.padEnd(8),
        ev.summary.slice(0, 60),
      ].join(" ");
      console.log(row);
    }
  } else {
    console.log("(no executable events)");
  }

  if (report.blockedProposals.length > 0) {
    console.log(
      `\nBlocked proposals (${report.blockedProposals.length}) — pass --adopt-all or click Adopt in the UI:`,
    );
    for (const bp of report.blockedProposals) {
      console.log(`  - [${bp.type}] ${bp.id}: ${bp.reason} (${bp.preview})`);
    }
  }
  if (report.pendingAsks.length > 0) {
    console.log(`\nPending asks (${report.pendingAsks.length}):`);
    for (const ask of report.pendingAsks) {
      console.log(`  - ${ask.cardId}: ${ask.question}`);
    }
  }
  if (report.pendingAgentSteps.length > 0) {
    console.log(`\nReady agent steps (${report.pendingAgentSteps.length}):`);
    for (const step of report.pendingAgentSteps) {
      console.log(
        `  - ${step.cardId} (/${step.role}, iter ${step.loopIteration}): ${step.instruction.slice(0, 80)}`,
      );
    }
  }
  console.log("");
}

async function main(): Promise<void> {
  const parsed = parseArgv(process.argv.slice(2));

  if (parsed.flags.version || parsed.command === "version") {
    console.log(`${BRAND} ${VERSION}`);
    return;
  }
  if (parsed.flags.help || parsed.command === "help") {
    printHelp();
    return;
  }

  const dataDir = resolveDataDir(parsed.flags);

  switch (parsed.command) {
    case "mcp": {
      const harness = getStringFlag(parsed.flags, "harness");
      const agentName = getStringFlag(parsed.flags, "agent-name", "agent_name");
      const runCard = getStringFlag(parsed.flags, "run-card", "run_card");
      const cut = runCard ? runCard.lastIndexOf(":") : -1;
      // The id of the run this server serves, scoped or not (what its tools show it, the run learns).
      const runId = getStringFlag(parsed.flags, "run");
      await startStdioMcpServer({
        dataDir,
        cwd: process.cwd(),
        harness,
        agentName,
        ...(runCard && cut > 0 ? { runCard: { field: runCard.slice(0, cut), cardId: runCard.slice(cut + 1) } } : {}),
        ...(runId ? { run: runId } : {}),
        // Given by a run that was shown a command's output: what this server's tools write is marked so.
        ...(parsed.flags["saw-command-output"] ? { sawCommandOutput: true } : {}),
      });
      return;
    }

    case "install": {
      const target = parsed.positionals[0] ?? "antigravity";
      const repoRoot = resolveRepoRoot();
      const binPath = resolveBinPath(repoRoot);
      const printOnly = Boolean(parsed.flags.print);
      const result = await installHarness(target, {
        binPath,
        repoRoot,
        dataDir: getStringFlag(parsed.flags, "data-dir", "data_dir"),
        printOnly,
        cwd: process.cwd(),
      });
      console.log(result.output);
      return;
    }

    case "web": {
      const portStr = getStringFlag(parsed.flags, "port");
      const port = portStr !== undefined ? Number(portStr) : 7420;
      if (Number.isNaN(port) || port < 0 || port > 65535) {
        throw new Error(`Invalid port: ${portStr}`);
      }
      const handle = await startWebServer({ dataDir, port, cwd: process.cwd() });
      console.log(`${BRAND_DISPLAY} canvas running at ${handle.url} (data: ${dataDir})`);
      const shutdown = async () => {
        await handle.close();
        process.exit(0);
      };
      process.once("SIGINT", shutdown);
      process.once("SIGTERM", shutdown);
      return;
    }

    case "run": {
      const fieldName = getStringFlag(parsed.flags, "field") ?? "main";
      const targetId = getStringFlag(parsed.flags, "target");
      const store = new FieldStore(dataDir);
      if (parsed.flags["adopt-all"]) {
        await handleAppAdopt(store, { action: "adopt_all", field: fieldName }, process.cwd());
      }
      const report = await store.run(fieldName, { targetId, cwd: process.cwd() });
      printExecutionTable(report);
      return;
    }

    case "login": {
      const key = getStringFlag(parsed.flags, "key") ?? process.env.TINKING_KEY?.trim();
      if (!key) {
        // Name and password, asked in the terminal (the password is not shown). Without a terminal, the name
        // must come as --name and the password on the input, one line.
        let name = getStringFlag(parsed.flags, "name");
        if (!name && !process.stdin.isTTY) {
          console.error(`Sign in in a terminal: ${BRAND} login (name and password), or give your key: ${BRAND} login --key <your key> (or set TINKING_KEY).`);
          process.exitCode = 1;
          return;
        }
        name ??= (await askLine("Name or e-mail: ")).trim();
        const password = await askSecret("Password: ");
        const handle = await loginWithPassword(dataDir, { name, password, api: getStringFlag(parsed.flags, "api") });
        console.log(`Signed in as @${handle}.`);
        return;
      }
      const handle = await login(dataDir, { key, api: getStringFlag(parsed.flags, "api") });
      console.log(`Signed in as @${handle}.`);
      return;
    }

    case "publish": {
      const field = parsed.positionals[0];
      if (!field) throw new Error(`Usage: ${BRAND} publish <field> [--shelf]`);
      const store = new FieldStore(dataDir);
      const preview = previewPublish(store, dataDir, field);
      for (const line of publishReportLines(preview.report)) console.log(line);
      console.log("");
      const { url } = await publish(store, dataDir, field, { listed: parsed.flags.shelf === true });
      console.log(`A fixed page, not editable in the app: ${url}`);
      return;
    }

    case "post": {
      // `--new x` and `--remove-page x` read x as the flag's value: it is the Field or the address.
      const again = parsed.flags.new, removePage = parsed.flags["remove-page"];
      const words = [...parsed.positionals, ...[again, removePage].filter((x): x is string => typeof x === "string")];
      const what = words[0];
      const vis = parsed.flags.visibility;
      if (!what || words.length > 1 || vis === true) throw new Error(POST_USAGE);
      const lines = await postCommand(new FieldStore(dataDir), dataDir, what, {
        ...(typeof vis === "string" ? { visibility: vis as Visibility } : {}),
        again: again !== undefined,
        removePage: removePage !== undefined,
        progress: (line) => console.error(line),
      });
      for (const line of lines) console.log(line);
      return;
    }

    case "unpublish": {
      const field = parsed.positionals[0];
      if (!field) throw new Error(`Usage: ${BRAND} unpublish <field>`);
      await unpublish(new FieldStore(dataDir), dataDir, field);
      console.log("Taken down.");
      return;
    }

    case "plan": {
      // `--print monthly` reads "monthly" as the flag's value: it is the plan word.
      const print = parsed.flags.print;
      const words = typeof print === "string" ? [...parsed.positionals, print] : parsed.positionals;
      const lines = await planCommand(dataDir, words, { print: print !== undefined, api: getStringFlag(parsed.flags, "api") });
      for (const line of lines) console.log(line);
      return;
    }

    case "allow": {
      // `--remove x` reads x as the flag's value: it is the address.
      const remove = parsed.flags.remove;
      const address = typeof remove === "string" ? remove : parsed.positionals[0];
      if (parsed.positionals.length > (typeof remove === "string" ? 0 : 1)) throw new Error("Usage: tinking allow <address> | tinking allow --remove <address> | tinking allow --list");
      const lines = await allowCommand(dataDir, { address, remove: remove !== undefined, list: parsed.flags.list === true });
      for (const line of lines) console.log(line);
      return;
    }

    case "hide": {
      // `--show x` reads x as the flag's value: it is the address.
      const show = parsed.flags.show;
      const address = typeof show === "string" ? show : parsed.positionals[0];
      if (parsed.positionals.length > (typeof show === "string" ? 0 : 1)) throw new Error(HIDE_USAGE);
      for (const line of await hideCommand(dataDir, { address, show: show !== undefined })) console.log(line);
      return;
    }

    case "runner": {
      await runnerCommand(dataDir, parsed.positionals, parsed.flags);
      return;
    }

    case "open": {
      const file = parsed.positionals[0];
      if (!file) throw new Error(`Usage: ${BRAND} open <file.field.json | link>`);
      const store = new FieldStore(dataDir);
      let res: { id: string; title: string; doc: { cards: unknown[] } };
      if (/^https?:\/\//i.test(file)) {
        const id = await openLink(store, file);
        const doc = store.loadReadOnly(id);
        res = { id, title: doc.title || id, doc };
      } else {
        const raw = fs.readFileSync(path.resolve(file), "utf8");
        const hint = path.basename(file).replace(/\.field\.json$|\.json$/i, "");
        res = store.importField(raw, hint);
      }
      const port = getStringFlag(parsed.flags, "port") ?? "7420";
      console.log(`Imported "${res.title}" as Field ${res.id} (${res.doc.cards.length === 1 ? "1 Tink" : `${res.doc.cards.length} Tinks`}) in ${dataDir}.`);
      console.log(`Open it: http://127.0.0.1:${port}/?field=${encodeURIComponent(res.id)}`);
      console.log(`(Start the app first if it is not running: ${BRAND} web)`);
      return;
    }

    default: {
      console.error(`Unknown command: ${parsed.command}\n`);
      printHelp();
      process.exitCode = 1;
    }
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
