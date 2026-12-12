// The order a visitor walks through a Field. Pure: no Node, no DOM.
//
// Start at the top-most Tink whose first line is a `# ` heading, else the top-left-most Tink.
// Walk depth-first along wires (from -> to), taking several targets in order of y, then x. A
// Tink with `meta.sourceStepId` comes right after its source. When the walk runs out, carry on
// from the next unvisited Tink in reading position (rows by y with a 60 px tolerance, then x).

export interface OrderCard {
  id: string;
  x: number;
  y: number;
  text?: string;
  meta?: { sourceStepId?: string; sourceTurn?: number } | null;
}

export interface OrderWire {
  fromId: string;
  toId: string;
}

const ROW_TOLERANCE = 60;

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const byYX = (a: OrderCard, b: OrderCard) =>
  n(a.y) - n(b.y) || n(a.x) - n(b.x) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Cards in reading position: rows by y (a row holds what starts within 60 px of its first), then x. */
function readingPosition(cards: OrderCard[]): OrderCard[] {
  const sorted = [...cards].sort(byYX);
  const out: OrderCard[] = [];
  let row: OrderCard[] = [];
  let rowY = 0;
  const flush = () => {
    row.sort((a, b) => n(a.x) - n(b.x) || n(a.y) - n(b.y) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    out.push(...row);
    row = [];
  };
  for (const c of sorted) {
    if (row.length && n(c.y) - rowY > ROW_TOLERANCE) flush();
    if (!row.length) rowY = n(c.y);
    row.push(c);
  }
  flush();
  return out;
}

/** Every card id, once, in the order a visitor walks through them. Same input, same order. */
export function readingOrder(p: { cards: OrderCard[]; wires: OrderWire[] }): string[] {
  const seen = new Set<string>();
  const cards = (p.cards ?? []).filter((c) => typeof c?.id === "string" && !seen.has(c.id) && !!seen.add(c.id));
  if (!cards.length) return [];
  const byId = new Map(cards.map((c) => [c.id, c]));
  const reading = readingPosition(cards);
  const rank = new Map(reading.map((c, i) => [c.id, i]));

  // Answer Tinks under their source, by turn then reading position.
  const answers = new Map<string, OrderCard[]>();
  for (const c of cards) {
    const src = c.meta?.sourceStepId;
    if (typeof src === "string" && src !== c.id && byId.has(src)) {
      const list = answers.get(src) ?? [];
      list.push(c);
      answers.set(src, list);
    }
  }
  for (const list of answers.values()) {
    list.sort((a, b) => n(a.meta?.sourceTurn) - n(b.meta?.sourceTurn) || rank.get(a.id)! - rank.get(b.id)!);
  }
  const hasSource = (c: OrderCard) => {
    const src = c.meta?.sourceStepId;
    return typeof src === "string" && src !== c.id && byId.has(src);
  };

  const targets = new Map<string, OrderCard[]>();
  for (const w of p.wires ?? []) {
    const to = byId.get(w?.toId);
    if (!to || !byId.has(w.fromId) || w.fromId === w.toId) continue;
    const list = targets.get(w.fromId) ?? [];
    if (!list.includes(to)) list.push(to);
    targets.set(w.fromId, list);
  }
  for (const list of targets.values()) list.sort(byYX);

  const visited = new Set<string>();
  const order: string[] = [];
  const walk = (start: string) => {
    const stack = [start];
    while (stack.length) {
      const id = stack.pop()!;
      if (visited.has(id)) continue;
      visited.add(id);
      order.push(id);
      // Answers come right after their source; then the wire targets, depth first.
      const next = [...(answers.get(id) ?? []), ...(targets.get(id) ?? []).filter((t) => !hasSource(t) || t.meta!.sourceStepId === id)];
      for (let i = next.length - 1; i >= 0; i--) if (!visited.has(next[i]!.id)) stack.push(next[i]!.id);
    }
  };

  const heading = [...cards].sort(byYX).find((c) => /^# /.test((c.text ?? "").split("\n", 1)[0] ?? ""));
  walk((heading ?? reading.find((c) => !hasSource(c)) ?? reading[0]!).id);
  // Two places in the reading, each only ever moving on (what is visited stays visited), so a Field of
  // many unconnected Tinks is read in one pass, not once per Tink.
  let free = 0;
  let any = 0;
  for (;;) {
    // The next unvisited Tink in reading position whose source (if any) is not waiting to place it.
    while (free < reading.length && (visited.has(reading[free]!.id) || hasSource(reading[free]!))) free++;
    while (any < reading.length && visited.has(reading[any]!.id)) any++;
    const next = reading[free] ?? reading[any];
    if (!next) break;
    walk(next.id);
  }
  return order;
}
