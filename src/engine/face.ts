// A Tink's face: what a person sees of it in a list (a thought by its anchor's face, a Tink by its own).
// The same rules as the service's `faceOf` (src/face.js there): the first line of its words, 60 characters at
// most; a picture's own title (for its owner) or its file name made readable; a sound, video or file by its
// readable name; "Empty Tink"; else "Tink" and the end of its id. Never a [[file:…]] token, a hash or a path.
// Pure: no Node, no DOM.
import { plainLine } from "./headline.js";

export type FaceKind = "text" | "picture" | "sound" | "video" | "file" | "empty";
export interface Face {
  kind: FaceKind;
  words: string;
  /** The picture (or the file) it shows, by its id. */
  assetId?: string;
  textStyle?: unknown;
}

interface FaceCard {
  id?: string;
  text?: string;
  meta?: {
    textStyle?: unknown;
    attachments?: Array<{ assetId?: string; name?: string; originalName?: string; mimeType?: string; kind?: string; about?: string; missing?: boolean }>;
  } | null;
}

const TOKEN = /\[\[(?:file|asset|field)[^\]]{0,400}\]\]/gi;
const KIND: Record<string, FaceKind> = { image: "picture", audio: "sound", video: "video" };

/** A file's name as words: no folder, no leading hash, no extension; - and _ as spaces. */
export function readableName(name: string | undefined): string {
  return String(name || "")
    .replace(/[\u0000-\u001f\u007f]+/g, "")
    .replace(/^.*[\\/]/, "")
    .replace(/^[0-9a-f]{10}-/, "")
    .replace(/\.[A-Za-z0-9]{1,5}$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * A name a camera, a phone or a paste gave a file, not a person: "image", "IMG 1234", "Screenshot 2026 12 13 at
 * 10.22.33", "PXL 20261213", a number. Read as no words at all: a face never shows a file name nobody chose.
 */
const GIVEN = /^(?:image|img|photo|picture|pic|pxl|dsc[nf]?|dcim|mvimg|vid|screenshot|screen ?shot|screen recording|pasted(?: image| file)?|clipboard|untitled|blob|file|download|audio|sound|recording|voice(?: memo| note)?|video|movie|clip|scan|document|doc|attachment|wa|signal|whatsapp image)?[\s\d_.:()+-]*(?:at[\s\d_.:apm-]*)?$/i;
/** A file's name as words, or "" when no person chose it. */
export function chosenName(name: string | undefined): string {
  const r = readableName(name);
  return GIVEN.test(r) ? "" : r;
}

const cut = (s: string, n = 60) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** Any text with its file tokens as readable names: a search line, a snippet. */
export function faceWords(text: string): string {
  return text.replace(/\[\[(?:file|asset):(?:assets\/)?([^\]]{0,300})\]\]/gi, (_m, n: string) => chosenName(n)).replace(TOKEN, " ");
}

/** The first line of words a person would read (no file token, no command word alone). */
function firstWords(text: string): string {
  for (const raw of text.slice(0, 4000).split("\n", 40)) {
    const l = plainLine(raw.replace(TOKEN, " "));
    if (!l) continue;
    // "/compute avg gap" reads "avg gap"; "/data" alone stays "/data".
    return l.replace(/^[/?]\S+\s+(?=\S)/, "");
  }
  return "";
}

export function faceOf(card: FaceCard | null | undefined): Face {
  if (!card) return { kind: "empty", words: "Empty Tink" };
  const ts = card.meta?.textStyle;
  const all = (card.meta?.attachments ?? []).filter((a) => a && typeof a.assetId === "string");
  // One that never arrived still says what kind of Tink it is; it shows no picture.
  const att = all.find((a) => !a.missing) ?? all[0];
  const words = firstWords(String(card.text || ""));
  if (att) {
    const kind = KIND[att.kind || ""] ?? (/^image\//.test(att.mimeType || "") ? "picture" : /^audio\//.test(att.mimeType || "") ? "sound" : /^video\//.test(att.mimeType || "") ? "video" : "file");
    const about = kind === "picture" && att.about ? att.about.split(" · ")[0]!.trim() : "";
    // A line that is only the file's own name (as an upload writes it) is not words of the Tink's.
    const own = words && [att.name, att.originalName].some((n) => n && n.toLowerCase() === words.toLowerCase()) ? "" : words;
    const name = own && !GIVEN.test(readableName(own)) ? own : about || chosenName(att.originalName || att.name);
    return { kind, words: cut(name || PREFIX[kind]!), ...(att.missing ? {} : { assetId: att.assetId }), ...(ts ? { textStyle: ts } : {}) };
  }
  if (words) return { kind: "text", words: cut(words), ...(ts ? { textStyle: ts } : {}) };
  return String(card.text || "").trim() ? { kind: "text", words: fallback(card.id) } : { kind: "empty", words: "Empty Tink" };
}

const fallback = (id: string | undefined) => (id ? `Tink ${id.slice(-6)}` : "Tink");

const PREFIX: Partial<Record<FaceKind, string>> = { picture: "Picture", sound: "Sound", video: "Video", file: "File" };

/** A face read aloud: "Picture: ascetic user interfaces, by @tink, 6 Tinks, re-tinked 12 times". */
export function faceLabel(face: Face, o: { by?: string; tinks?: number; retinks?: number } = {}): string {
  const p = PREFIX[face.kind];
  const parts = [p ? `${p}: ${face.words}` : face.words];
  if (o.by) parts.push(`by @${o.by.replace(/^@/, "")}`);
  if (o.tinks !== undefined) parts.push(`${o.tinks} Tink${o.tinks === 1 ? "" : "s"}`);
  if (o.retinks) parts.push(`re-tinked ${o.retinks} time${o.retinks === 1 ? "" : "s"}`);
  return parts.join(", ");
}
