// `tinking post` (contract section 59): an editable thought on the account's Desk, the same kind of thing the app makes,
// from a Field on this computer (its Tinks, boxes, wires and files) or from a fixed page of the account's
// (`tinking publish` makes those: shown as sent, not editable in the app).
//
// - The thought's doors take a session, not the key: with an owner key a session is made here for this run alone (six
//   hours at most) and ended when the run ends, on success, failure or Ctrl-C. A session from `tinking login` (name and
//   password) is the person's own and is used as it is.
// - Every file is sent with its SHA-256 (the service refuses other bytes), and at the end the service is asked which
//   files it holds with those very bytes: none may be missing.
// - Resumable: what was made is written in posted.json in the data folder before its files go, so the same command
//   again sends only the files the thought does not hold yet. Once finished, the same command says where it is; `--new`
//   makes another.
import * as fs from "node:fs";
import * as path from "node:path";
import type { FieldStore } from "../engine/index.js";
import type { FieldDocument } from "../types.js";
import { doorTargets, pointDoors, slugify, type DoorTarget } from "./doors.js";
import {
  CloudRefusal,
  call,
  checkedParts,
  cloudNet,
  failure,
  jsonOf,
  loadField,
  mbText,
  parseLink,
  readPublished,
  requireCloud,
  sha256,
  withoutMissingFiles,
  writeAtomic,
  type Answer,
  type CloudConfig,
} from "./cloud.js";

export type Visibility = "private" | "link" | "public";
export const VISIBILITIES: readonly Visibility[] = ["private", "link", "public"];
export const POST_USAGE = "Usage: tinking post <field> [--visibility private|link|public] [--new] | tinking post <address of your fixed page> [--remove-page] [--visibility private|link|public]";

/** How long a session made here for one run may last, at most (the run ends it before). */
export const RUN_SESSION_MINUTES = 360;
/** As the service's keep door: the Field file sent to be kept, at most. */
const KEEP_BYTES = 6_000_000;
/** Files sent at once. */
const AT_ONCE = 3;

export interface PostOpts {
  visibility?: Visibility;
  /** Make another thought even when this one was posted before. */
  again?: boolean;
  /** A fixed page: take it down once the thought holds everything. */
  removePage?: boolean;
  /** Where progress goes (a line at a time). */
  progress?: (line: string) => void;
}

interface PostedEntry {
  api: string;
  handle: string;
  /** The thought's id on the account. */
  field: string;
  url: string;
  /** The local Field's revision it was made from (a Field here), so a changed Field is not finished into an old one. */
  revision?: number;
  /** Its document is in (a tree's thoughts are reserved empty first, then filled). */
  filled?: boolean;
  done: boolean;
  at: string;
}

// ---------------------------------------------------------------------------------------------
// posted.json

const postedPath = (dataDir: string) => path.join(path.resolve(dataDir), "posted.json");

function readPosted(dataDir: string): Record<string, PostedEntry> {
  try {
    const j = JSON.parse(fs.readFileSync(postedPath(dataDir), "utf8")) as unknown;
    return j && typeof j === "object" && !Array.isArray(j) ? (j as Record<string, PostedEntry>) : {};
  } catch {
    return {};
  }
}

function writePosted(dataDir: string, key: string, entry: PostedEntry | null): void {
  const all = readPosted(dataDir);
  if (entry) all[key] = entry;
  else delete all[key];
  writeAtomic(postedPath(dataDir), `${JSON.stringify(all, null, 2)}\n`, 0o600);
}

const entryFor = (dataDir: string, key: string, cfg: CloudConfig): PostedEntry | null => {
  const e = readPosted(dataDir)[key];
  return e && e.api === cfg.api && e.handle === cfg.handle && typeof e.field === "string" && /^[a-z0-9][a-z0-9-]{0,79}$/.test(e.field) ? e : null;
};

// ---------------------------------------------------------------------------------------------
// A session for this run

interface Run {
  cfg: CloudConfig;
  session: string;
  /** Made here: ended when the run ends. */
  mine: boolean;
}

