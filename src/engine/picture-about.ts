// What a picture says about itself: the words written into the file (a title, a caption, keywords),
// read with a small hand-written reader. JPEG, PNG, WebP, and HEIC where the words can be found.
// Read: EXIF ImageDescription and XPTitle/XPSubject/XPKeywords (the first directory only), IPTC
// ObjectName/Headline/Caption/Keywords, XMP dc:title/dc:description/dc:subject, PNG tEXt/iTXt
// Title/Description. Never read: where it was taken (GPS, IPTC places) or the camera; nor the
// author's name. Every loop is bounded by the bytes it walks; a broken file gives nothing, never throws.

/**
 * A file's name as it was given (Unicode and spaces kept): its last part only, control characters
 * out, NFC, at most 255 characters. Undefined when nothing is left. Shown as the file's label;
 * the stored id and `name` stay the plain sanitized one.
 */
export function originalFilename(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  let s = (v.split(/[\\/]/).pop() ?? "").replace(/[\x00-\x1f\x7f-\x9f]/g, "").normalize("NFC").slice(0, 255);
  if (/[\ud800-\udbff]$/.test(s)) s = s.slice(0, -1);
  return s.trim() && s !== "." && s !== ".." ? s : undefined;
}

/** The most an `about` keeps. */
export const ABOUT_MAX = 500;

const td = (b: Uint8Array, enc = "utf-8"): string => {
  try {
    return new TextDecoder(enc).decode(b);
  } catch {
    return "";
  }
};
const ascii = (b: Uint8Array, at: number, s: string): boolean => {
  for (let i = 0; i < s.length; i++) if (b[at + i] !== s.charCodeAt(i)) return false;
  return true;
};
const u16 = (b: Uint8Array, i: number, le = false): number => (le ? b[i]! | (b[i + 1]! << 8) : (b[i]! << 8) | b[i + 1]!);
const u32 = (b: Uint8Array, i: number, le = false): number =>
  le ? (u16(b, i + 2, true) * 65536 + u16(b, i, true)) : u16(b, i) * 65536 + u16(b, i + 2);

/** One line of plain text: control characters out, spaces collapsed. */
export function cleanAbout(v: unknown, max = ABOUT_MAX): string {
  if (typeof v !== "string") return "";
  return v.normalize("NFC").replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

/** EXIF: the first directory's words. Its other directories (the camera, GPS) are never opened. */
function tiff(b: Uint8Array, t: number, out: string[]): void {
  if (t + 8 > b.length) return;
  const le = b[t] === 0x49;
  if (!le && b[t] !== 0x4d) return;
  const ifd = t + u32(b, t + 4, le);
  if (ifd + 2 > b.length) return;
  const n = Math.min(u16(b, ifd, le), 400);
  for (let k = 0; k < n; k++) {
    const e = ifd + 2 + k * 12;
    if (e + 12 > b.length) return;
    const tag = u16(b, e, le);
    const xp = tag === 0x9c9b || tag === 0x9c9e || tag === 0x9c9f;
    if (tag !== 0x010e && !xp) continue;
    const count = u32(b, e + 4, le);
    const at = count <= 4 ? e + 8 : t + u32(b, e + 8, le);
    if (count > 65536 || at + count > b.length) continue;
    const v = b.subarray(at, at + count);
    out.push(xp ? td(v, "utf-16le").replace(/\0+$/, "").replace(/;/g, ", ") : td(v).replace(/\0[\s\S]*$/, ""));
  }
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unxml = (s: string): string =>
  s.replace(/<[^>]*>/g, " ").replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) =>
    e[0] === "#" ? String.fromCodePoint(Math.min(parseInt(e.slice(e[1] === "x" || e[1] === "X" ? 2 : 1), e[1] === "x" || e[1] === "X" ? 16 : 10) || 32, 0x10ffff)) : ENT[e.toLowerCase()] ?? m,
  );

/** XMP: dc:title, dc:description (each language's line), dc:subject (the keywords, joined). */
function xmp(s: string, out: string[]): void {
  s = s.slice(0, 262144);
  for (const tag of ["title", "description", "subject"]) {
    const m = new RegExp(`<dc:${tag}\\b[^>]*>([\\s\\S]*?)</dc:${tag}>`).exec(s);
    if (!m) continue;
    const li = [...m[1]!.matchAll(/<rdf:li\b[^>]*>([\s\S]*?)<\/rdf:li>/g)].map((x) => unxml(x[1]!));
    out.push(li.length ? (tag === "subject" ? li.join(", ") : li.join(" ")) : unxml(m[1]!));
  }
}

