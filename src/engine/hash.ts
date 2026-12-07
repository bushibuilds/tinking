import { createHash } from "node:crypto";
import type { Card, FieldDocument, ParsedCard, TrustState, Wire } from "../types.js";
import { parseCard } from "./parser.js";

export function sha256(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

export function computeCardTrust(card: Card, parsed?: ParsedCard): TrustState {
  if (card.author === "user") {
    return "owner";
  }
  const p = parsed ?? parseCard(card.text);
  if (!p.isActionable) {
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

export function fingerprintWire(doc: FieldDocument, wire: Wire): string {
  let sourceTextHash = "";
  const sourceCard = doc.cards.find((c) => c.id === wire.fromId);
  if (sourceCard) {
    sourceTextHash = sha256(sourceCard.text);
  } else {
    const sourceBox = doc.boxes.find((b) => b.id === wire.fromId);
    if (sourceBox) {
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

  const targetCard = doc.cards.find((c) => c.id === wire.toId);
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

export function computeWireTrust(doc: FieldDocument, wire: Wire): TrustState {
  if (wire.author === "user") {
    return "armed";
  }
  if (wire.kind === "context") {
    return "armed";
  }
  if (!wire.armedHash) {
    return "unarmed";
  }
  if (wire.armedHash === fingerprintWire(doc, wire)) {
    return "armed";
  }
  return "disarmed_by_change";
}
