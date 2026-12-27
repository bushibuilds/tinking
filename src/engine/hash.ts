import { createHash } from "./host.js";
import type { Box, Card, FieldDocument, ParsedCard, TrustState, Wire } from "../types.js";
import { parseCard } from "./parser.js";

const MAX_HASH_CACHE = 65_536;
const MAX_HASH_CACHE_LEN = 16_384;
const hashCache = new Map<string, string>();

export function sha256(input: string): string {
  if (input.length <= MAX_HASH_CACHE_LEN) {
    const cached = hashCache.get(input);
    if (cached !== undefined) return cached;
    const digest = createHash("sha256").update(input, "utf8").digest("hex");
    if (hashCache.size >= MAX_HASH_CACHE) {
      // Evict oldest half in O(N/2) amortized O(1)
      let drop = MAX_HASH_CACHE >> 1;
      for (const k of hashCache.keys()) {
        hashCache.delete(k);
        if (--drop <= 0) break;
      }
    }
    hashCache.set(input, digest);
    return digest;
  }
  return createHash("sha256").update(input, "utf8").digest("hex");
}

export interface DocLookupIndex {
  cardById: Map<string, Card>;
  boxById: Map<string, Box>;
  boxTrustedHashById: Map<string, string>;
}

export function buildDocLookupIndex(doc: FieldDocument): DocLookupIndex {
  const cardById = new Map<string, Card>();
  const boxById = new Map<string, Box>();
  const boxMembers = new Map<string, Card[]>();

  for (const box of doc.boxes) {
    boxById.set(box.id, box);
  }
  for (const card of doc.cards) {
    cardById.set(card.id, card);
    if (card.boxId && boxById.has(card.boxId)) {
      let arr = boxMembers.get(card.boxId);
      if (!arr) {
        arr = [];
        boxMembers.set(card.boxId, arr);
      }
      arr.push(card);
    }
  }

  const boxTrustedHashById = new Map<string, string>();
  for (const box of doc.boxes) {
    const members = boxMembers.get(box.id);
    if (!members || members.length === 0) {
      boxTrustedHashById.set(box.id, sha256("[]"));
      continue;
    }
    const trusted = members
      .filter(
        (c) =>
          c.author === "user" ||
          (c.adoptedHash !== null && c.adoptedHash === sha256(c.text)),
      )
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((c) => `${c.id}:${sha256(c.text)}`);
    boxTrustedHashById.set(box.id, sha256(JSON.stringify(trusted)));
  }

  return { cardById, boxById, boxTrustedHashById };
}

/**
 * A step that only works on the page: `/compute`, `?`, and `/data` in its own words (no `file:`, no
 * attachment). It reads no file, host, command or AI, and where it is someone else's it is worked out
 * counted and with no pattern (runtime.ts guardOf).
 */
export function pageStep(card: Card, p: ParsedCard = parseCard(card.text)): boolean {
  return p.kind === "compute" || p.kind === "condition" || (p.kind === "data" && !p.dataFile && !card.meta?.attachments?.length);
}

export function computeCardTrust(card: Card, parsed?: ParsedCard): TrustState {
  if (card.author === "user") {
    return "owner";
  }
  const p = parsed ?? parseCard(card.text);
  // A note, or a page step from a file or a link: it reaches nothing outside, so it waits for no Adopt.
  // Its words stay someone else's (isStrangersCard): an AI reads them as data.
  if (!p.isActionable || (card.author === "imported" && pageStep(card, p))) {
    return "adopted";
  }
  if (!card.adoptedHash) {
    return "proposal";
  }
  if (card.adoptedHash === sha256(card.text)) {
    return "adopted";
  }
  return "changed_since_adopted";
}

export function fingerprintWire(
  doc: FieldDocument,
  wire: Wire,
  index?: DocLookupIndex,
): string {
  let sourceTextHash = "";
  const sourceCard = index
    ? index.cardById.get(wire.fromId)
    : doc.cards.find((c) => c.id === wire.fromId);
  if (sourceCard) {
    sourceTextHash = sha256(sourceCard.text);
  } else {
    const sourceBox = index
      ? index.boxById.get(wire.fromId)
      : doc.boxes.find((b) => b.id === wire.fromId);
    if (sourceBox) {
      if (index) {
        sourceTextHash = index.boxTrustedHashById.get(sourceBox.id) ?? sha256("[]");
      } else {
        const members = doc.cards
          .filter((c) => c.boxId === sourceBox.id)
          .filter(
            (c) =>
              c.author === "user" ||
              (c.adoptedHash !== null && c.adoptedHash === sha256(c.text)),
          )
          .sort((a, b) => a.id.localeCompare(b.id))
          .map((c) => `${c.id}:${sha256(c.text)}`);
        sourceTextHash = sha256(JSON.stringify(members));
      }
    }
  }

  const targetCard = index
    ? index.cardById.get(wire.toId)
    : doc.cards.find((c) => c.id === wire.toId);
  const targetTextHash = targetCard ? sha256(targetCard.text) : "";

  return sha256(
    JSON.stringify({
      fromId: wire.fromId,
      toId: wire.toId,
      kind: wire.kind,
      label: wire.label,
      sourceTextHash,
      targetTextHash,
    }),
  );
}

export function computeWireTrust(
  doc: FieldDocument,
  wire: Wire,
  index?: DocLookupIndex,
): TrustState {
  if (wire.author === "user") {
    return "armed";
  }
  if (wire.kind === "context" && !wire.live) {
    return "armed";
  }
  // A wire from a file or a link into one of its own page steps carries data on the page, and nothing further:
  // into a Tink of the person's own (one they edited), it waits for their Adopt like any other.
  if (wire.author === "imported" && wire.kind !== "loop") {
    const to = index ? index.cardById.get(wire.toId) : doc.cards.find((c) => c.id === wire.toId);
    if (to && to.author === "imported" && pageStep(to)) return "armed";
  }
  if (!wire.armedHash) {
    return "unarmed";
  }
  if (wire.armedHash === fingerprintWire(doc, wire, index)) {
    return "armed";
  }
  return "disarmed_by_change";
}
