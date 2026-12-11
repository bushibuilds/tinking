// What an AI Tink's run has been shown, while it runs. The run's harness talks to the Field
// through its own MCP server, a separate process; the supervisor writes the run's answer.
// One small file for each run, under the data folder, named by an id made for that run, is how
// the two meet:
//   - the supervisor writes it before the harness starts ("command" when the prompt held any
//     command output), gives the harness's server the run's id (--run), and reads, then removes,
//     its own file when the harness is done, failed or stopped;
//   - the run's own MCP session raises it to "command" the moment one of its tools answers with
//     anything publishing keeps home, before that answer goes back (so the answer, which comes
//     after, is always written knowing it). A session that cannot find its run's file counts as
//     having seen command output.
// Nothing reads another run's file.
import { createHash, fs, path, randomUUID } from "./host.js";

type Seen = "command" | "model";
interface RunFile {
  field: string;
  cardId: string;
  saw: Seen;
  startedAt: string;
}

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

function write(file: string, run: RunFile): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${createHash("sha256").update(randomUUID()).digest("hex").slice(0, 8)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(run));
  fs.renameSync(tmp, file);
}

/** A new run's id. */
export const newRunId = (): string => randomUUID();

/** A run starts: what its prompt showed it. Throws when it cannot be recorded. */
export function runStarts(dataDir: string, runId: string, run: { field: string; cardId: string; saw: Seen }): void {
  write(fileOf(dataDir, runId), { ...run, startedAt: new Date().toISOString() });
}

/**
 * The run's own session was shown a command's output. Only ever raises. False when the run's
 * file is not there (or cannot be written): the session then counts as having seen it anyway.
 */
export function runSawCommand(dataDir: string, runId: string): boolean {
  try {
    const file = fileOf(dataDir, runId);
    const run = read(file);
    if (!run) return false;
    if (run.saw !== "command") write(file, { ...run, saw: "command" });
    return true;
  } catch {
    return false;
  }
}

/** Is the run's file there? A session that cannot find it writes "command". */
export function runRecorded(dataDir: string, runId: string): boolean {
  try {
    return read(fileOf(dataDir, runId)) !== null;
  } catch {
    return false;
  }
}

/** What the run was shown, in its prompt and through its own tools, so far. */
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

/** When a process starts: files a week old are from runs long over. */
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
