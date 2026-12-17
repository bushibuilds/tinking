// A face in a list (point 23): a picture's small copy, or a mark for a sound, video or file, then its words
// in the Tink's own typeface. The words come from the engine's faceOf (the same rules as the service's).
import type { Face } from "../engine/face.js";
import { h } from "./kit.js";

const MARK: Partial<Record<Face["kind"], string>> = { picture: "▣", sound: "♪", video: "▶", file: "▤" };

/** A face as one element: [picture or mark] words. `src` is the picture's address, when it has one. */
export function faceEl(face: Face, src: string | null, cls = "tk-face"): HTMLElement {
  const preset = (face.textStyle as { preset?: string } | undefined)?.preset;
  const words = h("span", { class: `tk-face-w${preset ? ` tsp-${preset}` : ""}`, text: face.words });
  const mark = face.kind === "picture" && src
    ? h("img", { class: "tk-face-p", src, alt: "", loading: "lazy", decoding: "async" })
    : MARK[face.kind] ? h("span", { class: "tk-face-m", "aria-hidden": "true", text: MARK[face.kind]! }) : null;
  // A picture whose file never arrived shows the picture's mark, never a broken image.
  if (mark instanceof HTMLImageElement) mark.onerror = () => mark.replaceWith(h("span", { class: "tk-face-m", "aria-hidden": "true", text: MARK.picture! }));
  return h("span", { class: cls }, mark, words);
}
