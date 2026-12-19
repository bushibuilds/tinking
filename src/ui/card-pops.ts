// What a Tink that runs says about itself, in the one shared popover (a rare part, rare.ts): its status (the stamp),
// what it sees (the scope chip) and its last run (the receipt).
import type { Card } from "../types.js";
import { receiptDetail, scopeChip, stampInfo, type CardScope, type ScopeMode } from "./hints.js";
import { openInstallDialog } from "./install.js";
import { closePopover, h, openPopover } from "./kit.js";
import { LIVE, liveInfo } from "./live.js";
import type { RenderHandlers } from "./render.js";
import type { ClientSpatialIndex } from "./spatial-index.js";

/** What the popovers read and do in the page (app.ts). */
export interface PopHere {
  si: ClientSpatialIndex;
  title(id: string): string | undefined;
  handlers: RenderHandlers;
  /** An agent's name as people read it. */
  who(author: string): string;
  scope(card: Card): CardScope | undefined;
  /** It stays open until closed (a press), or goes when the pointer leaves (a hover). */
  pinned(on: boolean): void;
}

function cardTitle(a: PopHere, id: string): string {
  const box = a.si.boxById.get(id);
  if (box) return `Box: ${box.title || "Box"}`;
  const t = a.title(id) || a.si.cardById.get(id)?.text.split("\n")[0] || id;
  return t.length > 60 ? `${t.slice(0, 59)}…` : t;
}

export function stampPop(a: PopHere, stamp: HTMLElement, pinned: boolean): void {
  const card = a.si.cardById.get(stamp.dataset.stampCard || "");
  if (!card) return;
  const who = card.author === "imported" ? "imported" : card.author && card.author !== "user" ? a.who(card.author) : "An agent";
  const info = stampInfo(stamp.dataset.stamp as Card["status"] | "needs_install", who, card.lastError);
  // A Field in the cloud runs nothing that needs a computer, and says so.
  if (__SITE__ && LIVE && stamp.dataset.stamp === "needs_install") info.sentence = "This Tink runs on your own computer: there, turn on Run my cloud Tinks in Tinking (or tinking runner on), then press Run. It asks you there before it runs anything.";
  if (!info.sentence) return;
  openPopover(stamp, (el) => {
    el.append(h("p", { text: info.sentence }));
    const act = info.action;
    if (act && !(__SITE__ && LIVE && liveInfo.role === "collab" && act.id === "adopt")) {
      const b = h("button", { type: "button", class: "btn primary", text: act.label });
      b.addEventListener("click", () => {
        closePopover();
        if (__SITE__ && act.id === "install") openInstallDialog();
        else if (act.id === "run") a.handlers.onRunCard(card.id);
        else if (act.id === "adopt") a.handlers.onAdoptCard(card);
        else a.handlers.onCancelCard(card.id);
      });
      el.append(b);
    }
  }, "What this status means");
  a.pinned(pinned);
}

function scopeMembers(a: PopHere, card: Card, mode: ScopeMode): { ids: string[]; total: number } {
  const ids: string[] = [];
  let total = 0;
  const take = (id: string) => {
    if (id === card.id) return;
    total++;
    if (ids.length < 50) ids.push(id);
  };
  if (mode === "wired") {
    for (const w of a.si.getIncidentWires(card.id)) if (w.toId === card.id) take(w.fromId);
  } else if (mode === "box" && card.boxId) {
    for (const id of a.si.membersByBoxId.get(card.boxId) ?? []) take(id);
  } else if (mode === "field") {
    for (const id of a.si.cardById.keys()) {
      if (ids.length >= 50) {
        total = a.si.cardById.size - (a.si.cardById.has(card.id) ? 1 : 0);
        break;
      }
      take(id);
    }
  }
  return { ids, total };
}

export function scopePop(a: PopHere, anchor: HTMLElement): void {
  const card = a.si.cardById.get(anchor.dataset.scopeCard || "");
  const scope = card ? a.scope(card) : undefined;
  if (!card || !scope) return;
  const { ids, total } = scopeMembers(a, card, scope.mode);
  openPopover(anchor, (el) => {
    el.append(h("p", { class: "pop-title", text: scopeChip(scope) }));
    if (ids.length) {
      const ul = h("ul", { class: "pop-list" });
      for (const id of ids) ul.append(h("li", { text: cardTitle(a, id) }));
      if (total > ids.length) ul.append(h("li", { class: "pop-more", text: `and ${total - ids.length} more` }));
      el.append(ul);
    }
    const choices = h("div", { class: "pop-choices", role: "group", "aria-label": "What it sees" });
    const opts: Array<[ScopeMode, string]> = [["none", "Nothing else"], ["wired", "Wired Tinks"], ["box", "This box"], ["field", "Everything here"]];
    for (const [mode, label] of opts) {
      const b = h("button", { type: "button", class: "seg-btn", "aria-pressed": String(mode === scope.mode), text: label });
      if (mode === "box" && !card.boxId) {
        b.disabled = true;
        b.title = "This Tink is not in a box";
      }
      b.addEventListener("click", () => {
        closePopover();
        a.handlers.onAgentSpecChange(card, { sees: mode });
      });
      choices.append(b);
    }
    el.append(choices);
  }, "What this Tink sees");
  a.pinned(true);
}

export function receiptPop(a: PopHere, anchor: HTMLElement): void {
  const card = a.si.cardById.get(anchor.dataset.receiptCard || "");
  const r = card?.meta?.receipt;
  if (!card || !r) return;
  openPopover(anchor, (el) => {
    el.append(h("p", { text: receiptDetail(r) }));
    if (card.meta?.sessionId || r.sessionId) {
      const b = h("button", { type: "button", class: "btn", text: "Start a new session" });
      b.title = "The next run starts fresh instead of continuing this conversation";
      b.addEventListener("click", () => {
        closePopover();
        a.handlers.onResetSession(card.id);
      });
      el.append(b);
    }
  }, "Run details");
  a.pinned(true);
}