const SESSION_COOKIE = /^__Host-tinking=([0-9a-f]{64});/;

async function openRun(cfg: CloudConfig): Promise<Run> {
  if (cfg.session) return { cfg, session: cfg.session, mine: false };
  const a = await call(`${cfg.api}/api/key`, "POST", {
    body: JSON.stringify({ key: cfg.key, minutes: RUN_SESSION_MINUTES }),
    headers: { "content-type": "application/json", origin: cfg.api },
  });
  if (a.status === 401 || a.status === 403) throw new CloudRefusal(401, "That key was not accepted.");
  if (a.status !== 200) throw failure(a, cfg.key);
  const cookies = typeof a.headers.getSetCookie === "function" ? a.headers.getSetCookie() : [a.headers.get("set-cookie") ?? ""];
  const session = cookies.map((c) => SESSION_COOKIE.exec(c)?.[1]).find(Boolean);
  if (!session) throw new CloudRefusal(502, "The service did not give a session.");
  return { cfg, session, mine: true };
}

/** Ends a session made for this run (never the person's own). Quietly: the run's answer is what counts. */
export async function endRun(run: Run): Promise<void> {
  if (!run.mine || !run.session) return;
  const session = run.session;
  run.session = "";
  try {
    await call(`${run.cfg.api}/api/signout`, "POST", { session, timeoutMs: 10_000 });
  } catch {
    // The session ends by itself within RUN_SESSION_MINUTES.
  }
}

/** Runs fn with a session; a session made for it is ended after, also on failure and on Ctrl-C. */
async function withRun<T>(cfg: CloudConfig, fn: (run: Run) => Promise<T>): Promise<T> {
  const run = await openRun(cfg);
  const onSignal = (sig: NodeJS.Signals) => {
    void endRun(run).finally(() => process.exit(sig === "SIGINT" ? 130 : 143));
  };
  if (run.mine) {
    process.once("SIGINT", onSignal);
    process.once("SIGTERM", onSignal);
  }
  try {
    return await fn(run);
  } finally {
    process.removeListener("SIGINT", onSignal);
    process.removeListener("SIGTERM", onSignal);
    await endRun(run);
  }
}

/** One request of the run: its session (cookie and Origin), JSON in and out. */
async function ask(run: Run, method: string, pathName: string, body?: unknown, timeoutMs?: number): Promise<Answer> {
  return call(`${run.cfg.api}${pathName}`, method, {
    session: run.session,
    ...(body !== undefined ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}),
    ...(timeoutMs ? { timeoutMs } : {}),
  });
}

function refusal(a: Answer, run: Run): CloudRefusal {
  if (a.status === 401) return new CloudRefusal(401, run.mine ? "The service did not take this run's sign-in." : "Your sign-in has ended: tinking login.");
  return failure(a, run.cfg.key || run.cfg.session);
}

const enc = encodeURIComponent;
const thoughtPath = (h: string, f: string) => `/api/live/${enc(h)}/${enc(f)}`;

// ---------------------------------------------------------------------------------------------
// Files

interface LocalFile {
  assetId: string;
  sha256: string;
  sizeBytes: number;
  mimeType: string;
}

/** Which of these files the thought does not hold with these bytes; null when the thought is not there. */
async function needOf(run: Run, h: string, f: string, files: LocalFile[]): Promise<string[] | null> {
  const a = await ask(run, "POST", `${thoughtPath(h, f)}/files/check`, { files: files.map((x) => ({ assetId: x.assetId, sha256: x.sha256 })) });
  if (a.status === 404) return null;
  if (a.status !== 200) throw refusal(a, run);
  const need = jsonOf(a)?.need;
  if (!Array.isArray(need)) throw new CloudRefusal(502, "The service did not say which files it needs.");
  return need.filter((x): x is string => typeof x === "string");
}

