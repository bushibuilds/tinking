// Tink in the app's top-left pill. His mood comes only from the snapshot the canvas already
// has, and changes only when that snapshot changes (never per frame).
import type { EnrichedFieldSnapshot } from "../types.js";

export type TinkMood = "idle" | "thinking" | "eureka";

/** Is anything on the open Field running or queued? */
export function tinkStateFor(snap: Pick<EnrichedFieldSnapshot, "doc" | "activeDispatches">): boolean {
  if ((snap.activeDispatches?.length ?? 0) > 0) return true;
  return snap.doc.cards.some((c) => c.status === "running" || c.status === "queued");
}

/**
 * The next mood: thinking while busy; eureka at the moment the last run finishes (busy, then
 * not); otherwise what he was (eureka ends on its own timer), or idle.
 */
export function nextTinkState(prev: TinkMood, wasBusy: boolean, busy: boolean): TinkMood {
  if (busy) return "thinking";
  if (wasBusy) return "eureka";
  return prev === "thinking" ? "idle" : prev;
}
