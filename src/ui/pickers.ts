// The pickers of the app on this computer (a rare part, rare.ts): a dialog with a search field and a list, one of this
// computer's thoughts by its face (Re-tink into, Portal to), and the wall of its Tinks to re-tink one here.
import type { Card } from "../types.js";
import { faceLabel, faceOf, type Face } from "../engine/face.js";
import { faceEl } from "./faces.js";
import { arrowNav, clearable, h } from "./kit.js";
import type { SyncPayload } from "./transport.js";

/** Every thought here by its anchor's face (the engine's field_faces). */
export type ThoughtFace = { id: string; face: Face; tinks: number; updatedAt?: string; title?: string };
/** What the pickers read and do in the page (app.ts). */
export interface Here {
  field(): string;
  faces(): ThoughtFace[] | null;
  loadFaces(): Promise<unknown>;
  src(f: Pick<Face, "assetId">): string | null;
  matches(t: ThoughtFace, q: string): boolean;
  call(body: SyncPayload): Promise<Record<string, unknown>>;
  toast(s: string): void;
  err(e: unknown): string;
  coarse(): boolean;
}

/** A dialog with a search field and a list (the Re-tink and thought pickers). */
export function pickDialog(title: string, placeholder: string, focus = true): { dlg: HTMLDialogElement; input: HTMLInputElement; list: HTMLElement; close: () => void } {
  const prev = document.activeElement as HTMLElement | null;
  const x = h("button", { type: "button", class: "btn", "aria-label": "Close", text: "✕" });
  const input = h("input", { class: "dialog-input", type: "search", placeholder, "aria-label": placeholder, autocomplete: "off" });
  const list = h("div", { class: "menu-list tk-pick", role: "list" });
  const tid = `tk-pick-t-${Math.random().toString(36).slice(2, 7)}`;
  const dlg = h("dialog", { class: "fw-dialog", "aria-labelledby": tid },
    h("div", { class: "dialog-head" }, h("span", { id: tid, text: title }), x),
    h("div", { class: "dialog-body" }, clearable(input as HTMLInputElement), list));
  const close = () => dlg.open && dlg.close();
  x.addEventListener("click", close);
  dlg.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.target === input) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        list.querySelector<HTMLElement>(".menu-row")?.focus();
      } else if (e.key === "Enter") {
        const first = list.querySelector<HTMLButtonElement>(".menu-row");
        if (first) {
          e.preventDefault();
          first.click();
        }
      }
      return;
    }
    if (e.key === "ArrowUp" && document.activeElement === list.querySelector(".menu-row")) {
      e.preventDefault();
      input.focus();
      return;
    }
    arrowNav(list, ".menu-row", e);
  });
  dlg.addEventListener("click", (e) => e.target === dlg && close());
  dlg.addEventListener("close", () => (dlg.remove(), prev?.focus?.()));
  document.body.append(dlg);
  dlg.showModal();
  if (focus) input.focus();
  else x.focus();
  return { dlg, input, list, close };
}
const faceRow = (face: Face, src: string | null, sub: string, run: () => void, label = faceLabel(face)): HTMLButtonElement => {
  const b = h("button", { type: "button", class: "menu-row tk-face-row", role: "listitem", "aria-label": sub ? `${label}, ${sub}` : label }, faceEl(face, src), sub ? h("span", { class: "tk-face-s", text: sub }) : null);
  b.addEventListener("click", run);
  return b;
};

/** One of this computer's thoughts, picked by its face (the local app's Re-tink and Portal). */
export function pickThought(a: Here, title: string, onPick: (id: string) => void, fresh?: () => void): void {
  const { input, list, close } = pickDialog(title, "Search your thoughts");
  const draw = () => {
    const q = input.value.trim().toLowerCase();
    const faces = a.faces();
    const shown = (faces ?? []).filter((t) => t.id !== a.field() && a.matches(t, q));
    list.replaceChildren(
      ...(fresh && !q ? [faceRow({ kind: "text", words: "A new thought" }, null, "", () => (close(), fresh()))] : []),
      ...shown.slice(0, 60).map((t) => faceRow(t.face, a.src(t.face), `${t.tinks} Tink${t.tinks === 1 ? "" : "s"}`, () => (close(), onPick(t.id)), faceLabel(t.face, { tinks: t.tinks }))),
    );
    if (!faces) list.append(h("div", { class: "menu-empty", text: "Loading thoughts…" }));
    else if (!shown.length && !(fresh && !q)) list.append(h("div", { class: "menu-empty", text: q ? "No thought with those words." : "You have no other thoughts yet." }));
  };
  input.addEventListener("input", draw);
  draw();
  void a.loadFaces().then(draw);
}