async function sendFiles(run: Run, h: string, f: string, store: FieldStore, files: LocalFile[], progress: (line: string) => void): Promise<void> {
  const total = files.reduce((n, x) => n + x.sizeBytes, 0);
  let sent = 0, bytes = 0;
  const queue = [...files];
  const one = async (x: LocalFile) => {
    for (let attempt = 1; ; attempt++) {
      let a: Answer | null = null;
      try {
        const buf = new Uint8Array(store.getAsset(x.assetId).buffer);
        if (sha256(buf) !== x.sha256) throw new CloudRefusal(409, `The file ${x.assetId} changed on this computer while it was being sent. Run the same command again.`);
        a = await call(`${run.cfg.api}${thoughtPath(h, f)}/files/${enc(x.assetId)}`, "PUT", {
          session: run.session,
          body: buf,
          headers: { "content-type": x.mimeType || "application/octet-stream", "x-sha256": x.sha256 },
          timeoutMs: cloudNet.uploadTimeoutMs,
        });
      } catch (e) {
        if (!(e instanceof CloudRefusal) || (e.status !== 502 && e.status !== 504) || attempt >= 3) throw e;
      }
      if (a && (a.status === 204 || a.status === 200)) break;
      if (a && (a.status < 500 || attempt >= 3)) throw refusal(a, run);
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
    sent++;
    bytes += x.sizeBytes;
    if (sent === files.length || sent % 10 === 0) progress(`Sent ${sent} of ${files.length} files (${mbText(bytes)} of ${mbText(total)}).`);
  };
  const worker = async () => {
    for (let x = queue.shift(); x; x = queue.shift()) await one(x);
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, files.length) }, worker));
}

// ---------------------------------------------------------------------------------------------
// Who can see it

const RANK: Record<string, number> = { private: 0, invite: 1, public: 2 };
const WORD: Record<string, string> = { private: "private", invite: "link only", public: "public" };

/** Sets who can see a thought; for `link`, a new view link (returned). */
async function setVisibility(run: Run, h: string, f: string, v: Visibility): Promise<string | null> {
  const a = await ask(run, "POST", `${thoughtPath(h, f)}/visibility`, { visibility: v === "link" ? "invite" : v });
  if (a.status !== 200) throw refusal(a, run);
  if (v !== "link") return null;
  const l = await ask(run, "POST", `${thoughtPath(h, f)}/links`, { role: "view" });
  if (l.status !== 200) throw refusal(l, run);
  const url = jsonOf(l)?.url;
  if (typeof url !== "string" || !url.startsWith(`${run.cfg.api}/@${h}/${f}?k=`)) throw new CloudRefusal(502, "The service did not give a link.");
  return url;
}

/** Who can see a thought now ("private", "invite", "public"), or null when it is not one of h's. */
async function visibilityOf(run: Run, h: string, f: string): Promise<string | null> {
  const a = await ask(run, "GET", `${thoughtPath(h, f)}/share`);
  const v = a.status === 200 ? jsonOf(a)?.visibility : null;
  return typeof v === "string" && v in RANK ? v : null;
}

const visLine = (v: string, link: string | null) =>
  v === "public" ? "Public: anyone can open it." : v === "invite" ? `Link only: whoever has this link can open it: ${link ?? "(made before; Who can see this in the app makes a new one)"}` : "Private: only you can open it.";

/**
 * A door from a thought to one fewer people may open: its readers see the Tink but cannot go in (a deep Tink shows to
 * them as a plain Tink; a portal or an address opens "not here"). Said for each such door.
 */
async function narrowerDoors(run: Run, h: string, edges: Array<{ from: string; to: string; label: string }>, known: Map<string, string>): Promise<string[]> {
  const out: string[] = [];
  for (const e of edges) {
    for (const f of [e.from, e.to]) if (!known.has(f)) known.set(f, (await visibilityOf(run, h, f)) ?? "missing");
    const a = known.get(e.from)!, b = known.get(e.to)!;
    if (b === "missing" || !(a in RANK) || RANK[b]! >= RANK[a]!) continue;
    out.push(`  ${e.label}: @${h}/${e.from} is ${WORD[a]}, @${h}/${e.to} is ${WORD[b]}. Its readers see the door but cannot go in.`);
  }
  return out;
}

