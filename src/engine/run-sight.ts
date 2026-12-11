// What an AI Tink's run has been shown, while it runs. The run's harness talks to the Field
// through its own MCP server, a separate process; the supervisor writes the run's answer.
// One small file per run in flight, under the data folder, is how the two meet:
//   - the supervisor writes it before the harness starts ("command" when the prompt held any
//     command output) and reads it, then removes it, when the harness is done, failed or stopped;
//   - the run's own MCP session raises it to "command" the moment one of its tools answers with
//     anything publishing keeps home, before that answer goes back (so the answer, which comes
//     after, is always written knowing it);
//   - any other session of the same harness writes "command" while such a run is in flight.
import { PID, createHash, fs, isPidAlive, path } from "./host.js";

type Seen = "command" | "model";
interface RunFile {
  field: string;
  cardId: string;
  /** The harness as its MCP session names itself (detectHarness): "claude-code", "codex", … */
  harness: string;
  /** The Tinking process that runs it: a file left by one that is gone is not in flight. */
  pid: number;
  saw: Seen;
}

/** The supervisor's harness ids, as the harness's own MCP session names itself. */
const SESSION_NAME: Record<string, string> = { claude: "claude-code", agy: "antigravity" };
export const sessionHarnessOf = (harnessId: string): string => SESSION_NAME[harnessId] ?? harnessId;

const dirOf = (dataDir: string) => path.join(dataDir, "runs-in-flight");
const fileOf = (dataDir: string, field: string, cardId: string) =>
  path.join(dirOf(dataDir), `${createHash("sha256").update(`${field}\u0000${cardId}`).digest("hex").slice(0, 32)}.json`);

function read(file: string): RunFile | null {
  try {
    const j = JSON.parse(String(fs.readFileSync(file, "utf8"))) as RunFile;
    return j && (j.saw === "command" || j.saw === "model") && typeof j.harness === "string" ? j : null;
  } catch {
    return null;
  }
}

function write(file: string, run: RunFile): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${PID}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(run));
  fs.renameSync(tmp, file);
}

/** A run starts: what its prompt showed it. */
export function runStarts(dataDir: string, run: Omit<RunFile, "pid">, pid: number): void {
  write(fileOf(dataDir, run.field, run.cardId), { ...run, pid });
}

/** The run's own session was shown a command's output. Only ever raises; no file, no run. */
export function runSawCommand(dataDir: string, field: string, cardId: string): void {
  const file = fileOf(dataDir, field, cardId);
  const run = read(file);
  if (run && run.saw !== "command") write(file, { ...run, saw: "command" });
}

/** What the run was shown, in its prompt and through its own tools, so far. */
export function runSaw(dataDir: string, field: string, cardId: string): Seen | undefined {
  return read(fileOf(dataDir, field, cardId))?.saw;
}

/** The run is over (answered, failed or stopped). */
export function runEnds(dataDir: string, field: string, cardId: string): void {
  try {
    fs.rmSync(fileOf(dataDir, field, cardId), { force: true });
  } catch {
    // Already gone.
  }
}

/** Every run in flight of this harness, except `own`. */
function inFlight(dataDir: string, harness: string, own?: { field: string; cardId: string }): Array<{ file: string; run: RunFile }> {
  let names: string[];
  try {
    names = fs.readdirSync(dirOf(dataDir)).filter((n: string) => n.endsWith(".json"));
  } catch {
    return [];
  }
  const out: Array<{ file: string; run: RunFile }> = [];
  for (const n of names) {
    const file = path.join(dirOf(dataDir), n);
    const run = read(file);
    // A session that could not tell which harness it is in (detectHarness's "mcp-agent") may be any.
    if (!run || (run.harness !== harness && harness !== "mcp-agent") || !isPidAlive(run.pid)) continue;
    if (own && run.field === own.field && run.cardId === own.cardId) continue;
    out.push({ file, run });
  }
  return out;
}

/**
 * A session of this harness that is not `own`'s: is a run of the same harness in flight that
 * has seen a command's output? Its write could be that run's (the harness may reach the Field
 * through another Tinking server of the same name), so it takes the stricter word.
 */
export function harnessRunSawCommand(dataDir: string, harness: string, own?: { field: string; cardId: string }): boolean {
  return inFlight(dataDir, harness, own).some((r) => r.run.saw === "command");
}

/**
 * A session tied to no run was shown a command's output: every run of the same harness in
 * flight may be the one reading through it, so each is raised.
 */
export function harnessRunsSawCommand(dataDir: string, harness: string): void {
  for (const { file, run } of inFlight(dataDir, harness)) if (run.saw !== "command") write(file, { ...run, saw: "command" });
}
