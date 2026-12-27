// The one list of slash commands. Pure TypeScript with no Node imports, so the
// engine parser and the browser canvas both read it. If a command is not here,
// it does not exist: an unknown /word is a plain note, never an AI run.

export type CommandKind = "data" | "compute" | "condition" | "trigger" | "ask" | "agent" | "shell" | "chat" | "rich";

export interface CommandInfo {
  /** What the person types, without the slash ("?" for the condition shorthand). */
  name: string;
  aliases: string[];
  kind: CommandKind;
  /** Eight words or fewer: what the card does. Shown in the slash menu. */
  summary: string;
  /** One sentence shown in the editor hint line while the command is typed. */
  hint: string;
  /** Text placed in the editor when the command is picked from the menu. `|` marks the caret. */
  skeleton: string;
  /** Tiny example shown in the slash menu. */
  example: string;
  /** True when the card needs something wired into it to do anything. */
  needsInput?: boolean;
  /** Shown in the first, short slash menu. The rest appear once the person types a letter. */
  primary?: boolean;
}

/**
 * A skeleton's words and where the caret goes: a `|` that ends the first line or stands alone on the last is the
 * caret, taken out; otherwise (a table of `| |` rows) the caret goes in the last row's first cell.
 */
export function startOf(sk: string): { text: string; caret: number } {
  const first = sk.split("\n")[0].length;
  if (sk[first - 1] === "|") return { text: sk.slice(0, first - 1) + sk.slice(first), caret: first - 1 };
  if (sk.endsWith("\n|")) return { text: sk.slice(0, -1), caret: sk.length - 1 };
  const ll = sk.lastIndexOf("\n");
  return { text: sk, caret: ll >= 0 ? ll + 3 : sk.length };
}