const madeLine = (h: string, url: string) => `An editable thought on @${h}'s Desk: ${url}`;
const CLOUD_ID = /^f-[a-z0-9]{4,}$/;
/** Thoughts posted together, at most. */
const MAX_TREE = 100;

// ---------------------------------------------------------------------------------------------
// From a Field here, with the Fields its doors open (to any depth)

interface Node {
  id: string;
  title: string;
  revision: number;
  clean: FieldDocument;
  files: LocalFile[];
}

/**
 * The Field and every Field here its doors open, each once (cycles and shared ones too), the top first; and, for each
 * door, what it names: a Field of the tree, a thought that is there already ("keep"), or nothing ("missing").
 */
function treeOf(store: FieldStore, rootId: string, h: string, hosts: string[]): { nodes: Node[]; kindOf: (t: DoorTarget) => string } {
  const ids = store.listFields();
  const byName = new Map<string, string>();
  for (const id of ids) for (const k of [id.toLowerCase(), slugify(id)]) if (k && !byName.has(k)) byName.set(k, id);
  const kindOf = (t: DoorTarget): string => {
    if (t.h && t.h !== h) return "keep";
    const id = byName.get(t.name);
    if (id) return `node:${id}`;
    return CLOUD_ID.test(t.name) || t.h === h ? "keep" : "missing";
  };
  const nodes: Node[] = [];
  const seen = new Set<string>([rootId]);
  const queue = [rootId];
  while (queue.length) {
    const id = queue.shift()!;
    const doc = loadField(store, id);
    const clean = withoutMissingFiles(store, doc);
    const { files: refs } = checkedParts(store, clean);
    const files = refs.map((r) => {
      const buf = new Uint8Array(store.getAsset(r.assetId).buffer);
      return { assetId: r.assetId, sha256: sha256(buf), sizeBytes: buf.byteLength, mimeType: r.mimeType };
    });
    const title = (doc.title || id).trim().slice(0, 120) || id;
    const size = Buffer.byteLength(JSON.stringify({ title, field: clean }));
    if (size > KEEP_BYTES) throw new CloudRefusal(413, `The Field ${id}'s Tinks come to ${mbText(size)} (its files apart). An editable thought can be sent from at most ${mbText(KEEP_BYTES)}.`);
    nodes.push({ id, title, revision: doc.revision ?? 0, clean, files });
    for (const t of doorTargets(clean, { hosts })) {
      const k = kindOf(t);
      if (!k.startsWith("node:")) continue;
      const next = k.slice(5);
      if (seen.has(next)) continue;
      if (seen.size >= MAX_TREE) throw new CloudRefusal(413, `This Field's doors open more than ${MAX_TREE} Fields. Post a part at a time.`);
      seen.add(next);
      queue.push(next);
    }
  }
  return { nodes, kindOf };
}

const EMPTY = (name: string) => ({ version: 1, revision: 0, name, cards: [], boxes: [], wires: [] });

