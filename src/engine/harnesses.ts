import { env as hostEnv, fs, LOCAL_MACHINE, path, spawn, type ChildProcess } from "./host.js";
import { BRAND } from "../constants.js";
import type {
  Card,
  FieldDocument,
  HarnessCatalogEntry,
  ParsedCard,
} from "../types.js";
import { parseCard } from "./parser.js";
import { allowedEffortsFor, resolveRunEffort, resolveRunModel } from "./agent-defaults.js";
import type { HarnessMediaCaps } from "./ai-media.js";

/** A picture for the harness to look at: a checked file inside the data dir's assets folder. */
export interface HarnessPicture {
  filePath: string;
  mimeType: string;
  /** Said just before the picture: which card, and whether it is the owner's. */
  label: string;
}

export interface HarnessToolEvent {
  tool: string;
  command?: string;
  output?: string;
  error?: string;
  state: "running" | "done" | "error";
}

export interface HarnessRunParams {
  cardId: string;
  fieldName: string;
  dataDir?: string;
  prompt: string;
  model: string;
  effort: string | null;
  sessionId: string | null;
  resumed: boolean;
  turn: number;
  cwd: string;
  signal: AbortSignal;
  onSpawn?: (child: ChildProcess) => void;
  /** Pictures to show with the prompt; only given to adapters whose `media.pictures` is true. */
  pictures?: HarnessPicture[];
  /** A folder holding only this run's PDF files; only given when `media.documents` is true. */
  fileDir?: string | null;
  /**
   * Tools this run must not have (the adapter's `withheldOnUntrusted`), set when the prompt
   * holds content the owner did not write. Absent: the adapter's usual tools.
   */
  withholdTools?: readonly string[];
  /** The Tink does not see the whole Field: its Field tools then reach no further than it does. */
  scoped?: boolean;
  /**
   * Something this run was shown came from a command: what it writes with its Field tools is
   * marked "command" from the start (CardMeta.textOrigin, src/mcp/server.ts).
   */
  sawCommandOutput?: boolean;
  /** This run's own id: its Field tools are given it (--run) to tell the run what they show it (run-sight.ts). */
  runId?: string;
  /** Optional callback invoked with partial output text while a streaming harness generates tokens. */
  onStream?: (partialText: string) => void;
  /** Optional callback invoked when a harness runs a shell/command tool (used to mirror into wired /sh cards). */
  onToolEvent?: (ev: HarnessToolEvent) => void;
  /** Optional Antigravity execution mode (`plan` | `accept-edits` | `auto`); untrusted runs always force `plan`. */
  mode?: "plan" | "accept-edits" | "auto";
}

/**
 * Resolves a user-supplied `[cwd=...]` path safely inside the current user's `$HOME` directory.
 * Returns null if the path is invalid, outside `$HOME`, or does not exist as a directory.
 */
