// The anchor of a thought: the Tink that sets its stage. The one the owner chose (`anchorTinkId`)
// while it is there; otherwise the oldest Tink (the first made), so when the anchor is deleted the
// next oldest takes its place. A Tink someone else added (open collaboration: `meta.collaborator`)
// is the anchor only when the owner chose it: a thought with only those has none ("Empty thought").
// Pure: no Node, no DOM.

interface AnchorCard {
  id: string;
  createdAt?: string;
  meta?: { collaborator?: unknown };
}

/** The anchor Tink of a document, or undefined when it has no Tinks. */
export function anchorOf<C extends AnchorCard>(doc: { anchorTinkId?: string; cards: readonly C[] }): C | undefined {
  const cards = doc.cards;
  if (doc.anchorTinkId) {
    for (const c of cards) if (c.id === doc.anchorTinkId) return c;
  }
  let best: C | undefined;
  for (const c of cards) {
    if (c.meta?.collaborator) continue;
    // A Tink with no time is taken as made last; equal times keep the order they are stored in.
    if (!best || (c.createdAt || "~") < (best.createdAt || "~")) best = c;
  }
  return best;
}

/** A deep Tink's target: a Field id, or @handle/field for one in the cloud (as a [[field:…]] link holds). */
const DEEP_RE = /^(?:@[a-z0-9][a-z0-9-]{1,30}\/)?[a-z0-9][a-z0-9_-]{0,79}$/;

export function cleanDeep(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = v.trim().toLowerCase();
  return DEEP_RE.test(t) ? t : undefined;
}