export async function postField(store: FieldStore, dataDir: string, fieldId: string, opts: PostOpts = {}): Promise<string[]> {
  const cfg = requireCloud(dataDir);
  const h = cfg.handle;
  const hosts = [new URL(cfg.api).host.toLowerCase()];
  loadField(store, fieldId);
  const { nodes, kindOf } = treeOf(store, fieldId, h, hosts);
  const progress = opts.progress ?? (() => {});
  const root = nodes[0]!;

  return withRun(cfg, async (run) => {
    // Each Field's thought: the one made before (when it is still there), else reserved now, empty and private, so every
    // door has an address before any thought is filled.
    const entries = new Map<string, PostedEntry>();
    for (const n of nodes) {
      let e = opts.again ? null : entryFor(dataDir, n.id, cfg);
      if (e && (await needOf(run, h, e.field, [])) === null) e = null; // deleted on the account since
      if (e) entries.set(n.id, e);
    }
    const lines: string[] = [];
    const rootDone = entries.get(root.id)?.done === true;
    if (!rootDone) {
      for (const n of nodes) {
        if (entries.has(n.id)) continue;
        const a = await ask(run, "POST", `/api/live/${enc(h)}`, { title: n.title, field: EMPTY(n.id) });
        if (a.status !== 200) throw refusal(a, run);
        const field = jsonOf(a)?.field;
        if (typeof field !== "string" || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(field)) throw new CloudRefusal(502, "The service did not say where the thought is.");
        const e: PostedEntry = { api: cfg.api, handle: h, field, url: `${cfg.api}/@${h}/${field}`, revision: n.revision, filled: false, done: false, at: new Date().toISOString() };
        entries.set(n.id, e);
        writePosted(dataDir, n.id, e);
      }
    }
    const addr = (id: string) => (entries.get(id) ? `@${h}/${entries.get(id)!.field}` : null);
    const resolve = (t: DoorTarget) => {
      const k = kindOf(t);
      return k.startsWith("node:") ? (addr(k.slice(5)) ?? "keep") : k;
    };
    // The doors of each Field, pointed; the ones that name nothing; which thought opens which (for who can see what).
    const missing: string[] = [];
    const edges: Array<{ from: string; to: string; label: string }> = [];
    const pointed = new Map<string, FieldDocument>();
    for (const n of nodes) {
      const p = pointDoors(n.clean, resolve, { hosts });
      pointed.set(n.id, p.doc);
      for (const m of p.missing) missing.push(`  in ${n.id}: ${m.door}`);
      const from = entries.get(n.id)?.field;
      for (const t of doorTargets(n.clean, { hosts })) {
        const r = resolve(t);
        const to = r.startsWith("@") ? r.split("/")[1] : t.h === h && CLOUD_ID.test(t.name) ? t.name : !t.h && CLOUD_ID.test(t.name) ? t.name : null;
        if (from && to && to !== from) edges.push({ from, to, label: `${n.id} → ${t.h ? `@${t.h}/` : ""}${t.name}` });
      }
    }
    const mapLines = () => (nodes.length > 1 ? ["Thoughts made, by their names here:", ...nodes.filter((n) => entries.has(n.id)).map((n) => `  ${n.id} → ${entries.get(n.id)!.url}`)] : []);

    if (rootDone) {
      lines.push(`Already ${madeLine(h, entries.get(root.id)!.url).replace(/^An/, "an")}`);
      if (opts.visibility) {
        for (const n of [...nodes].reverse()) if (entries.has(n.id)) {
          const link = await setVisibility(run, h, entries.get(n.id)!.field, opts.visibility);
          if (n === root) lines.push(visLine(opts.visibility === "link" ? "invite" : opts.visibility, link));
        }
      }
      lines.push(...mapLines());
      const notYet = nodes.filter((n) => !entries.has(n.id)).map((n) => n.id);
      if (notYet.length) lines.push(`Not in it (its doors were set before): ${notYet.join(", ")}. To make it again with them: tinking post ${fieldId} --new`);
      else lines.push(`To make another from this Field: tinking post ${fieldId} --new`);
      return lines;
    }

    const rootUrl = entries.get(root.id)!.url;
    const notFinished = (e: unknown): never => {
      const why = e instanceof Error ? e.message : String(e);
      throw new CloudRefusal(e instanceof CloudRefusal ? e.status : 500, `${why} Not finished: ${rootUrl} is there without all of it. Run the same command again to finish it.`);
    };
    const warnings: string[] = [];
    try {
      // Filled (a thought filled before says 409, and stays as it is), then its files; children first.
      for (const n of [...nodes].reverse()) {
        const e = entries.get(n.id)!;
        if (e.done) continue;
        if (!e.filled) {
          const a = await ask(run, "POST", `${thoughtPath(h, e.field)}/fill`, { title: n.title, field: pointed.get(n.id) }, cloudNet.uploadTimeoutMs);
          if (a.status !== 200 && a.status !== 409) throw refusal(a, run);
          e.filled = true;
          e.revision ??= n.revision;
          writePosted(dataDir, n.id, e);
        } else if (e.revision !== undefined && e.revision !== n.revision) {
          warnings.push(`  ${n.id} changed here since its thought was filled: ${e.url} has it as it was (tinking post ${fieldId} --new makes them all again).`);
        }
        const need = await needOf(run, h, e.field, n.files);
        if (need === null) throw new CloudRefusal(404, `${e.url} was deleted while it was being made.`);
        const todo = n.files.filter((x) => need.includes(x.assetId));
        if (todo.length) await sendFiles(run, h, e.field, store, todo, progress);
        const left = await needOf(run, h, e.field, n.files);
        if (left === null) throw new CloudRefusal(404, `${e.url} was deleted while its files were being sent.`);
        if (left.length) throw new CloudRefusal(502, `The service does not hold ${left.length === 1 ? "1 file" : `${left.length} files`} of ${n.id} with the bytes sent.`);
      }
    } catch (e) {
      notFinished(e);
    }
    // Who can see it: the same for every thought made here, the ones inside first.
    const v = opts.visibility ?? "private";
    const known = new Map<string, string>();
    let rootLink: string | null = null;
    const links: string[] = [];
    for (const n of [...nodes].reverse()) {
      const e = entries.get(n.id)!;
      if (e.done && !opts.visibility) continue; // a thought made before for another Field: left as its owner set it
      const link = await setVisibility(run, h, e.field, v);
      known.set(e.field, v === "link" ? "invite" : v);
      if (n === root) rootLink = link;
      else if (link) links.push(`  ${n.id}: ${link}`);
      e.done = true;
      writePosted(dataDir, n.id, e);
    }
    lines.push(madeLine(h, rootUrl));
    lines.push(visLine(v === "link" ? "invite" : v, rootLink));
    lines.push(...mapLines());
    if (links.length) lines.push("Each thought inside has its own view link (the top one's does not open them):", ...links);
    if (missing.length) lines.push("Doors that open nothing, left as they were:", ...missing);
    const narrow = await narrowerDoors(run, h, edges, known);
    if (narrow.length) lines.push("Doors to thoughts fewer people can see:", ...narrow);
    if (warnings.length) lines.push(...warnings);
    const page = readPublished(dataDir)[fieldId];
    if (page) lines.push(`Its fixed page stays at ${page.url} (tinking unpublish ${fieldId} takes it down).`);
    return lines;
  });
}