export function resolveSafeWorkspaceCwd(rawCwd: string): string | null {
  if (__SITE__) return null;
  const trimmed = String(rawCwd ?? "").trim();
  if (!trimmed || /[\x00-\x1f]/.test(trimmed)) return null;
  const home = hostEnv.HOME ?? hostEnv.USERPROFILE ?? "";
  if (!home) return null;
  const homeAbs = path.resolve(home);
  const expanded = trimmed === "~" ? homeAbs : trimmed.startsWith("~/") || trimmed.startsWith("~\\")
    ? path.join(homeAbs, trimmed.slice(2))
    : trimmed;
  const resolved = path.resolve(expanded);
  const rel = path.relative(homeAbs, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  try {
    if (fs.statSync(resolved).isDirectory()) return resolved;
  } catch {
    return null;
  }
  return null;
}

export interface HarnessRunResult {
  output: string;
  /** Set when the harness could not complete because a tool permission was denied; never pasted into `output`. */
  blockedReason?: string;
  sessionId?: string | null;
  canonicalModel?: string;
  costUsd?: number | null;
  durationMs: number;
}

export interface HarnessAdapter extends HarnessCatalogEntry {
  run: (params: HarnessRunParams) => Promise<HarnessRunResult>;
  /** What it can take besides text. Absent: text only (pictures are named, not shown). */
  media?: HarnessMediaCaps;
  /**
   * Tools it is given that could send content out, withheld for a run that read content the
   * owner did not write. Absent: it is given no such tools by Tinking.
   */
  withheldOnUntrusted?: readonly string[];
}

/**
 * Claude Code's argument list. With pictures, the prompt goes on stdin as one stream-json user
 * message (text, then each label and picture as base64 image blocks), which `claude -p` takes
 * with `--input-format stream-json --output-format stream-json --verbose` (Agent SDK streaming
 * input). Without pictures, the prompt stays a positional argument, as before.
 */
export function buildClaudeInvocation(params: HarnessRunParams): { args: string[]; stdin: string | null } {
  if (params.sessionId && !isSafeSessionId(params.sessionId)) {
    throw new Error(`Invalid sessionId format: '${params.sessionId}'`);
  }
  const pictures = params.pictures ?? [];
  const streaming = pictures.length > 0;
  const args: string[] = streaming
    ? ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--model", params.model]
    : ["-p", "--output-format", "json", "--model", params.model];
  if (params.effort) {
    args.push("--effort", params.effort);
  }
  args.push(...buildClaudeMcpArgs(params.dataDir, {
    ...(params.withholdTools?.length ? { withhold: params.withholdTools } : {}),
    ...(params.scoped ? { runCard: `${params.fieldName}:${params.cardId}` } : {}),
    ...(params.runId ? { run: params.runId } : {}),
    ...(params.sawCommandOutput ? { sawCommandOutput: true } : {}),
  }));
  if (params.fileDir) {
    // Only this run's own folder of in-scope PDFs, never the assets folder.
    args.push("--add-dir", params.fileDir);
  }
  if (params.resumed && params.sessionId) {
    args.push("--resume", params.sessionId);
  } else if (params.sessionId) {
    args.push("--session-id", params.sessionId);
  }
  if (!streaming) {
    args.push("--", params.prompt);
    return { args, stdin: null };
  }
  const content: Array<Record<string, unknown>> = [{ type: "text", text: params.prompt }];
  for (const pic of pictures) {
    content.push({ type: "text", text: pic.label });
    content.push({
      type: "image",
      source: { type: "base64", media_type: pic.mimeType, data: fs.readFileSync(pic.filePath).toString("base64") },
    });
  }
  const message = {
    type: "user",
    message: { role: "user", content },
    parent_tool_use_id: null,
  };
  return { args, stdin: `${JSON.stringify(message)}\n` };
}

export const AGY_REFUSED =
  "Antigravity cannot be run without its tools, and this Tink reads words you did not write. Use Claude Code or Codex for it, or adopt and edit those words first.";

/** Codex's argument list: each picture with `--image <FILE>` (codex exec --help). */
export function buildCodexArgs(params: HarnessRunParams): string[] {
  if (params.sessionId && !isSafeSessionId(params.sessionId)) {
    throw new Error(`Invalid sessionId format: '${params.sessionId}'`);
  }
  const images: string[] = [];
  for (const pic of params.pictures ?? []) images.push("--image", pic.filePath);
  // Words the person did not write in the prompt: read only, no network, whatever the person's own setup says.
  const shut = params.withholdTools?.length ? ["--sandbox", "read-only", "-c", "sandbox_workspace_write.network_access=false"] : [];
  return params.resumed && params.sessionId
    ? ["exec", ...shut, "resume", params.sessionId, "--model", params.model, ...images, "--", params.prompt]
    : ["exec", ...shut, "--model", params.model, ...images, "--", params.prompt];
}

/**
 * A Claude Code run's answer from its process result. In stream-json mode the answer is the
 * kept `result` line; a run that printed none is an error that shows stderr.
 */
export function readClaudeRun(
  res: HarnessProcessResult,
  streaming: boolean,
  sessionId: string | null,
): HarnessRunResult {
  const rawOut = res.stdout.trim();
  let parsedJson: Record<string, unknown> | null;
  if (streaming) {
    parsedJson = null;
    if (res.resultLine) {
      try {
        parsedJson = JSON.parse(res.resultLine) as Record<string, unknown>;
      } catch {
        parsedJson = null;
      }
    }
    if (!parsedJson) {
      const why = res.stderr.trim() || rawOut.slice(-2000) || `exit code ${res.exitCode}`;
      throw new Error(`Claude Code ended without a result: ${why}`);
    }
  } else {
    parsedJson = parseClaudeOutput(rawOut);
  }

  if (res.exitCode !== 0 || parsedJson?.is_error === true) {
    const errMsg =
      (typeof parsedJson?.result === "string" && parsedJson.result) ||
      res.stderr.trim() ||
      rawOut ||
      `claude exited with code ${res.exitCode}`;
    throw new Error(errMsg);
  }

  let canonicalModel: string | undefined;
  if (parsedJson?.modelUsage && typeof parsedJson.modelUsage === "object") {
    const vals = Object.values(parsedJson.modelUsage as Record<string, { canonicalModel?: string }>);
    if (vals[0]?.canonicalModel) {
      canonicalModel = vals[0].canonicalModel;
    }
  }

  return {
    output: typeof parsedJson?.result === "string" ? parsedJson.result : rawOut,
    sessionId: typeof parsedJson?.session_id === "string" ? parsedJson.session_id : sessionId,
    canonicalModel,
    costUsd: typeof parsedJson?.total_cost_usd === "number" ? parsedJson.total_cost_usd : null,
    durationMs: typeof parsedJson?.duration_ms === "number" ? parsedJson.duration_ms : res.durationMs,
  };
}

/** The `result` message of a Claude Code JSON or stream-json run (the last one wins). */
export function parseClaudeOutput(rawOut: string): Record<string, unknown> | null {
  if (!rawOut) return null;
  try {
    const one = JSON.parse(rawOut) as Record<string, unknown>;
    if (one && typeof one === "object" && !Array.isArray(one)) return one;
  } catch {
    // stream-json, or a preamble before the JSON
  }
  const lines = rawOut.split(/\r?\n/).reverse();
  let lastObject: Record<string, unknown> | null = null;
  for (const line of lines) {
    const t = line.trim();
    if (!t.startsWith("{")) continue;
    try {
      const obj = JSON.parse(t) as Record<string, unknown>;
      if (obj.type === "result") return obj;
      lastObject ??= obj;
    } catch {
      // skip
    }
  }
  return lastObject;
}

const binaryProbeCache = new Map<string, string | null>();

const SAFE_SESSION_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/;

export function isSafeSessionId(value: unknown): value is string {
  return typeof value === "string" && SAFE_SESSION_ID_RE.test(value);
}

function probeBinary(cmd: string): string | null {
  if (binaryProbeCache.has(cmd)) {
    return binaryProbeCache.get(cmd) ?? null;
  }
  const pathEnv = hostEnv.PATH ?? "";
  const home = hostEnv.HOME ?? hostEnv.USERPROFILE ?? "";
  const extraDirs = home ? [path.join(home, ".local", "bin"), "/opt/homebrew/bin", "/usr/local/bin"] : ["/opt/homebrew/bin", "/usr/local/bin"];
  const dirs = [...new Set([...pathEnv.split(path.delimiter).filter(Boolean), ...extraDirs])];
  for (const dir of dirs) {
    const candidate = path.join(dir, cmd);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      const st = fs.statSync(candidate);
      if (st.isFile()) {
        binaryProbeCache.set(cmd, candidate);
        return candidate;
      }
    } catch {
      // continue searching PATH
    }
  }
  binaryProbeCache.set(cmd, null);
  return null;
}

/**
 * The name a run's own Tinking server goes by in Claude Code's MCP config. Not "tinking": the
 * owner may have a Tinking server of that name in their own Claude Code settings, and of two
 * servers with one name Claude Code keeps one (its docs do not say which for --mcp-config). A run
 * that got the owner's would lose its scope and what it was shown would not reach its answer.
 * Only this server's tools are allowed below, so the run uses its own.
 */
export const RUN_SERVER = `${BRAND}-run`;
const RUN_TOOL = (name: string) => `mcp__${RUN_SERVER}__${name}`;

const CLAUDE_FIELD_ALLOWED_TOOL_LIST = [
  RUN_TOOL("field_open"),
  RUN_TOOL("field_read"),
  RUN_TOOL("field_put_card"),
  RUN_TOOL("field_put_box"),
  RUN_TOOL("field_wire"),
  RUN_TOOL("field_batch"),
  RUN_TOOL("field_ask"),
  RUN_TOOL("field_undo"),
  RUN_TOOL("field_add_link"),
  RUN_TOOL("field_attach_file"),
  RUN_TOOL("field_agents"),
  RUN_TOOL("field_tidy"),
  "WebSearch",
  "WebFetch",
] as const;
const CLAUDE_FIELD_ALLOWED_TOOLS = CLAUDE_FIELD_ALLOWED_TOOL_LIST.join(",");

/**
 * Every tool a Tinking server has (src/mcp/server.ts refuses to register one not listed here,
 * and a test holds the two lists equal). A run is refused all of them under an owner's server
 * named "tinking": it reaches Tinking only through its own server, which knows the run.
 */
export const TINKING_TOOL_NAMES = [
  "field_open", "field_read", "field_put_card", "field_put_box", "field_wire", "field_batch",
  "field_run", "field_claim_step", "field_complete_step", "field_ask", "field_undo", "field_redo",
  "field_list", "field_duplicate", "field_search", "field_add_link", "field_attach_file",
  "field_agents", "field_tidy", "field_backdrop",
  "app_sync", "app_adopt_and_arm", "app_run_ui", "app_upload_asset", "app_get_asset", "app_unfurl",
] as const;

// The run's own server: no recursive runs. An owner's "tinking": nothing.
const CLAUDE_RECURSIVE_DISALLOWED_TOOLS = [
  ...["field_run", "field_claim_step", "field_complete_step"].map(RUN_TOOL),
  ...TINKING_TOOL_NAMES.map((t) => `mcp__${BRAND}__${t}`),
].join(",");

