// A docs example run by the engine: the block (field-block.ts) becomes a Field in an engine with
// no computer under it (the docs check and the docs page both swap in host-browser.ts, so nothing
// here can reach a shell, an AI or the network), and its Tinks are run the way a Field runs when it
// is opened: every Tink counts as changed, so data, tables, /compute, ? and /ask settle.
import { FieldStore } from "../engine/runtime.js";
import { enrichWithRuntime } from "../mcp/sync.js";
import { effectiveCardWidth } from "../ui/spatial-index.js";
import type { Card, EnrichedFieldSnapshot } from "../types.js";
import { blockToFieldFile, parseFieldBlock, type BlockCard, type FieldBlock } from "./field-block.js";

/** The width the canvas draws a Tink of this text at (some kinds are drawn wider). */
export function drawnWidth(c: BlockCard): number {
  return effectiveCardWidth({ text: c.text, w: c.w ?? 248, meta: c.w ? { userResized: true } : {} } as unknown as Card);
}

export interface Example {
  block: FieldBlock;
  /** The Field file this example is, for "Open in Tinking". */
  file: Record<string, unknown>;
  /** Its id in the store. */
  field: string;
}

/** Puts the example into the store as the project's own Field (its Tinks keep their authors) and runs it. */
export async function seedExample(store: FieldStore, src: string, title: string, narrow = false): Promise<Example> {
  const block = parseFieldBlock(src);
  const { file } = blockToFieldFile(block, { title, widthOf: drawnWidth, narrow });
  const { id, doc } = store.seedTrustedField(JSON.stringify(file), title);
  await store.reactToChange(id, { changedCardIds: doc.cards.map((c) => c.id), origin: "edit", cwd: "/" });
  return { block, file, field: id };
}

/** Each of the block's other thoughts (inside a deep Tink, where a re-tink came from), run as the first is. */
export async function seedInner(store: FieldStore, src: string, title: string): Promise<string[]> {
  const block = parseFieldBlock(src);
  const ids: string[] = [];
  for (const [name, b] of Object.entries(block.inner ?? {})) {
    const { file } = blockToFieldFile(b, { title: b.title ?? name, widthOf: drawnWidth });
    const { id, doc } = store.seedTrustedField(JSON.stringify(file), `${title}-${name}`);
    await store.reactToChange(id, { changedCardIds: doc.cards.map((c) => c.id), origin: "edit", cwd: "/" });
    ids.push(id);
  }
  return ids;
}

export function snapshotOf(store: FieldStore, field: string): EnrichedFieldSnapshot {
  return enrichWithRuntime(store, field);
}

/** What went wrong in a settled example: a Tink in error, or a step the engine reported. */
export function problemsOf(snap: EnrichedFieldSnapshot): string[] {
  const out: string[] = [];
  for (const c of snap.doc.cards) {
    if (c.status === "error" || c.lastError) out.push(`${c.id}: ${c.lastError ?? "error"}`);
    const ux = c.meta as { diagnostics?: string[]; unknownCommand?: { word: string } } | undefined;
    if (ux?.unknownCommand) out.push(`${c.id}: /${ux.unknownCommand.word} is not a command`);
    for (const d of ux?.diagnostics ?? []) if (d !== c.lastError) out.push(`${c.id}: ${d}`);
  }
  return [...new Set(out)];
}

export { FieldStore };
