// The doors of a thought: every place a Tink names another thought (contract section 59). `tinking post` makes a tree
// of thoughts at new addresses (f-…), so each door is pointed at its thought's new address, and a door that names
// nothing is said, not left broken in silence. The service has the same reading (src/door-names.js there); this
// repo's test/doors.test.ts and the service's test/door-names.test.mjs check the same cases.
//
// The forms a door's target takes (as the app reads them):
//   meta.deep                        "name" or "@h/name" (a deep Tink: Open goes in)
//   [[field:X]] anywhere in the text "name" or "@h/name" (a portal; a /button's target)
//   /portal X (/board, /field, /doorway) as the first line: X slugified, or "@h/X"
//   an address of a thought          https://tinking.app/@h/name[/tink], view.tinking.app, the service's own host,
//                                    …/#view=@h/name or …/app/#view=@h/name, or /@h/name on its own
//   meta.provenance                  forkedFromField / originField without a handle (where a deeper thought came from)
// A name may also be written as a file: name.field.json or ./name.json.
import type { FieldDocument } from "../types.js";

export interface DoorTarget {
  /** The person the door names, or null: the thought's own. */
  h: string | null;
  name: string;
}
/** "@h/f" (its new address), "keep" (followed as it is) or "missing" (nothing is there). */
export type Resolved = string;
export interface MissingDoor {
  cardId: string;
  door: string;
}

const SLASH_PORTAL = /^(\s*\/(?:portal|board|field|doorway)\s+)([^\r\n]+)/i;
const TOKEN = /\[\[field:([^\]\r\n]{1,120})\]\]/g;
const ADDRESS = /(^|[\s(<[“"'])((?:https?:\/\/([a-z0-9.-]+(?::\d+)?))?\/(?:app\/)?(?:#view=)?|#view=)@([a-z0-9][a-z0-9-]{1,30})\/([A-Za-z0-9_-]{1,80})/gi;
const HANDLE = /^[a-z0-9][a-z0-9-]{1,30}$/;

export function slugify(raw: string): string {
  return String(raw).trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
}

export function targetOf(raw: unknown): DoorTarget | null {
  let t = String(raw ?? "").trim().replace(/^\.\//, "").replace(/\.field\.json$|\.json$/i, "");
  const m = /^@([a-z0-9][a-z0-9-]{1,30})\/(.+)$/i.exec(t);
  const h = m ? m[1]!.toLowerCase() : null;
  if (m) t = m[2]!;
  const name = slugify(t);
  return name && name.length <= 80 && (!h || HANDLE.test(h)) ? { h, name } : null;
}

/** Every door of a document pointed anew (a copy), and the doors that lead nowhere (each once per Tink). */
export function pointDoors(
  doc: FieldDocument,
  resolve: (t: DoorTarget) => Resolved,
  { hosts = [] as string[] } = {},
): { doc: FieldDocument; missing: MissingDoor[] } {
  const out = structuredClone(doc) as FieldDocument;
  const missing: MissingDoor[] = [];
  const seen = new Set<string>();
  const miss = (cardId: string, door: string) => {
    const k = `${cardId}\u0000${door}`;
    if (!seen.has(k)) seen.add(k), missing.push({ cardId, door });
  };
  const hostOk = (host: string | undefined) => !host || /^((www|view)\.)?tinking\.app$/i.test(host) || hosts.includes(host.toLowerCase());
  const to = (cardId: string, raw: string, shown: string): string | null => {
    const t = targetOf(raw);
    if (!t) return null;
    const r = resolve(t);
    if (r === "missing") miss(cardId, shown);
    return r === "keep" || r === "missing" ? null : r;
  };
  for (const c of out.cards ?? []) {
    if (typeof c.text === "string" && c.text) {
      let text = c.text.replace(TOKEN, (all, raw: string) => {
        const n = to(c.id, raw, all);
        return n ? `[[field:${n}]]` : all;
      });
      text = text.replace(SLASH_PORTAL, (all, head: string, raw: string) => {
        if (/^\[\[field:/.test(raw.trim())) return all;
        const n = to(c.id, raw, `${head.trim()} ${raw.trim()}`);
        return n ? `${head}${n}` : all;
      });
      text = text.replace(ADDRESS, (all, before: string, lead: string, host: string | undefined, h: string, name: string) => {
        if (!hostOk(host)) return all;
        const n = to(c.id, `@${h}/${name}`, all.slice(before.length));
        return n ? `${before}${lead}${n}` : all;
      });
      c.text = text;
    }
    const m = c.meta;
    if (!m) continue;
    if (typeof m.deep === "string") {
      const n = to(c.id, m.deep, `deep ${m.deep}`);
      if (n) m.deep = n;
    }
    const pv = m.provenance as Record<string, unknown> | undefined;
    if (pv && typeof pv === "object") {
      for (const [fk, hk] of [["forkedFromField", "forkedFromHandle"], ["originField", "originHandle"]] as const) {
        if (typeof pv[fk] !== "string" || pv[hk]) continue;
        const t = targetOf(pv[fk]);
        const r = t ? resolve(t) : "keep";
        if (r !== "keep" && r !== "missing") {
          const [, nh, nf] = /^@([^/]+)\/(.+)$/.exec(r)!;
          pv[hk] = nh;
          pv[fk] = nf;
        }
      }
    }
  }
  return { doc: out, missing };
}

/** The thoughts a document's doors name, each once. */
export function doorTargets(doc: FieldDocument, opts: { hosts?: string[] } = {}): DoorTarget[] {
  const found = new Map<string, DoorTarget>();
  pointDoors(doc, (t) => (found.set(`${t.h ?? ""}/${t.name}`, t), "keep"), opts);
  return [...found.values()];
}