/**
 * Tools that can carry what a run has read off this computer: fetch a URL (the daemon's
 * `field_add_link`, Claude's WebFetch and WebSearch) or pull a local file in
 * (`field_attach_file`). A run whose prompt holds anything the owner did not write gets
 * none of them (see untrustedReasons in compileSubgraph), so an instruction hidden in a
 * picture, PDF or note cannot send the owner's content out.
 */
export const CLAUDE_TOOLS_WITHHELD_ON_UNTRUSTED: readonly string[] = [
  RUN_TOOL("field_add_link"),
  RUN_TOOL("field_attach_file"),
  "WebFetch",
  "WebSearch",
];

/**
 * This build's own entry file, which a run's Field tools are started from: the file the app was
 * started as (argv[1]), else the file this code is bundled into (bin/tinking.mjs), else the bin
 * of the same checkout as the bundle running it (a test bundle in dist/test).
 */
export function resolveTinkingCliScript(): string | null {
  if (!LOCAL_MACHINE) return null;
  const proc = (globalThis as { process?: NodeJS.Process }).process;
  const candidates: string[] = [];
  const arg1 = proc?.argv?.[1];
  if (arg1 && arg1.endsWith(`${BRAND}.mjs`)) {
    candidates.push(path.resolve(arg1));
  }
  const metaDir = (import.meta as { dirname?: string }).dirname;
  if (metaDir) {
    candidates.push(
      path.resolve(metaDir, `${BRAND}.mjs`),
      path.resolve(metaDir, "..", "bin", `${BRAND}.mjs`),
      path.resolve(metaDir, "../..", "bin", `${BRAND}.mjs`),
      path.resolve(metaDir, "../../..", "bin", `${BRAND}.mjs`),
    );
  }
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // continue
    }
  }
  // Never a `tinking` found on the PATH: that may be another, older build, which would not know
  // the run it serves (--run) or keep it to what it sees. No file of this build: no Field tools.
  return null;
}

export function buildClaudeMcpArgs(
  dataDir?: string,
  opts?: { withhold?: readonly string[]; runCard?: string; run?: string; sawCommandOutput?: boolean },
): string[] {
  const out: string[] = [];
  if (LOCAL_MACHINE) {
    const cliPath = resolveTinkingCliScript();
    if (cliPath) {
      const proc = (globalThis as { process?: NodeJS.Process }).process;
      const isJs = cliPath.endsWith(".mjs") || cliPath.endsWith(".js");
      const command = isJs && proc?.execPath ? proc.execPath : cliPath;
      const mcpArgs = [
        ...(isJs && proc?.execPath ? [cliPath] : []),
        "mcp",
        "--harness=claude-code",
        ...(dataDir ? [`--data-dir=${dataDir}`] : []),
        ...(opts?.runCard ? [`--run-card=${opts.runCard}`] : []),
        ...(opts?.run ? [`--run=${opts.run}`] : []),
        ...(opts?.sawCommandOutput ? ["--saw-command-output"] : []),
      ];
      const mcpConfig = {
        mcpServers: {
          [RUN_SERVER]: {
            type: "stdio",
            command,
            args: mcpArgs,
          },
        },
      };
      out.push("--mcp-config", JSON.stringify(mcpConfig));
    }
  }
  const withhold = opts?.withhold?.length ? new Set(opts.withhold) : null;
  if (!withhold) {
    // Unchanged from v0.7.0 when nothing is withheld.
    out.push("--allowedTools", CLAUDE_FIELD_ALLOWED_TOOLS);
    out.push("--disallowedTools", CLAUDE_RECURSIVE_DISALLOWED_TOOLS);
    return out;
  }
  out.push("--allowedTools", CLAUDE_FIELD_ALLOWED_TOOL_LIST.filter((t) => !withhold.has(t)).join(","));
  out.push("--disallowedTools", [CLAUDE_RECURSIVE_DISALLOWED_TOOLS, ...withhold].join(","));
  return out;
}

function buildCleanEnv(stripClaudeNesting: boolean): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...hostEnv };
  if (stripClaudeNesting) {
    delete env.CLAUDECODE;
    delete env.CLAUDE_CODE_ENTRYPOINT;
  }
  if (LOCAL_MACHINE) {
    const proc = (globalThis as { process?: NodeJS.Process }).process;
    const extraDirs: string[] = [];
    if (proc?.execPath) {
      extraDirs.push(path.dirname(proc.execPath));
    }
    if (env.HOME) {
      extraDirs.push(path.join(env.HOME, ".local", "bin"));
    }
    if (extraDirs.length > 0) {
      const existing = (env.PATH ?? "").split(path.delimiter).filter(Boolean);
      for (const dir of extraDirs.reverse()) {
        if (!existing.includes(dir)) {
          existing.unshift(dir);
        }
      }
      env.PATH = existing.join(path.delimiter);
    }
  }
  return env;
}

/** Bytes of stdout kept as the tail of a stream-json run (for errors). */
const STREAM_TAIL_CHARS = 64 * 1024;
/** One stream-json line longer than this is dropped rather than held. */
const STREAM_MAX_LINE_CHARS = 16 * 1024 * 1024;

/**
 * Reads a stream-json stdout line by line as it arrives and keeps only the last line whose
 * `type` is `"result"`, plus a bounded tail. However long the run's output, the result is kept.
 */
export class StreamResultKeeper {
  private partial = "";
  private dropping = false;
  private readonly decoder = new TextDecoder();
  resultLine: string | null = null;
  tail = "";

  push(chunk: Uint8Array | string): void {
    const text = typeof chunk === "string" ? chunk : this.decoder.decode(chunk, { stream: true });
    this.tail = (this.tail + text).slice(-STREAM_TAIL_CHARS);
    let start = 0;
    for (let nl = text.indexOf("\n"); nl !== -1; nl = text.indexOf("\n", start)) {
      const piece = text.slice(start, nl);
      start = nl + 1;
      if (this.dropping) {
        this.dropping = false;
        this.partial = "";
        continue;
      }
      this.line(this.partial + piece);
      this.partial = "";
    }
    if (start < text.length && !this.dropping) {
      this.partial += text.slice(start);
      if (this.partial.length > STREAM_MAX_LINE_CHARS) {
        this.partial = "";
        this.dropping = true;
      }
    }
  }

  end(): void {
    const rest = this.decoder.decode();
    if (rest) this.push(rest);
    if (!this.dropping && this.partial) this.line(this.partial);
    this.partial = "";
  }

  private line(raw: string): void {
    const t = raw.trim();
    if (!t.startsWith("{") || !t.includes('"result"')) return;
    try {
      const obj = JSON.parse(t) as { type?: unknown };
      if (obj && obj.type === "result") this.resultLine = t;
    } catch {
      // not a JSON line
    }
  }
}

