// A Field that lives in the cloud (site build only), the page side: where it is, public or private,
// and the doors the page calls besides the socket. The engine side is live-engine.ts; this file
// imports nothing from the engine, so the local app's page stays as it was.
export interface LiveTarget {
  h: string;
  s: string;
}

/** The live Field this page is at (`/@h/field`), or null. */
// `__SITE__ ? … : null`: in the local app's page LIVE is the constant null, so everything behind it is left out.
export const LIVE: LiveTarget | null = __SITE__ ? (() => {
  // /@h/field/<card>: one Tink of it (the service passes the card on; app.ts flies to it).
  const m = /^\/@([a-z0-9][a-z0-9-]{1,30})\/([a-z0-9][a-z0-9-]{0,79})(?:\/[\w.:-]{1,80})?\/?$/.exec(location.pathname);
  return m ? { h: m[1]!, s: m[2]! } : null;
})() : null;

export type Visibility = "private" | "invite" | "public";
/**
 * What the page shows of the Field's place in the cloud. role: what the Field's object said this page is
 * ("owner", or "member": someone the owner let edit by an edit link). me: the signed-in name, once known.
 */
export interface RunnerAiEntry {
  id: string;
  name: string;
  defaultModel: string;
  models: Array<{ id: string; label: string; efforts?: string[] }>;
  efforts?: string[];
  defaultEffort?: string | null;
}

export const liveInfo = {
  public: false,
  visibility: "private" as Visibility,
  role: "" as "" | "owner" | "member" | "collab",
  me: "",
  onPublic: null as null | ((p: boolean) => void),
  /** Called when the role or the visibility arrives or changes (the socket's hello, `vis`), or the runner's state. */
  onChange: null as null | (() => void),
  /** The owner's computer that runs this Field's Tinks (its runner), when one is connected. */
  runner: null as null | { name: string; since: number; ai?: RunnerAiEntry[] },
  /** The signed-in viewer/member's own computer runner (for their own /chat on shared Fields). */
  myRunner: null as null | { name: string; since: number; ai?: RunnerAiEntry[] },
  /** Runs asked for, by Tink: asked, waiting (for a yes on the computer `name`), running. */
  runs: {} as Record<string, { s: string; name?: string }>,
  /** Live partial text streamed from a running Tink on the owner's computer, keyed by Tink id. */
  streams: {} as Record<string, string>,
  /** The owner's page: Tinks the service holds (hidden from everyone else), each with the service's own line. */
  held: {} as Record<string, string>,
  /** Hands (CONTRACT 68): live-engine.ts sends and hears them, hands.ts draws them. on: this page shows and sees them. */
  hands: null as null | Hands,
};
export interface Hands {
  on: boolean;
  set(on: boolean): void;
  send(m: Record<string, unknown>): void;
  /** Hands that moved ([id, name, x, y, k, c]) and went; all: forget every hand (the line went). */
  take: null | ((m: { h?: unknown[]; g?: unknown[]; all?: 1 }) => void);
}

/** A Tink that runs on a computer, on a cloud Field: its stamp, or null when its own status says it. */
export function runStamp(id: string, status: string): string | null {
  const r = liveInfo.runs[id];
  if (r?.s === "running") return "TINKING....";
  if (r?.s === "waiting") return `WAITING FOR YES ON ${(r.name || "your computer").toUpperCase()}`;
  const runner = liveInfo.role === "member" ? (liveInfo.myRunner || liveInfo.runner) : liveInfo.runner;
  if (r) return runner ? "QUEUED" : "NEEDS YOUR COMPUTER";
  return runner || status === "ran" || status === "error" ? null : "NEEDS YOUR COMPUTER";
}

/** A member's page, or a collaborator's (open collaboration): what only the owner may do is not offered. */
export const isMember = () => liveInfo.role === "member" || liveInfo.role === "collab";

/**
 * Names an author of a cloud Field can carry that are an AI or a run, never a person (the service
 * reserves every one of them as an account name, so no member can be called so).
 */
const NOT_PEOPLE = new Set(["user", "chat", "agent", "owner", "member", "system", "ai", "openai", "gemini", "gemini-cli", "cursor", "opencode",
  "claude", "claude-code", "codex", "openai-codex", "agy", "antigravity", "ollama", "local", "nemotron", "human-web", "imported", "shell"]);
/** On a cloud Field, a Tink written by a member is stored as `agent:<name>`: shown as `@name`, so it never reads as an AI tool. */
export function personOf(author: string | undefined): string | null {
  const m = /^agent:([a-z0-9][a-z0-9-]{1,30})$/.exec(author ?? "");
  return m && !NOT_PEOPLE.has(m[1]!) ? `@${m[1]}` : null;
}

/** On a member's page, a Tink that waits for the owner's Adopt says so (the member cannot adopt it). */
export function memberProposal(who: string, changed: boolean, what = "this"): string {
  return `${who} ${changed ? "changed" : "wrote"} ${what}. It runs once @${LIVE?.h ?? ""} adopts it.`;
}

/** Sharing, the account and Your thoughts: their own file (/app/chrome.js), loaded only by the site's pages (a cloud Field's, and the browser app's, whose Fields move into the account). */
export function loadChrome(): Promise<void> {
  if (!__SITE__) return Promise.resolve();
  return (chromeLoad ??= new Promise<void>((done, fail) => {
    const el = document.createElement("script");
    el.src = "/app/chrome.js";
    el.onload = () => done();
    el.onerror = () => ((chromeLoad = null), fail(new Error("The account and sharing panel did not load. Try again.")));
    document.head.append(el);
  }));
}
let chromeLoad: Promise<void> | null = null;

const enc = encodeURIComponent;

export async function deleteLive(t: LiveTarget): Promise<void> {
  const res = await fetch(`/api/live/${enc(t.h)}/${enc(t.s)}`, { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error || "That did not work.");
}