// ---------------------------------------------------------------------------------------------
// From a fixed page of the account's, with the fixed pages its doors open

interface PageEntry extends PostedEntry {
  map?: Record<string, string>;
  missing?: Array<{ page: string; door: string }>;
}

export async function postPage(dataDir: string, link: string, opts: PostOpts = {}): Promise<string[]> {
  const cfg = requireCloud(dataDir);
  const { origin, handle: h, slug } = parseLink(link);
  if (origin !== cfg.api) throw new CloudRefusal(400, `That page is on ${new URL(origin).host}; you are signed in to ${new URL(cfg.api).host}.`);
  if (h !== cfg.handle) throw new CloudRefusal(403, `That page is @${h}'s. Only its owner can make it an editable thought; sign in as @${h}.`);
  const key = `page:@${h}/${slug}`;
  const page = `${cfg.api}/@${h}/${slug}`;
  const progress = opts.progress ?? (() => {});
  const door = `/api/f/${enc(h)}/${enc(slug)}/thought`;

  return withRun(cfg, async (run) => {
    let entry = (opts.again ? null : entryFor(dataDir, key, cfg)) as PageEntry | null;
    if (entry && (await needOf(run, h, entry.field, [])) === null) entry = null;
    if (entry && !entry.map) entry.map = { [slug]: entry.field };
    const lines: string[] = [];
    if (entry && entry.done) {
      lines.push(`Already ${madeLine(h, entry.url).replace(/^An/, "an")}`);
      if (opts.visibility) {
        for (const [name, f] of Object.entries(entry.map!).reverse()) {
          const l = await setVisibility(run, h, f, opts.visibility);
          if (name === slug) lines.push(visLine(opts.visibility === "link" ? "invite" : opts.visibility, l));
        }
      }
    } else {
      if (!entry) {
        // The page and every fixed page its doors open, reserved as empty private thoughts.
        const a = await ask(run, "POST", door, {}, cloudNet.uploadTimeoutMs);
        if (a.status === 404) throw new CloudRefusal(404, `There is no fixed page at ${page}.`);
        if (a.status !== 200) throw refusal(a, run);
        const j = jsonOf(a);
        const map = j?.map as Record<string, string> | undefined;
        const field = j?.field;
        if (!map || typeof field !== "string" || map[slug] !== field) throw new CloudRefusal(502, "The service did not say where the thoughts are.");
        const missing = Array.isArray(j?.missing) ? (j!.missing as Array<{ page: string; door: string }>).map((m) => ({ page: String(m.page), door: String(m.door) })) : [];
        entry = { api: cfg.api, handle: h, field, url: `${cfg.api}/@${h}/${field}`, map, missing, done: false, at: new Date().toISOString() };
        writePosted(dataDir, key, entry);
      }
      const made = entry;
      for (let rounds = 0; ; rounds++) {
        if (rounds > 500) throw new CloudRefusal(502, "The service kept saying something is left.");
        const a = await ask(run, "POST", door, { map: made.map }, cloudNet.uploadTimeoutMs);
        if (a.status !== 200) {
          const e = refusal(a, run);
          throw new CloudRefusal(e.status, `${e.message} Not finished: ${made.url} is there without all of it. Run the same command again to finish it.`);
        }
        const j = jsonOf(a);
        const left = j?.left, all = j?.files;
        if (typeof left !== "number") throw new CloudRefusal(502, "The service did not say what is left.");
        if (typeof all === "number" && all > 0) progress(`Copied files: ${Math.max(0, all - left)} of ${all}.`);
        if (left <= 0) break;
      }
      const v = opts.visibility ?? "private";
      let rootLink: string | null = null;
      for (const [name, f] of Object.entries(made.map!).reverse()) {
        const l = await setVisibility(run, h, f, v);
        if (name === slug) rootLink = l;
      }
      made.done = true;
      writePosted(dataDir, key, made);
      entry = made;
      lines.push(madeLine(h, made.url));
      lines.push(visLine(v === "link" ? "invite" : v, rootLink));
      lines.push("Not carried over from the fixed page: its upvotes, its comments and its address.");
    }
    const names = Object.keys(entry.map!);
    if (names.length > 1) lines.push("Thoughts made, by their fixed pages:", ...names.map((n) => `  ${cfg.api}/@${h}/${n} → ${cfg.api}/@${h}/${entry!.map![n]}`));
    if (entry.missing?.length) lines.push("Doors that open nothing, left as they were:", ...entry.missing.map((m) => `  in ${m.page}: ${m.door}`));
    if (opts.removePage) {
      for (const n of names) {
        const d = await ask(run, "DELETE", `/api/f/${enc(h)}/${enc(n)}`);
        if (d.status !== 204 && d.status !== 200 && d.status !== 404) throw refusal(d, run);
      }
      lines.push(names.length > 1 ? `The fixed pages are taken down: their addresses show nothing now.` : `The fixed page is taken down: ${page} shows nothing now.`);
    } else {
      lines.push(names.length > 1 ? `The fixed pages stay (--remove-page takes them down).` : `The fixed page stays at ${page} (--remove-page takes it down).`);
    }
    return lines;
  });
}

/** `tinking post <field | address>`: which of the two. */
export async function postCommand(store: FieldStore, dataDir: string, what: string, opts: PostOpts): Promise<string[]> {
  if (opts.visibility !== undefined && !VISIBILITIES.includes(opts.visibility)) throw new CloudRefusal(400, POST_USAGE);
  if (/^https?:\/\//i.test(what)) return postPage(dataDir, what, opts);
  if (opts.removePage) throw new CloudRefusal(400, "--remove-page is for a fixed page's address.");
  if (/\.json$/i.test(what) && fs.existsSync(what)) throw new CloudRefusal(400, `${what} is a file. Make it a Field here first (tinking open ${what}), then post the Field it names.`);
  return postField(store, dataDir, what, opts);
}