/** IPTC in a Photoshop block (APP13): ObjectName 2:05, Keywords 2:25, Headline 2:105, Caption 2:120. */
function iptc(b: Uint8Array, out: string[]): void {
  let i = 14;
  const keys: string[] = [];
  while (i + 12 <= b.length && ascii(b, i, "8BIM")) {
    const id = u16(b, i + 4);
    let j = i + 6;
    j += (b[j]! + 2) & ~1;
    if (j + 4 > b.length) return;
    const size = u32(b, j);
    const d = b.subarray(j + 4, Math.min(b.length, j + 4 + size));
    if (id === 0x0404) {
      for (let p = 0; p + 5 <= d.length && d[p] === 0x1c; ) {
        const rec = d[p + 1], set = d[p + 2], len = u16(d, p + 3);
        if (len & 0x8000) break;
        const v = td(d.subarray(p + 5, p + 5 + len));
        if (rec === 2) {
          if (set === 25) keys.push(v);
          else if (set === 5 || set === 105 || set === 120) out.push(v);
        }
        p += 5 + len;
      }
    }
    i = j + 4 + size + (size & 1);
  }
  if (keys.length) out.push(keys.join(", "));
}

/** The words a picture's file holds about it, joined in one line; "" when it holds none (or cannot be read). */
export function pictureAbout(b: Uint8Array): string {
  const out: string[] = [];
  try {
    if (b[0] === 0xff && b[1] === 0xd8) {
      for (let i = 2, k = 0; i + 4 <= b.length && b[i] === 0xff && k < 2000; k++) {
        const m = b[i + 1]!;
        if (m === 0xd9 || m === 0xda) break;
        if (m === 0xff || m === 0x01 || (m >= 0xd0 && m <= 0xd8)) {
          i += m === 0xff ? 1 : 2;
          continue;
        }
        const len = u16(b, i + 2);
        const s = b.subarray(i + 4, Math.min(b.length, i + 2 + len));
        if (m === 0xe1 && ascii(s, 0, "Exif\0\0")) tiff(s, 6, out);
        // Any other APP1 is read as XMP (its dc: elements are found by name, whatever comes before them).
        else if (m === 0xe1) xmp(td(s), out);
        else if (m === 0xed && ascii(s, 0, "Photoshop 3.0\0")) iptc(s, out);
        i += 2 + len;
      }
    } else if (b[0] === 0x89 && ascii(b, 1, "PNG")) {
      for (let i = 8, k = 0; i + 12 <= b.length && k < 100000; k++) {
        const len = u32(b, i);
        const d = b.subarray(i + 8, Math.min(b.length, i + 8 + len));
        if (ascii(b, i + 4, "tEXt") || ascii(b, i + 4, "iTXt")) {
          const z = d.indexOf(0);
          const key = td(d.subarray(0, Math.max(z, 0)), "latin1");
          if (ascii(b, i + 4, "tEXt")) {
            if (z > 0 && /^(Title|Description)$/.test(key)) out.push(td(d.subarray(z + 1), "latin1"));
          } else if (z > 0 && d[z + 1] === 0) {
            // iTXt, not compressed: keyword, flags, language, translated keyword, then UTF-8 text.
            let p = z + 3;
            for (let n = 0; n < 2 && p > 0; n++) p = d.indexOf(0, p) + 1;
            const v = p > 0 ? td(d.subarray(p)) : "";
            if (key === "XML:com.adobe.xmp") xmp(v, out);
            else if (/^(Title|Description)$/.test(key)) out.push(v);
          }
        } else if (ascii(b, i + 4, "eXIf")) tiff(d, 0, out);
        else if (ascii(b, i + 4, "IEND")) break;
        i += 12 + len;
      }
    } else if (ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP")) {
      for (let i = 12, k = 0; i + 8 <= b.length && k < 10000; k++) {
        const len = u32(b, i + 4, true);
        const d = b.subarray(i + 8, Math.min(b.length, i + 8 + len));
        if (ascii(b, i, "EXIF")) tiff(d, ascii(d, 0, "Exif\0\0") ? 6 : 0, out);
        else if (ascii(b, i, "XMP ")) xmp(td(d), out);
        i += 8 + len + (len & 1);
      }
    } else if (ascii(b, 4, "ftyp")) {
      // HEIC and its kin: the EXIF block and the XMP packet are found by their own marks.
      const e = findBytes(b, "Exif\0\0");
      if (e >= 0) tiff(b, e + 6, out);
      const x = findBytes(b, "<x:xmpmeta");
      if (x >= 0) xmp(td(b.subarray(x, x + 262144)), out);
    }
  } catch {
    // A broken file says what was read before the break.
  }
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const raw of out) {
    const v = cleanAbout(raw);
    // Words a camera writes by itself say nothing about the picture.
    if (!v || /DIGITAL CAMERA|^[A-Z0-9]+ DSC$|^Exif_JPEG|^(default|image|picture|untitled)$/i.test(v)) continue;
    const key = v.toLowerCase();
    if ([...seen].some((s) => s.includes(key))) continue;
    seen.add(key);
    parts.push(v);
  }
  return cleanAbout(parts.join(" · "));
}

function findBytes(b: Uint8Array, s: string): number {
  const c = s.charCodeAt(0);
  for (let i = b.indexOf(c); i >= 0 && i + s.length <= b.length; i = b.indexOf(c, i + 1)) if (ascii(b, i, s)) return i;
  return -1;
}