/** Create's Re-tink (P) on this computer: its Tinks as they look, the thoughts changed last first, each one's newest first. */
export function retinkWall(a: Here, land: (it: { handle: string; field: string; cardId: string }) => void): void {
  const { input, list, close } = pickDialog("Re-tink a Tink here", "Words, a file’s name, “photo”", !a.coarse());
  list.classList.add("tk-wall");
  const kinds = h("div", { class: "tk-kinds", role: "group", "aria-label": "Kind" });
  list.before(kinds);
  type W = { field: string; title: string; card: Card; face: Face; kind: string; find: string };
  let all: W[] | null = null;
  let want = "";
  const KW: Record<string, RegExp> = { pictures: /^(photos?|pictures?|images?|pics?)$/, media: /^(voice|sounds?|audio|videos?|clips?)$/, files: /^(files?|pdfs?|documents?)$/, sketches: /^(sketch(es)?|drawings?)$/ };
  const draw = () => {
    const q = input.value.trim().toLowerCase();
    const shown = (all ?? []).filter((w) => (!want || w.kind === want) && (!q || w.find.includes(q) || KW[w.kind]?.test(q)));
    const have = new Set((all ?? []).map((w) => w.kind));
    kinds.replaceChildren(...[["", "All"], ["words", "Words"], ["pictures", "Pictures"], ["media", "Voice and video"], ["files", "Files"], ["sketches", "Sketches"]]
      .filter(([k]) => !k || have.has(k!) || k === want).map(([k, label]) => {
        const b = h("button", { type: "button", class: "btn", "aria-pressed": String(want === k), text: label! });
        b.addEventListener("click", () => ((want = k!), draw()));
        return b;
      }));
    kinds.hidden = kinds.childElementCount < 3;
    list.replaceChildren(...shown.slice(0, 120).map((w) => faceRow(w.face, a.src(w.face), w.field === a.field() ? "In this thought" : w.title, () => (close(), land({ handle: "", field: w.field, cardId: w.card.id })))));
    if (!all) list.append(h("div", { class: "menu-empty", text: "Loading Tinks…" }));
    else if (!shown.length) {
      const out = h("button", { type: "button", class: "menu-row", text: q ? "Clear the search" : "Show all kinds" });
      out.addEventListener("click", () => ((input.value = ""), (want = ""), draw(), input.focus()));
      list.append(h("div", { class: "menu-empty", text: all.length ? (q ? `Nothing matches “${input.value.trim()}”.` : "None of this kind yet.") : "You have no Tinks yet." }), ...(all.length ? [out] : []));
    }
  };
  input.addEventListener("input", draw);
  draw();
  void a.call({ action: "wall", field: a.field(), limit: 600 }).then((r) => {
    all = [];
    for (const x of (Array.isArray(r.tinks) ? r.tinks : []) as Array<{ field: string; title: string; card: Card }>) {
      const face = faceOf(x.card);
      if (face.kind === "empty") continue;
      const names = (x.card.meta?.attachments ?? []).map((n) => `${n.originalName ?? ""} ${n.name}`).join(" ");
      const kind = face.kind === "picture" ? "pictures" : face.kind === "sound" || face.kind === "video" ? "media" : face.kind === "file" ? "files" : x.card.meta?.sketch ? "sketches" : "words";
      all.push({ ...x, face, kind, find: `${face.words}\n${x.card.text}\n${names}\n${x.title}`.toLowerCase() });
    }
    draw();
  }, (e) => a.toast(a.err(e)));
}