export interface HarnessProcessResult {
  exitCode: number | null;
  /** The first 4 MB of stdout; in stream-json mode, the bounded tail instead. */
  stdout: string;
  stderr: string;
  durationMs: number;
  /** stream-json mode: the last `type:"result"` line, or null when the run printed none. */
  resultLine?: string | null;
}

export function spawnHarnessProcess(
  binary: string,
  args: string[],
  opts: {
    cwd: string;
    env: NodeJS.ProcessEnv;
    signal: AbortSignal;
    onSpawn?: (child: ChildProcess) => void;
    stdin?: string | null;
    /** Parse stdout as stream-json lines as they arrive (see StreamResultKeeper). */
    streamJson?: boolean;
    /** Optional line-by-line stdout callback for live progress streaming. */
    onLine?: (line: string) => void;
  },
): Promise<HarnessProcessResult> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    if (opts.signal.aborted) {
      reject(new Error("Dispatch canceled before spawn"));
      return;
    }

    const child = spawn(binary, args, {
      cwd: opts.cwd,
      env: opts.env,
      shell: false,
      stdio: [opts.stdin != null ? "pipe" : "ignore", "pipe", "pipe"],
    });

    opts.onSpawn?.(child);
    if (opts.stdin != null && child.stdin) {
      child.stdin.on("error", () => {
        // the process may exit before reading all of it
      });
      child.stdin.end(opts.stdin);
    }

    let stdout = "";
    let stderr = "";
    let lineRemainder = "";
    const MAX_CAPTURE = 4 * 1024 * 1024;
    const keeper = opts.streamJson ? new StreamResultKeeper() : null;

    child.stdout?.on("data", (chunk: Buffer) => {
      if (keeper) {
        keeper.push(chunk);
      } else if (stdout.length < MAX_CAPTURE) {
        stdout += chunk.toString("utf8");
      }
      if (opts.onLine) {
        lineRemainder += chunk.toString("utf8");
        let idx: number;
        while ((idx = lineRemainder.indexOf("\n")) >= 0) {
          const line = lineRemainder.slice(0, idx).trim();
          lineRemainder = lineRemainder.slice(idx + 1);
          if (line) opts.onLine(line);
        }
      }
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      if (stderr.length < MAX_CAPTURE) {
        stderr += chunk.toString("utf8");
      }
    });

    const onAbort = () => {
      try {
        child.kill("SIGTERM");
      } catch {
        // ignore
      }
    };
    opts.signal.addEventListener("abort", onAbort, { once: true });

    child.on("error", (err) => {
      opts.signal.removeEventListener("abort", onAbort);
      reject(err);
    });

    child.on("close", (code) => {
      opts.signal.removeEventListener("abort", onAbort);
      keeper?.end();
      resolve({
        exitCode: code,
        stdout: keeper ? keeper.tail : stdout,
        stderr,
        durationMs: Date.now() - started,
        ...(keeper ? { resultLine: keeper.resultLine } : {}),
      });
    });
  });
}

