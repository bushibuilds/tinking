// What an AI Tink's run, and the harness session it runs in, has been shown. The run's harness
// talks to the Field through an MCP server, a separate process; the supervisor writes the
// run's answer. Two kinds of small file under the data folder are how they meet.
//
// runs-in-flight/<run id>.json, one for each run, named by an id made for that run:
//   - the supervisor writes it before the harness starts ("command" when the prompt held any
//     command output), and reads, then removes, its own file when the harness is done, failed
//     or stopped;
//   - a harness Tinking gives a Field server of its own (Claude Code: harnesses.ts) is given the
//     run's id (--run); that session raises the file the moment one of its tools answers with
//     anything publishing keeps home, before the answer goes back. A session that cannot find
//     its run's file counts as having seen command output;
//   - a harness Tinking gives no server of its own (Codex, Antigravity) reaches the Field through
//     the person's own server, which cannot know the run. Its run's file names the harness, and
//     any session of that harness raises every such run in flight (harnessRunsSawCommand); while
//     one that has seen command output is in flight, every session of that harness writes
//     "command" (harnessRunSawCommand).
//
// sessions-saw/<hash of a harness session id>, one for each harness session that has been shown
// a command's output: written the moment the session is raised (when the run resumes a known
// session) and at the run's end. A turn that resumes a session with a record starts raised,
// whatever the Tink's own state says. Nothing removes a record: a Tink's write, undo, redo,
// reset, duplicate or import leaves it, and a session id is never used again.
import { createHash, fs, isPidAlive, path, randomUUID } from "./host.js";

type Seen = "command" | "model";
interface RunFile {
  field: string;
  cardId: string;
  saw: Seen;
  startedAt: string;
  /** The harness session this run resumes, when it resumes one. */
  session?: string;
  /** Only for a harness with no server of its own: the session harness name, and the process running it. */
  harness?: string;
  pid?: number;
}

/**
 * Harnesses Tinking starts with a Field server of their own, by adapter id, and the name their
 * sessions give (`--harness`). Every other harness reaches the Field through the person's own
 * server, as a session named after it (Antigravity's adapter is "agy").
 */
const OWN_SERVER: ReadonlyMap<string, string> = new Map([["claude", "claude-code"]]);
const SESSION_NAME: Readonly<Record<string, string>> = { agy: "antigravity" };
/** A session that could not tell its harness (server.ts detectHarness) is no harness's. */
const NO_HARNESS = "mcp-agent";

/** The session harness name of a run's harness when Tinking gives it no server of its own. */
export function sharedHarnessOf(adapterId: string): string | undefined {
  return OWN_SERVER.has(adapterId) ? undefined : SESSION_NAME[adapterId] ?? adapterId;
}
/** Does a session of this harness name reach runs only through their own server? */
const hasOwnServer = (sessionHarness: string) => [...OWN_SERVER.values()].includes(sessionHarness);

const RUN_ID = /^[A-Za-z0-9-]{8,64}$/;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const dirOf = (dataDir: string) => path.join(dataDir, "runs-in-flight");
function fileOf(dataDir: string, runId: string): string {
  if (!RUN_ID.test(runId)) throw new Error(`Not a run id: ${runId}`);
  return path.join(dirOf(dataDir), `${runId}.json`);
}

function read(file: string): RunFile | null {
  try {
    const j = JSON.parse(String(fs.readFileSync(file, "utf8"))) as RunFile;
    return j && (j.saw === "command" || j.saw === "model") ? j : null;
  } catch {
    return null;
  }
}