export const COMMANDS: CommandInfo[] = [
  { name: "data", aliases: ["records", "types"], kind: "data", primary: true,
    summary: "Holds a table other Tinks can use", hint: "Holds a table. Paste rows, or point at a file.",
    skeleton: "/data\n| item | qty |\n| --- | --- |\n| | |", example: "/data  | item | qty |" },
  { name: "table", aliases: ["csv", "sheet"], kind: "data", primary: true,
    summary: "CSV or spreadsheet rows as a live table", hint: "Holds a CSV or table ready to wire into /compute.",
    skeleton: "/table\nitem,qty\n|", example: "/table  item,qty" },
  { name: "compute", aliases: [], kind: "compute", primary: true, needsInput: true,
    summary: "Filters, sorts and adds up a table", hint: "Works on a table. Needs a data Tink wired in.",
    skeleton: "/compute |", example: "/compute filter qty > 2 | sum qty" },
  { name: "?", aliases: ["if"], kind: "condition", primary: true, needsInput: true,
    summary: "A yes or no that picks a path", hint: "Answers yes or no, then follows the yes or no wire.",
    skeleton: "? |", example: "? count > 0" },
  { name: "every", aliases: ["trigger", "cron"], kind: "trigger", primary: true,
    summary: "Fires wired Tinks on a schedule", hint: "Fires wired Tinks on a timer (/every 15m or /cron 0 9 * * 1-5).",
    skeleton: "/every |15m", example: "/every 15m" },
  { name: "ask", aliases: [], kind: "ask", primary: true,
    summary: "Asks you, and waits for the answer", hint: "Stops and asks you. List choices as 1. 2. 3., or leave them out to type an answer.",
    skeleton: "/ask |", example: "/ask Ship it?  1. Yes  2. No" },
  { name: "ai", aliases: ["agent"], kind: "agent", primary: true,
    summary: "Asks an AI; can read & build on the thought", hint: "Asks your default AI (can also add Tinks, Boxes, Wires & images to the thought).",
    skeleton: "/ai |", example: "/ai Summarise this box" },
  { name: "chat", aliases: [], kind: "chat", primary: true,
    summary: "A back-and-forth with an AI", hint: "A running conversation with an AI.",
    skeleton: "/chat |", example: "/chat Pricing ideas" },
  { name: "sh", aliases: ["term"], kind: "shell", primary: true,
    summary: "Runs a command on your computer", hint: "Runs a shell command on this computer when you save it, and again when you press Run.",
    skeleton: "/sh |", example: "/sh git status" },
  { name: "portal", aliases: ["board", "field", "doorway"], kind: "rich", primary: true,
    summary: "A door to another thought", hint: "Opens a portal to another thought (leave blank to pick one).",
    skeleton: "/portal |", example: "/portal ideas" },
  { name: "notes", aliases: ["applenotes", "applenote", "anote"], kind: "rich", primary: true,
    summary: "Apple Note — sync from Notes, paste iCloud link, or write", hint: "Save blank to pick from macOS Apple Notes, paste an icloud.com/notes link, or write a note.",
    skeleton: "/notes |", example: "/notes  (Save to browse Apple Notes)" },
  { name: "voice", aliases: ["audio", "mic", "record"], kind: "rich", primary: true,
    summary: "Record a voice note or attach audio", hint: "Save to record a voice note with waveform & transcript, or paste an audio link.",
    skeleton: "/voice |", example: "/voice  (Save to record)" },
  { name: "video", aliases: ["cam", "camera"], kind: "rich", primary: true,
    summary: "Record a video or attach video", hint: "Save to record a video from your camera, or paste a video link.",
    skeleton: "/video |", example: "/video  (Save to record)" },
  { name: "sketch", aliases: ["draw", "whiteboard"], kind: "rich", primary: true,
    summary: "Draw freehand ink on the thought", hint: "Save to start drawing freehand ink on the thought (or press D, or Create → Sketch).",
    skeleton: "/sketch|", example: "/sketch  (or press D to draw)" },
  { name: "3d", aliases: ["glb", "model", "tink3d"], kind: "rich", primary: true,
    summary: "Spinning 3D Tink or .glb model", hint: "Save to drop spinning 3D Tink, or type /glb to pick a .glb 3D model file.",
    skeleton: "/3d |", example: "/3d  (or /glb to upload)" },
  { name: "cite", aliases: ["paper", "arxiv", "doi", "pubmed"], kind: "rich", primary: true,
    summary: "Paper card from DOI, arXiv or PubMed", hint: "Enter an arXiv ID, DOI, PubMed ID or paper link for authors, abstract & BibTeX.",
    skeleton: "/cite |", example: "/cite arxiv:1706.03762" },
  { name: "pdf", aliases: ["quote"], kind: "rich", primary: true,
    summary: "Inline PDF viewer with pull-out quotes", hint: "Save to pick a PDF file (with Highlight & Quote), or paste a PDF link.",
    skeleton: "/pdf |", example: "/pdf  (pick PDF or paste link)" },
  { name: "code", aliases: ["snippet", "github", "gh"], kind: "rich", primary: true,
    summary: "Syntax-highlighted code or GitHub card", hint: "Write syntax-highlighted code, or enter owner/repo or a GitHub PR/issue/file link.",
    skeleton: "/code ts\n|", example: "/code ts  or  /github owner/repo" },
  { name: "math", aliases: ["latex", "eq"], kind: "rich", primary: true,
    summary: "LaTeX math equation rendered inline", hint: "Renders LaTeX math natively (write an equation after /math or inside $$ ... $$).",
    skeleton: "/math |", example: "/math e^{i\\pi} + 1 = 0" },
  { name: "map", aliases: ["location", "place", "geo"], kind: "rich", primary: true,
    summary: "Street map from coordinates or map link", hint: "Enter lat, lon (Label), a city/place, or a Google, Apple or OpenStreetMap link.",
    skeleton: "/map |", example: "/map 38.7223, -9.1393 (Lisbon)" },
  { name: "social", aliases: ["post", "tweet", "bsky", "reddit"], kind: "rich", primary: true,
    summary: "Native X, Bluesky, Reddit, TikTok or IG post", hint: "Paste an X, Bluesky, Reddit, TikTok or Instagram link to render a post Tink.",
    skeleton: "/social |", example: "/social bsky.app/profile/..." },
  { name: "music", aliases: ["podcast", "spotify", "soundcloud"], kind: "rich", primary: true,
    summary: "Inline Spotify, SoundCloud or Podcast player", hint: "Paste a Spotify, SoundCloud or Apple Podcasts link to play inline.",
    skeleton: "/music |", example: "/music open.spotify.com/track/..." },
  { name: "slides", aliases: ["deck", "pptx", "docx"], kind: "rich", primary: true,
    summary: "Slide or doc strip (.pptx, .key, .docx, Docs)", hint: "Save to pick a .pptx, .key, .docx or .pages file, or paste a Google Docs/Slides link.",
    skeleton: "/slides |", example: "/slides  (pick deck or Docs link)" },
  { name: "web", aliases: ["article", "link"], kind: "rich", primary: true,
    summary: "Web link card with AI-readable article text", hint: "Paste a web address to unfurl it and save the article's readable text for AI Tinks.",
    skeleton: "/web |", example: "/web en.wikipedia.org/wiki/..." },
  { name: "browser", aliases: ["preview", "site", "iframe"], kind: "rich", primary: true,
    summary: "Live in-app browser frame (Desktop, Mobile, localhost)", hint: "Enter any web address or localhost:PORT to interact with a live page right on the thought.",
    skeleton: "/browser |", example: "/browser localhost:3000" },
  { name: "button", aliases: ["btn"], kind: "rich", primary: true,
    summary: "A button that opens a link or a Tink", hint: "The label after /button; on the next line a web address, [[tink:id]] or [[field:name]].",
    skeleton: "/button |\nhttps://", example: "/button Sign up  https://…" },
  { name: "claude", aliases: ["claude-code"], kind: "agent",
    summary: "Asks Claude Code", hint: "Asks Claude Code.", skeleton: "/claude |", example: "/claude Review this plan" },
  { name: "codex", aliases: ["openai-codex"], kind: "agent",
    summary: "Asks Codex", hint: "Asks Codex.", skeleton: "/codex |", example: "/codex Write the tests" },
  { name: "agy", aliases: ["antigravity"], kind: "agent",
    summary: "Asks Antigravity", hint: "Asks Antigravity.", skeleton: "/agy |", example: "/agy Draft the page" },
  { name: "gemini", aliases: ["gemini-cli"], kind: "agent",
    summary: "Asks Gemini CLI", hint: "Asks Gemini CLI.", skeleton: "/gemini |", example: "/gemini Brainstorm options" },
];