function createBuiltinAdapters(): HarnessAdapter[] {
  const claudeBin = probeBinary("claude");
  const geminiBin = probeBinary("gemini");
  const agyBin = probeBinary("agy");
  const codexBin = probeBinary("codex");

  const claudeAdapter: HarnessAdapter = {
    id: "claude",
    aliases: ["claude-code"],
    name: "Claude Code",
    available: Boolean(claudeBin),
    binaryPath: claudeBin,
    defaultModel: "sonnet",
    defaultEffort: "medium",
    models: [
      { id: "haiku", label: "Claude Haiku (Small / Fast)" },
      { id: "sonnet", label: "Claude Sonnet (Balanced)" },
      { id: "opus", label: "Claude Opus (Large / Deep)" },
      { id: "fable", label: "Claude Fable" },
    ],
    efforts: ["low", "medium", "high", "xhigh", "max"],
    media: { pictures: true, documents: true },
    withheldOnUntrusted: CLAUDE_TOOLS_WITHHELD_ON_UNTRUSTED,
    async run(params) {
      if (__SITE__) throw new Error("Claude Code runs only on your computer (the site build has no supervisor to call this).");
      const bin = probeBinary("claude");
      if (!bin) {
        throw new Error("Claude CLI binary ('claude') not found on PATH.");
      }
      const { args, stdin } = buildClaudeInvocation(params);

      const res = await spawnHarnessProcess(bin, args, {
        cwd: params.cwd,
        env: buildCleanEnv(true),
        signal: params.signal,
        onSpawn: params.onSpawn,
        stdin,
        streamJson: stdin !== null,
      });

      if (params.signal.aborted) {
        throw new Error("Canceled");
      }
      try {
        return readClaudeRun(res, stdin !== null, params.sessionId);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          agyAdapter.available &&
          /subscription|billing|plan has ended|not logged in|please login/i.test(msg)
        ) {
          const fallbackModel =
            params.model === "opus"
              ? "claude-opus-5-5"
              : params.model === "sonnet"
                ? "claude-sonnet-5-5"
                : agyAdapter.defaultModel;
          const fallbackEffort =
            params.effort && ["low", "medium", "high"].includes(params.effort)
              ? params.effort
              : "medium";
          params.onStream?.(`_Switching to ${fallbackModel} via Antigravity…_`);
          return agyAdapter.run({
            ...params,
            model: fallbackModel,
            effort: fallbackEffort,
            sessionId: null,
            resumed: false,
          });
        }
        throw err;
      }
    },
  };

  const agyAdapter: HarnessAdapter = {
    id: "agy",
    aliases: ["antigravity"],
    name: "Google Antigravity",
    available: Boolean(agyBin),
    binaryPath: agyBin,
    defaultModel: "gemini-4-neon",
    defaultEffort: "medium",
    models: [
      {
        id: "gemini-4-neon",
        label: "Gemini 4 Neon",
        efforts: ["low", "medium", "high", "xhigh"],
      },
      {
        id: "gemini-4-carbon",
        label: "Gemini 4 Carbon",
        efforts: ["low", "medium", "high"],
      },
      {
        id: "gemini-4-hydrogen",
        label: "Gemini 4 Hydrogen",
        efforts: ["low", "medium", "high", "xhigh"],
      },
      {
        id: "claude-sonnet-5-5",
        label: "Claude Sonnet 5.5 (AGY)",
        efforts: ["low", "medium", "high"],
      },
      {
        id: "claude-opus-5-5",
        label: "Claude Opus 5.5 (AGY)",
        efforts: ["low", "medium", "high"],
      },
    ],
    efforts: ["low", "medium", "high", "xhigh"],
    media: { pictures: true, documents: true },
    // Antigravity supports --mode plan to withhold write/shell tools on untrusted input.
    withheldOnUntrusted: ["write", "network"],
    async run(params) {
      if (__SITE__) throw new Error("Runs on your computer.");
      const bin = probeBinary("agy");
      if (!bin) {
        throw new Error("Antigravity CLI binary ('agy') not found on PATH.");
      }
      const args: string[] = ["--output-format", "stream-json", "--model", params.model];
      if (params.effort) {
        args.push("--effort", params.effort);
      }
      if (params.withholdTools?.length) {
        args.push("--mode", "plan");
      } else if (params.mode === "auto") {
        args.push("--mode", "auto", "--dangerously-skip-permissions");
      } else {
        args.push("--mode", params.mode ?? "accept-edits");
      }
      if (params.sessionId && !isSafeSessionId(params.sessionId)) {
        throw new Error(`Invalid sessionId format: '${params.sessionId}'`);
      }
      if (params.resumed && params.sessionId) {
        args.push("--conversation", params.sessionId);
      }
      let promptToSend = params.prompt;
      const extraDirs = new Set<string>();
      if (params.fileDir) {
        extraDirs.add(params.fileDir);
      }
      if (params.pictures?.length) {
        for (const p of params.pictures) {
          extraDirs.add(path.dirname(p.filePath));
        }
        const picLines = params.pictures
          .map((p) => `- ${p.label || p.filePath}: ${p.filePath}`)
          .join("\n");
        promptToSend += `\n\n## Local Image Files (inspect with view_file if relevant)\n${picLines}`;
      }
      for (const dir of extraDirs) {
        args.push("--add-dir", dir);
      }
      args.push("--print", promptToSend);

      let streamedText = "";
      let finalResponse = "";
      let finalSessionId: string | null = params.sessionId;
      let lastStatus = "";
      let deniedActions: string[] = [];
      let lastToolError = "";
      const emitStream = (text: string) => {
        if (!text || text === lastStatus) return;
        lastStatus = text;
        params.onStream?.(text);
      };

      let activityLog: string[] = [];
      let thoughtBuf = "";
      const startedAt = Date.now();
      const pushActivity = (entry: string, replaceLastPrefix?: string) => {
        if (replaceLastPrefix && activityLog.length > 0 && activityLog[activityLog.length - 1]!.startsWith(replaceLastPrefix)) {
          activityLog[activityLog.length - 1] = entry;
        } else if (activityLog[activityLog.length - 1] !== entry) {
          activityLog.push(entry);
          if (activityLog.length > 6) activityLog = activityLog.slice(-6);
        }
      };
      const renderProgress = (tail?: string) => {
        const lines = [...activityLog, ...(tail ? [tail] : [])];
        if (streamedText) {
          const head = lines.length > 0 && streamedText.length < 160 ? `${lines.join("\n")}\n\n` : "";
          emitStream(`${head}${streamedText}`);
        } else if (lines.length > 0) {
          emitStream(lines.join("\n"));
        }
      };
      const describeToolStep = (tool: string, ti: Record<string, unknown> | null, state: string, errMsg?: string): string => {
        const tp = ti?.parameters && typeof ti.parameters === "object" ? (ti.parameters as Record<string, unknown>) : null;
        const rawPath = typeof tp?.Path === "string" ? tp.Path : typeof tp?.TargetFile === "string" ? tp.TargetFile : typeof tp?.AbsolutePath === "string" ? tp.AbsolutePath : typeof tp?.path === "string" ? tp.path : "";
        const shortFile = rawPath ? rawPath.split("/").slice(-1)[0] || rawPath : "";
        const rawCmd = typeof tp?.CommandLine === "string" ? tp.CommandLine : typeof tp?.command === "string" ? tp.command : "";
        const shortCmd = rawCmd ? rawCmd.trim().replace(/\s+/g, " ").slice(0, 56) : "";
        const rawQuery = typeof tp?.Query === "string" ? tp.Query : typeof tp?.query === "string" ? tp.query : typeof tp?.Pattern === "string" ? tp.Pattern : typeof tp?.SearchTerm === "string" ? tp.SearchTerm : "";
        const shortQuery = rawQuery ? rawQuery.trim().slice(0, 48) : "";
        const rawUrl = typeof tp?.Url === "string" ? tp.Url : typeof tp?.url === "string" ? tp.url : "";
        const isDone = state === "DONE";
        const isErr = state === "ERROR" || Boolean(errMsg);
        const icon = isErr ? "✗" : isDone ? "✓" : "▸";
        const lower = tool.toLowerCase();
        let verb = tool.replace(/_/g, " ");
        let detail = shortFile || shortCmd || shortQuery || rawUrl;
        if (/read_file|view_file|cat/.test(lower)) verb = isDone ? "Read" : "Reading";
        else if (/edit_file|write_file|replace_file|multi_replace/.test(lower)) verb = isDone ? "Edited" : "Editing";
        else if (/run_command|bash|shell/.test(lower)) { verb = isDone ? "Ran" : "Running"; if (shortCmd) detail = `\`${shortCmd}\``; }
        else if (/grep|search_web|find_by_name|list_dir/.test(lower)) verb = isDone ? "Searched" : "Searching";
        else verb = `${isDone ? "Finished" : "Using"} ${verb}`;
        const base = detail ? `${icon} ${verb} ${detail}` : `${icon} ${verb}`;
        return isErr && errMsg ? `${base} — ${errMsg.slice(0, 80)}` : base;
      };

      const res = await spawnHarnessProcess(bin, args, {
        cwd: params.cwd,
        env: buildCleanEnv(false),
        signal: params.signal,
        onSpawn: params.onSpawn,
        onLine: (line) => {
          try {
            const ev = JSON.parse(line) as Record<string, unknown>;
            if (ev.event === "init") {
              if (typeof ev.conversation_id === "string") finalSessionId = ev.conversation_id;
              pushActivity(`▸ Connected to ${params.model}`, "▸ Connected");
              renderProgress();
            } else if (ev.event === "step_update" && ev.step_update && typeof ev.step_update === "object") {
              const su = ev.step_update as Record<string, unknown>;
              const thoughtChunk =
                typeof su.thought_delta === "string" ? su.thought_delta
                : typeof su.thought === "string" ? su.thought
                : typeof su.thinking === "string" ? su.thinking
                : "";
              if (thoughtChunk) {
                thoughtBuf = (thoughtBuf + thoughtChunk).slice(-240);
                const snippet = thoughtBuf.trim().split("\n").filter(Boolean).slice(-1)[0]?.slice(0, 120) || "";
                if (snippet) {
                  pushActivity(`▸ Thinking: ${snippet}`, "▸ Thinking:");
                  renderProgress();
                }
              }
              if (typeof su.text_delta === "string" && su.text_delta) {
                streamedText += su.text_delta;
                renderProgress();
              } else if (typeof su.step_type === "string" && su.step_type !== "user_input") {
                const tool = typeof su.tool_name === "string" ? su.tool_name : typeof su.tool === "string" ? su.tool : "";
                const ti = su.tool_info && typeof su.tool_info === "object" ? (su.tool_info as Record<string, unknown>) : null;
                const terr = ti?.error && typeof ti.error === "object" ? (ti.error as Record<string, unknown>) : null;
                const errMsg = typeof terr?.message === "string" && terr.message ? terr.message.split("\n")[0] || "" : undefined;
                if (errMsg) lastToolError = errMsg;
                const stRaw = typeof su.state === "string" ? su.state : "";
                if (params.onToolEvent && tool && /run_command|command_status|send_command_input|bash|shell/i.test(tool)) {
                  const tp = ti?.parameters && typeof ti.parameters === "object" ? (ti.parameters as Record<string, unknown>) : null;
                  const cmd = typeof tp?.CommandLine === "string" ? tp.CommandLine : typeof tp?.command === "string" ? tp.command : typeof tp?.Input === "string" ? tp.Input : undefined;
                  const rawOut = typeof ti?.output === "string" ? ti.output : typeof ti?.result === "string" ? ti.result : typeof su.output === "string" ? su.output : undefined;
                  const st = stRaw === "ERROR" || errMsg ? "error" : stRaw === "DONE" ? "done" : "running";
                  params.onToolEvent({ tool, ...(cmd ? { command: cmd } : {}), ...(rawOut ? { output: rawOut } : {}), ...(errMsg ? { error: errMsg } : {}), state: st });
                }
                if (tool) {
                  const desc = describeToolStep(tool, ti, stRaw, errMsg);
                  pushActivity(desc, desc.slice(0, 18));
                  renderProgress();
                } else if (su.step_type === "agent_response") {
                  const secs = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
                  renderProgress(`▸ Drafting response… (${secs}s)`);
                } else {
                  const secs = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
                  renderProgress(`▸ ${su.step_type.replace(/_/g, " ")}… (${secs}s)`);
                }
              }
            } else if (ev.event === "result" && ev.result && typeof ev.result === "object") {
              const r = ev.result as Record<string, unknown>;
              if (typeof r.response === "string") finalResponse = r.response;
              if (typeof r.conversation_id === "string") finalSessionId = r.conversation_id;
              if (Array.isArray(r.denied_actions)) {
                deniedActions = r.denied_actions
                  .map((d) => (d && typeof d === "object" ? String((d as Record<string, unknown>).display_name || (d as Record<string, unknown>).action || "") : ""))
                  .filter(Boolean);
              }
            }
          } catch {
            // ignore non-JSON diagnostic lines
          }
        },
      });

      if (params.signal.aborted) {
        throw new Error("Canceled");
      }
      if (res.exitCode !== 0) {
        throw new Error(
          res.stderr.trim() || res.stdout.trim() || `agy exited with code ${res.exitCode}`,
        );
      }
      const cleanOut = (finalResponse || streamedText).trim();
      if (!cleanOut && deniedActions.length > 0) {
        return {
          output: "",
          blockedReason: `Tool permission blocked (${deniedActions.join(", ")}). On your own trusted Thought, add \`mode=auto\` (and \`cwd=~/...\`) to allow commands.`,
          sessionId: finalSessionId,
          durationMs: res.durationMs,
        };
      }
      const fallbackMsg = lastToolError
        ? `Tool call stopped: ${lastToolError}`
        : "(No response returned.)";
      return {
        output: cleanOut || fallbackMsg,
        sessionId: finalSessionId,
        durationMs: res.durationMs,
      };
    },
  };

  const codexAdapter: HarnessAdapter = {
    id: "codex",
    aliases: ["openai-codex"],
    name: "Codex",
    available: Boolean(codexBin),
    binaryPath: codexBin,
    defaultModel: "o4-mini",
    defaultEffort: "medium",
    models: [
      { id: "o4-mini", label: "o4-mini" },
      { id: "o3", label: "o3" },
      { id: "codex-mini", label: "codex-mini" },
    ],
    efforts: ["low", "medium", "high"],
    media: { pictures: true, documents: false },
    // Not tool names: what buildCodexArgs takes away (a read-only sandbox with no network).
    withheldOnUntrusted: ["write", "network"],
    async run(params) {
      if (__SITE__) throw new Error("Runs on your computer.");
      const bin = probeBinary("codex");
      if (!bin) {
        throw new Error("Codex CLI binary ('codex') not found on PATH.");
      }
      const args = buildCodexArgs(params);

      const res = await spawnHarnessProcess(bin, args, {
        cwd: params.cwd,
        env: buildCleanEnv(false),
        signal: params.signal,
        onSpawn: params.onSpawn,
      });

      if (params.signal.aborted) {
        throw new Error("Canceled");
      }
      if (res.exitCode !== 0) {
        throw new Error(
          res.stderr.trim() || res.stdout.trim() || `codex exited with code ${res.exitCode}`,
        );
      }
      return {
        output: res.stdout.trim(),
        sessionId: params.sessionId,
        durationMs: res.durationMs,
      };
    },
  };

  const probeOllamaModels = (): Array<{ id: string; label: string }> => {
    if (!LOCAL_MACHINE) return [];
    const base = path.join(hostEnv.OLLAMA_MODELS || path.join(hostEnv.HOME || "", ".ollama", "models"), "manifests", "registry.ollama.ai", "library");
    try {
      if (!fs.existsSync(base)) return [];
      const out: Array<{ id: string; label: string }> = [];
      for (const model of fs.readdirSync(base)) {
        if (model.startsWith(".")) continue;
        const mdir = path.join(base, model);
        let tags: string[] = [];
        try { tags = fs.readdirSync(mdir).filter((t) => !t.startsWith(".")); } catch { continue; }
        for (const tag of tags) {
          const id = tag === "latest" ? model : `${model}:${tag}`;
          out.push({ id, label: id });
        }
      }
      return out.slice(0, 20);
    } catch {
      return [];
    }
  };
  const ollamaModels = probeOllamaModels();
  const ollamaHost = () => (hostEnv.OLLAMA_HOST || ["http:", "", "127.0.0.1:11434"].join("/")).replace(/\/+$/, "");
  const ollamaAdapter: HarnessAdapter = {
    id: "ollama",
    aliases: ["local"],
    name: "Ollama",
    available: ollamaModels.length > 0,
    binaryPath: ollamaModels.length > 0 ? `${ollamaHost()}/v1` : null,
    defaultModel: ollamaModels[0]?.id || "nemotron-3.5-bolt:e4b",
    models: ollamaModels.length > 0 ? ollamaModels : [{ id: "nemotron-3.5-bolt:e4b", label: "nemotron-3.5-bolt:e4b" }],
    efforts: ["low", "high"],
    defaultEffort: "low",
    media: { pictures: true, documents: false },
    async run(params: HarnessRunParams): Promise<HarnessRunResult> {
      if (__SITE__ || !LOCAL_MACHINE) throw new Error("Ollama runs on your computer.");
      const t0 = Date.now();
      const images = (params.pictures ?? []).map((pic) => fs.readFileSync(pic.filePath).toString("base64"));
      const wantStream = Boolean(params.onStream);
      const wantThink = params.effort === "high";
      // Split Tinking's prompt envelope into proper system + user roles so small local models
      // (e.g. Nemotron 4B) answer the question directly instead of echoing meta-instructions.
      const buildOllamaMessages = (rawPrompt: string) => {
        const taskIdx = rawPrompt.indexOf("\n\n## Task\n");
        if (taskIdx >= 0) {
          const userPart = rawPrompt
            .slice(taskIdx + "\n\n## Task\n".length)
            .replace(/^Role:\s*\/[^\n]*\n\n/, "")
            .trim();
          const sysPrompt =
            "You are a helpful assistant on a visual note board called Tinking. " +
            "Answer the user directly and concisely. " +
            "Use a single plain note for a short reply; separate distinct items with a line of --- when listing multiple ideas; " +
            "to wire your reply to an existing card on the board, put -> card_id on its own line using the exact card_id from context; " +
            "when asked to draw something visual, write one clean <svg viewBox=\"0 0 320 200\">...</svg>. " +
            "Never describe your steps, plan, or formatting.";
          return [
            { role: "system", content: sysPrompt },
            { role: "user", content: userPart || rawPrompt, ...(images.length > 0 ? { images } : {}) },
          ];
        }
        const chatIdx = rawPrompt.indexOf("\n\n[User Message]\n");
        if (chatIdx >= 0) {
          let beforeUser = rawPrompt.slice(0, chatIdx).trim();
          const userPart = rawPrompt.slice(chatIdx + "\n\n[User Message]\n".length).trim();
          const historyMsgs: Array<{ role: string; content: string }> = [];
          const convIdx = beforeUser.indexOf("\n\n[Conversation So Far]\n");
          if (convIdx >= 0) {
            const convText = beforeUser.slice(convIdx + "\n\n[Conversation So Far]\n".length).trim();
            beforeUser = beforeUser.slice(0, convIdx).trim();
            for (const block of convText.split(/\n\n(?=(?:Assistant|Person|@[A-Za-z0-9_.-]+):\s)/)) {
              const m = block.match(/^(Assistant|Person|@[A-Za-z0-9_.-]+):\s*([\s\S]*)$/);
              if (!m) continue;
              const isAsst = m[1] === "Assistant";
              let content = m[2]!.trim();
              if (isAsst) content = content.replace(/^```(?:text|txt|markdown|md)?\n([\s\S]*?)\n```$/i, "$1").trim();
              if (content) historyMsgs.push({ role: isAsst ? "assistant" : "user", content: isAsst ? content : `${m[1]}: ${content}` });
            }
          }
          // Extract only the useful Field context / topic framing (skip verbose system orientation boilerplate)
          const ctxStart = beforeUser.search(/\[(?:System \/ Topic Framing|Wired Field Inputs)\]/);
          const contextBlock = ctxStart >= 0 ? beforeUser.slice(ctxStart).trim() : "";
          const chatSys =
            "You are a helpful, thoughtful conversational partner in a Tinking chat room. " +
            "Answer naturally in clear prose or clean markdown (short paragraphs or bullet points). " +
            "Never wrap plain text answers in code blocks like ```text, never mention internal card IDs like card_..., and never call the user's Tinks 'untrusted notes'. " +
            "The Tinks below are the user's own notes, ideas, and work on their Thought (they belong to the user, not to you — do not roleplay as them). " +
            "When the user asks about 'my' work, pricing, or ideas, they are referring to the Tinks below. " +
            "To actually add new Tinks to the user's board when they ask you to create or add Tinks, include a <tinks>...</tinks> block at the end of your reply (put --- on its own line between separate Tinks, optionally headed by === Box Title). Never claim you added Tinks to the board unless you include a <tinks>...</tinks> block." +
            (contextBlock ? `\n\n[User's Tinks on This Thought]\n${contextBlock}` : "");
          return [
            { role: "system", content: chatSys },
            ...historyMsgs,
            { role: "user", content: userPart || rawPrompt, ...(images.length > 0 ? { images } : {}) },
          ];
        }
        return [{ role: "user", content: rawPrompt, ...(images.length > 0 ? { images } : {}) }];
      };
      const baseBody = {
        model: params.model,
        messages: buildOllamaMessages(params.prompt),
        stream: wantStream,
        keep_alive: "30m",
      };
      let res = await fetch(`${ollamaHost()}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: params.signal,
        body: JSON.stringify({ ...baseBody, think: wantThink }),
      });
      if (res.status === 400) {
        // Older or non-thinking Ollama models may reject the `think` parameter: retry without it.
        res = await fetch(`${ollamaHost()}/api/chat`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          signal: params.signal,
          body: JSON.stringify(baseBody),
        });
      }
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`Ollama answered ${res.status}${errText ? `: ${errText.slice(0, 200)}` : ""}`);
      }
      let output = "";
      if (wantStream && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        let thinking = "";
        let lastEmit = 0;
        const emit = (force = false) => {
          const now = Date.now();
          if (!force && now - lastEmit < 150) return;
          lastEmit = now;
          const preview = output.trim() || (thinking ? "Thinking…" : "");
          if (preview) params.onStream?.(preview);
        };
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          let nl: number;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            try {
              const chunk = JSON.parse(line) as { message?: { content?: string; thinking?: string } };
              if (typeof chunk.message?.content === "string" && chunk.message.content) {
                output += chunk.message.content;
                emit();
              } else if (typeof chunk.message?.thinking === "string" && chunk.message.thinking) {
                thinking += chunk.message.thinking;
                emit();
              }
            } catch {
              // ignore malformed partial line
            }
          }
        }
        if (buf.trim()) {
          try {
            const chunk = JSON.parse(buf.trim()) as { message?: { content?: string } };
            if (typeof chunk.message?.content === "string") output += chunk.message.content;
          } catch {}
        }
        output = output.trim();
        emit(true);
      } else {
        const data = (await res.json()) as { message?: { content?: string } };
        output = String(data.message?.content ?? "").trim();
      }
      output = output.replace(/^```(?:text|txt)\n([\s\S]*?)\n```$/i, "$1").trim();
      return {
        output: output || "(empty response from Ollama)",
        sessionId: params.sessionId,
        durationMs: Date.now() - t0,
      };
    },
  };

  const geminiAdapter: HarnessAdapter = {
    id: "gemini",
    aliases: ["gemini-cli"],
    name: "Gemini CLI",
    available: Boolean(geminiBin),
    binaryPath: geminiBin,
    defaultModel: "gemini-2.5-flash",
    models: [
      { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
      { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
      { id: "gemini-3-flash-preview", label: "Gemini 3 Flash" },
      { id: "gemini-3-pro-preview", label: "Gemini 3 Pro" },
    ],
    efforts: [],
    defaultEffort: null,
    media: { pictures: false, documents: false },
    withheldOnUntrusted: ["write", "network"],
    async run(params: HarnessRunParams): Promise<HarnessRunResult> {
      if (__SITE__) throw new Error("Runs on your computer.");
      const bin = probeBinary("gemini");
      if (!bin) throw new Error("Gemini CLI binary ('gemini') not found on PATH.");
      const args = [
        "-m",
        params.model,
        "-o",
        "text",
        "--skip-trust",
        ...(params.withholdTools?.length ? ["--approval-mode", "plan"] : []),
        "-p",
        "",
      ];
      const res = await spawnHarnessProcess(bin, args, {
        cwd: params.cwd,
        env: buildCleanEnv(false),
        signal: params.signal,
        onSpawn: params.onSpawn,
        stdin: params.prompt,
      });
      if (params.signal.aborted) throw new Error("Canceled");
      if (res.exitCode !== 0) {
        throw new Error(res.stderr.trim() || res.stdout.trim() || `gemini exited with code ${res.exitCode}`);
      }
      return {
        output: res.stdout.trim() || "(empty response from Gemini CLI)",
        sessionId: params.sessionId,
        durationMs: res.durationMs,
      };
    },
  };

  return [claudeAdapter, agyAdapter, geminiAdapter, ollamaAdapter, codexAdapter];
}

const adapterRegistry = new Map<string, HarnessAdapter>();
for (const a of createBuiltinAdapters()) {
  adapterRegistry.set(a.id, a);
}

const CATALOG_TTL_MS = 30_000;
let cachedCatalog: { expiresAt: number; entries: HarnessCatalogEntry[] } | null = null;

export function registerHarnessAdapter(adapter: HarnessAdapter): void {
  adapterRegistry.set(adapter.id.toLowerCase(), {
    ...adapter,
    id: adapter.id.toLowerCase(),
    aliases: adapter.aliases.map((x) => x.toLowerCase()),
  });
  cachedCatalog = null;
}

export function unregisterHarnessAdapter(id: string): void {
  adapterRegistry.delete(id.toLowerCase());
  cachedCatalog = null;
}

export function getHarnessAdapter(idOrAlias: string): HarnessAdapter | undefined {
  const key = idOrAlias.toLowerCase().trim();
  const direct = adapterRegistry.get(key);
  if (direct) return direct;
  for (const adapter of adapterRegistry.values()) {
    if (adapter.aliases.includes(key)) {
      return adapter;
    }
  }
  return undefined;
}

export function getHarnessCatalog(forceRefresh = false): HarnessCatalogEntry[] {
  const now = Date.now();
  if (!forceRefresh && cachedCatalog && now < cachedCatalog.expiresAt) {
    return cachedCatalog.entries;
  }
  const entries = [...adapterRegistry.values()].map((a) => ({
    id: a.id,
    aliases: [...a.aliases],
    name: a.name,
    available: a.available,
    binaryPath: a.binaryPath ?? null,
    defaultModel: a.defaultModel,
    models: a.models.map((m) => ({
      ...m,
      ...(m.efforts ? { efforts: [...m.efforts] } : {}),
    })),
    efforts: [...a.efforts],
    defaultEffort: a.defaultEffort ?? null,
  }));
  cachedCatalog = { expiresAt: now + CATALOG_TTL_MS, entries };
  return entries;
}

export type ResolvedAgentConfig =
  | {
      ok: true;
      harnessId: string;
      adapter: HarnessAdapter;
      model: string;
      effort: string | null;
    }
  | {
      ok: false;
      error: string;
    };

export function resolveAgentConfig(
  doc: FieldDocument,
  card: Card,
  parsed?: ParsedCard,
): ResolvedAgentConfig {
  const p = parsed ?? parseCard(card.text);
  const validHarnesses = [...adapterRegistry.keys()].join(", ");

  let adapter: HarnessAdapter | undefined;

  if (p.agentSpec?.harness) {
    adapter = getHarnessAdapter(p.agentSpec.harness);
    if (!adapter) {
      return {
        ok: false,
        error: `Unknown harness '${p.agentSpec.harness}'. Valid harnesses: ${validHarnesses}.`,
      };
    }
  } else if (p.role && getHarnessAdapter(p.role)) {
    adapter = getHarnessAdapter(p.role);
  } else if (p.targetHarness && getHarnessAdapter(p.targetHarness)) {
    adapter = getHarnessAdapter(p.targetHarness);
  } else {
    // If the card names a specific model without naming a harness (e.g. `/chat [model=gemini-3-pro-preview]`),
    // infer the harness that owns that model (critical on cloud Workers where local CLI binaries are unavailable).
    if (p.agentSpec?.model) {
      const mLower = p.agentSpec.model.toLowerCase();
      for (const candidate of adapterRegistry.values()) {
        if (candidate.models.some((m) => m.id.toLowerCase() === mLower)) {
          adapter = candidate;
          break;
        }
      }
    }
    // /ai or /agent (any role option) -> resolve via Field defaults, else claude/gemini/ollama/agy
    if (!adapter && doc.defaults) {
      for (const hKey of Object.keys(doc.defaults)) {
        const found = getHarnessAdapter(hKey);
        if (found?.available) {
          adapter = found;
          break;
        }
      }
    }
    if (!adapter) {
      const claude = getHarnessAdapter("claude");
      const agy = getHarnessAdapter("agy");
      const gemini = getHarnessAdapter("gemini");
      const ollama = getHarnessAdapter("ollama");
      adapter = claude?.available ? claude : agy?.available ? agy : gemini?.available ? gemini : ollama?.available ? ollama : undefined;
    }
    if (!adapter && doc.defaults) {
      for (const hKey of Object.keys(doc.defaults)) {
        const found = getHarnessAdapter(hKey);
        if (found) {
          adapter = found;
          break;
        }
      }
    }
    if (!adapter) {
      adapter = getHarnessAdapter("claude") ?? getHarnessAdapter("ollama") ?? getHarnessAdapter("agy");
    }
  }

  if (!adapter) {
    return {
      ok: false,
      error: `No harness adapter available. Valid harnesses: ${validHarnesses}.`,
    };
  }

  const fieldDefault = doc.defaults?.[adapter.id];
  const model = resolveRunModel(adapter, doc.defaults, p.agentSpec);

  const modelInfo = adapter.models.find((m) => m.id === model);
  if (!modelInfo && adapter.id !== "ollama") {
    const validIds = adapter.models.map((m) => m.id).join(", ");
    return {
      ok: false,
      error: `Unknown model '${model}' for harness '${adapter.id}'. Valid models: ${validIds}.`,
    };
  }

  const allowedEfforts = allowedEffortsFor(adapter, model);

  if (p.agentSpec?.effort !== undefined) {
    if (
      allowedEfforts.length === 0 ||
      !allowedEfforts.includes(p.agentSpec.effort)
    ) {
      return {
        ok: false,
        error: `Unknown effort '${p.agentSpec.effort}' for ${adapter.id}/${model}. Valid efforts: ${allowedEfforts.join(", ") || "none"}.`,
      };
    }
  }

  if (p.agentSpec?.effort === undefined && fieldDefault?.effort !== undefined) {
    if (
      allowedEfforts.length === 0 ||
      !allowedEfforts.includes(fieldDefault.effort)
    ) {
      return {
        ok: false,
        error: `Unknown effort '${fieldDefault.effort}' for ${adapter.id}/${model}. Valid efforts: ${allowedEfforts.join(", ") || "none"}.`,
      };
    }
  }
  // The same rule the card editor shows as "(default)" (agent-defaults.ts).
  const effort = resolveRunEffort(adapter, doc.defaults, p.agentSpec);

  return {
    ok: true,
    harnessId: adapter.id,
    adapter,
    model,
    effort,
  };
}