function write(file: string, body: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${createHash("sha256").update(randomUUID()).digest("hex").slice(0, 8)}.tmp`;
  fs.writeFileSync(tmp, body);
  fs.renameSync(tmp, file);
}

// ---- Sessions ----------------------------------------------------------------------------

/** A session's record: a hash of its id, never the id itself. */
const sessionFile = (dataDir: string, sessionId: string) =>
  path.join(dataDir, "sessions-saw", createHash("sha256").update(`session\u0000${sessionId}`).digest("hex").slice(0, 40));

/** Has this harness session been shown a command's output? */
export function sessionSawCommand(dataDir: string, sessionId: string | null | undefined): boolean {
  if (!sessionId) return false;
  try {
    return fs.existsSync(sessionFile(dataDir, sessionId));
  } catch {
    return false;
  }
}

/** This harness session has been shown a command's output. Throws when it cannot be recorded. */
export function sessionSaw(dataDir: string, sessionId: string): void {
  const file = sessionFile(dataDir, sessionId);
  if (!fs.existsSync(file)) write(file, "1");
}

// ---- Runs --------------------------------------------------------------------------------

/** A new run's id. */
export const newRunId = (): string => randomUUID();

/** A run starts: what its prompt showed it. Throws when it cannot be recorded. */
export function runStarts(
  dataDir: string,
  runId: string,
  run: { field: string; cardId: string; saw: Seen; session?: string; harness?: string; pid?: number },
): void {
  write(fileOf(dataDir, runId), JSON.stringify({ ...run, startedAt: new Date().toISOString() }));
}

/** Raises one run's file, and the session it resumes. False when either could not be written. */
function raise(dataDir: string, file: string, run: RunFile): boolean {
  try {
    if (run.saw !== "command") write(file, JSON.stringify({ ...run, saw: "command" }));
    if (run.session) sessionSaw(dataDir, run.session);
    return true;
  } catch {
    return false;
  }
}

/**
 * The run's own session was shown a command's output. Only ever raises. False when the run's
 * file is not there or a record cannot be written: the answer that would raise it is refused.
 */
export function runSawCommand(dataDir: string, runId: string): boolean {
  try {
    const file = fileOf(dataDir, runId);
    const run = read(file);
    return !!run && raise(dataDir, file, run);
  } catch {
    return false;
  }
}

/** What the run was shown, in its prompt and through its tools, so far (undefined: no file). */
export function runSaw(dataDir: string, runId: string): Seen | undefined {
  try {
    return read(fileOf(dataDir, runId))?.saw;
  } catch {
    return undefined;
  }
}

/** The run is over (answered, failed or stopped): only its own file goes. */
export function runEnds(dataDir: string, runId: string): void {
  try {
    fs.rmSync(fileOf(dataDir, runId), { force: true });
  } catch {
    // Already gone.
  }
}

/** Runs in flight of a harness with no server of its own, started by a process still alive. */
function sharedRuns(dataDir: string, harness: string): Array<{ file: string; run: RunFile }> {
  if (harness === NO_HARNESS || hasOwnServer(harness)) return [];
  let names: string[];
  try {
    names = fs.readdirSync(dirOf(dataDir));
  } catch {
    return [];
  }
  const out: Array<{ file: string; run: RunFile }> = [];
  for (const n of names) {
    if (!n.endsWith(".json")) continue;
    const file = path.join(dirOf(dataDir), n);
    const run = read(file);
    if (run && run.harness === harness && typeof run.pid === "number" && isPidAlive(run.pid)) out.push({ file, run });
  }
  return out;
}

/**
 * A session of `harness`, tied to no run, was shown a command's output: every run of that
 * harness in flight may be the one reading through it. False when one could not be raised.
 */
export function harnessRunsSawCommand(dataDir: string, harness: string): boolean {
  let ok = true;
  for (const { file, run } of sharedRuns(dataDir, harness)) ok = raise(dataDir, file, run) && ok;
  return ok;
}

/** Is a run of `harness` in flight that has seen a command's output? Its writes may come from any session of it. */
export function harnessRunSawCommand(dataDir: string, harness: string): boolean {
  return sharedRuns(dataDir, harness).some(({ run }) => run.saw === "command");
}

/** When a process starts: run files a week old are from runs long over. Session records stay. */
export function sweepOldRuns(dataDir: string, now = Date.now()): void {
  let names: string[];
  try {
    names = fs.readdirSync(dirOf(dataDir));
  } catch {
    return;
  }
  for (const n of names) {
    const file = path.join(dirOf(dataDir), n);
    try {
      if (now - fs.statSync(file).mtimeMs > WEEK_MS) fs.rmSync(file, { force: true });
    } catch {
      // Gone already, or not ours to remove.
    }
  }
}