const BY_WORD = new Map<string, CommandInfo>();
for (const c of COMMANDS) { BY_WORD.set(c.name, c); for (const a of c.aliases) BY_WORD.set(a, c); }

/** The harness a command word names, or null for /ai (use the default). */
export function harnessForWord(word: string): "claude" | "codex" | "agy" | "gemini" | null {
  const c = BY_WORD.get(word.toLowerCase());
  if (!c || c.kind !== "agent") return null;
  return c.name === "claude" || c.name === "codex" || c.name === "agy" || c.name === "gemini" ? c.name : null;
}

export interface CommandMatch {
  /** The slash word as typed, lower-cased, without the slash. Empty when the line has none. */
  word: string;
  command: CommandInfo | null;
  /** Set when the word is not a command: the closest real one, if any is close. */
  suggestion: string | null;
}

/** Reads the first line of a card. Returns null when it does not start with a slash word or "?". */
export function matchCommand(firstLine: string): CommandMatch | null {
  const line = firstLine.trimStart();
  if (/^\?(\s|$)/.test(line)) return { word: "?", command: BY_WORD.get("?")!, suggestion: null };
  const m = line.match(/^\/([a-zA-Z][a-zA-Z0-9_-]*|3[dD](?=\s|$))/);
  if (!m) return null;
  const word = m[1].toLowerCase();
  const command = BY_WORD.get(word) ?? null;
  return { word, command, suggestion: command ? null : closestCommand(word) };
}

/** Commands whose name or alias starts with what has been typed after the slash. */
export function filterCommands(typed: string): CommandInfo[] {
  const t = typed.toLowerCase();
  if (!t) return COMMANDS.filter((c) => c.primary);
  return COMMANDS.filter((c) => c.name !== "?" && (c.name.startsWith(t) || c.aliases.some((a) => a.startsWith(t))));
}

export function closestCommand(word: string): string | null {
  let best: string | null = null;
  let bestD = 3; // only suggest within two edits
  for (const key of BY_WORD.keys()) {
    if (key === "?") continue;
    const d = editDistance(word, key);
    if (d < bestD) { bestD = d; best = key; }
  }
  return best;
}

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}
