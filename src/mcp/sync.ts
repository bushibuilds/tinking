// The canvas's sync actions (app_sync, app_adopt_and_arm), shared by the MCP server, the
// local web server and the in-page engine of the site build. No Node or MCP imports here.
import { FIELD_BACKDROPS, parseFieldBackdrop, type BackdropFit } from "../types.js";
import {
  FieldRefusal,
  FieldStore,
  annotateCards,
  assertFieldId,
  fieldCostUsd,
} from "../engine/runtime.js";
import { buildDocLookupIndex, computeCardTrust, computeWireTrust, pageStep, type DocLookupIndex } from "../engine/hash.js";
import { getHarnessCatalog } from "../engine/harnesses.js";
import { getMacAppleNote, listMacAppleNotes } from "../engine/apple-notes.js";
import { parseCard } from "../engine/parser.js";
import { anchorOf } from "../engine/anchor.js";
import { faceOf } from "../engine/face.js";
import { PublishRefusal, parsePublished } from "../engine/published.js";
import type { DispatchSupervisor } from "../engine/supervisor.js";
import type {
  Box,
  Card,
  EnrichedFieldSnapshot,
  FieldDocument,
  FieldHarnessDefault,
  FieldStroke,
  FieldSyncDelta,
  ParsedCard,
  PutBoxInput,
  PutCardInput,
  PutWireInput,
  RunReport,
  TrustState,
  Wire,
} from "../types.js";

export interface AppSyncRequest {
  action:
    | "get"
    | "put_card"
    | "move_card"
    | "toggle_todo"
    | "delete_card"
    | "put_box"
    | "move_box"
    | "delete_box"
    | "put_wire"
    | "delete_wire"
    | "undo"
    | "tidy"
    | "report_heights"
    | "follow_up"
    | "run_card"
    | "cancel_card"
    | "reset_session"
    | "set_auto_pause"
    | "set_field_defaults"
    | "set_backdrop"
    | "set_anchor"
    | "chat_send"
    | "chat_post"
    | "chat_drop_card"
    | "chat_clear"
    | "redo"
    | "rename_field"
    | "duplicate_field"
    | "delete_field"
    | "search"
    | "answer_ask"
    | "set_box"
    | "create_field"
    | "field_faces"
    | "wall"
    | "retink_card"
    | "import_field"
    | "import_published"
    | "peek_field"
    | "put_stroke"
    | "put_strokes"
    | "delete_strokes"
    | "clear_strokes"
    | "list_apple_notes"
    | "get_apple_note";
  field?: string;
  /** rename_field / duplicate_field / create_field: the name as typed. */
  to?: string;
  /** search */
  query?: string;
  limit?: number;
  /** set_box */
  title?: string;
  color?: string;
  /** set_box: the box's edge (keys named change; null puts the default back). */
  border?: Record<string, unknown> | null;
  /** set_box: fold/unfold the box into a compact summary node on the canvas. */
  collapsed?: boolean;
  /** answer_ask: a chosen option (`answer`) or a typed answer (`text`). */
  answer?: string;
  card?: PutCardInput;
  cardId?: string;
  box?: PutBoxInput;
  boxId?: string;
  wire?: PutWireInput;
  wireId?: string;
  stroke?: Partial<FieldStroke> & { pts: number[] };
  /** put_strokes */
  strokes?: Array<Partial<FieldStroke> & { pts: number[] }>;
  strokeIds?: string[];
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  userResized?: boolean;
  userResizedH?: boolean;
  lineIndex?: number;
  mode?: "deoverlap" | "relayout";
  order?: string[];
  heights?: Record<string, number>;
  followUp?: string;
  message?: string;
  messageId?: string;
  text?: string;
  author?: string;
  askAi?: boolean;
  holdRun?: boolean;
  chatAiMode?: "auto" | "mention";
  wireFromChat?: boolean;
  split?: boolean;
  paused?: boolean;
  cancelActive?: boolean;
  defaults?: Record<string, FieldHarnessDefault>;
  /** set_backdrop: a name ("bone", "black"…), a #rrggbb colour, or null for the default. */
  backdrop?: string | { color?: string; assetId?: string; fit?: BackdropFit } | null;
  clientRevision?: number;
  payload?: Record<string, unknown>;
}

const DELTA_ELIGIBLE_ACTIONS = new Set<AppSyncRequest["action"]>([
  "move_card",
  "move_box",
  "report_heights",
  "put_card",
  "chat_post",
  "delete_card",
  "put_box",
  "delete_box",
  "put_wire",
  "delete_wire",
  "toggle_todo",
  "set_auto_pause",
  "set_field_defaults",
  "set_backdrop",
  "set_anchor",
]);

function loadDocFast(store: FieldStore, fieldName: string): FieldDocument {
  const maybeReadOnly = (
    store as unknown as { loadReadOnly?: (name: string) => FieldDocument }
  ).loadReadOnly;
  return typeof maybeReadOnly === "function"
    ? maybeReadOnly.call(store, fieldName)
    : store.load(fieldName);
}

function cardChanged(a: Card, b: Card): boolean {
  if (a === b) return false;
  if (
    a.updatedAt !== b.updatedAt ||
    a.x !== b.x ||
    a.y !== b.y ||
    a.w !== b.w ||
    a.h !== b.h ||
    a.boxId !== b.boxId ||
    a.status !== b.status ||
    a.text !== b.text ||
    a.color !== b.color ||
    a.locked !== b.locked ||
    a.author !== b.author ||
    a.adoptedHash !== b.adoptedHash ||
    a.lastRunAt !== b.lastRunAt ||
    a.lastError !== b.lastError ||
    a.meta?.measuredH !== b.meta?.measuredH ||
    a.meta?.userResized !== b.meta?.userResized ||
    a.meta?.userResizedH !== b.meta?.userResizedH ||
    a.meta?.imageCardMode !== b.meta?.imageCardMode ||
    a.meta?.videoAutoplay !== b.meta?.videoAutoplay ||
    a.meta?.collaborator !== b.meta?.collaborator ||
    JSON.stringify(a.meta?.textStyle) !== JSON.stringify(b.meta?.textStyle) ||
    JSON.stringify(a.meta?.provenance) !== JSON.stringify(b.meta?.provenance) ||
    a.meta?.deep !== b.meta?.deep
  ) {
    return true;
  }
  if (
    (a.lastOutput === null || typeof a.lastOutput !== "object") &&
    a.lastOutput !== b.lastOutput
  ) {
    return true;
  }
  return false;
}

function boxChanged(a: Box, b: Box): boolean {
  if (a === b) return false;
  return (
    a.title !== b.title ||
    a.x !== b.x ||
    a.y !== b.y ||
    a.w !== b.w ||
    a.h !== b.h ||
    a.color !== b.color ||
    a.locked !== b.locked ||
    a.author !== b.author ||
    Boolean(a.collapsed) !== Boolean(b.collapsed) ||
    a.expandedW !== b.expandedW ||
    a.expandedH !== b.expandedH ||
    JSON.stringify(a.border) !== JSON.stringify(b.border)
  );
}

function wireChanged(a: Wire, b: Wire): boolean {
  if (a === b) return false;
  return (
    a.fromId !== b.fromId ||
    a.toId !== b.toId ||
    a.kind !== b.kind ||
    a.label !== b.label ||
    a.fromSide !== b.fromSide ||
    a.toSide !== b.toSide ||
    a.author !== b.author ||
    a.armedHash !== b.armedHash
  );
}

function buildFieldSyncDelta(
  beforeDoc: FieldDocument,
  afterDoc: FieldDocument,
  baseRevision: number,
  action: AppSyncRequest["action"],
  supervisor?: DispatchSupervisor,
  canRedo?: boolean,
): FieldSyncDelta {
  // 1. Cards diff
  const beforeCards = new Map<string, Card>();
  for (let i = 0; i < beforeDoc.cards.length; i++) {
    const c = beforeDoc.cards[i];
    beforeCards.set(c.id, c);
  }
  const updatedCards: Card[] = [];
  let anyCardTextOrBoxChanged = false;
  const touchedBoxIds = new Set<string>();
  for (let i = 0; i < afterDoc.cards.length; i++) {
    const c = afterDoc.cards[i];
    const prev = beforeCards.get(c.id);
    if (!prev) {
      updatedCards.push(c);
      anyCardTextOrBoxChanged = true;
      if (c.boxId) touchedBoxIds.add(c.boxId);
    } else {
      beforeCards.delete(c.id);
      if (cardChanged(prev, c)) {
        updatedCards.push(c);
        if (prev.text !== c.text || prev.boxId !== c.boxId || prev.adoptedHash !== c.adoptedHash) {
          anyCardTextOrBoxChanged = true;
          if (prev.boxId) touchedBoxIds.add(prev.boxId);
          if (c.boxId) touchedBoxIds.add(c.boxId);
        }
      }
    }
  }
  if (beforeCards.size > 0) {
    for (const deletedCard of beforeCards.values()) {
      if (deletedCard.boxId) {
        anyCardTextOrBoxChanged = true;
        touchedBoxIds.add(deletedCard.boxId);
      }
    }
  }
  const deletedCardIds = beforeCards.size > 0 ? [...beforeCards.keys()] : [];

  // 2. Boxes diff
  const beforeBoxes = new Map<string, Box>();
  for (let i = 0; i < beforeDoc.boxes.length; i++) {
    const b = beforeDoc.boxes[i];
    beforeBoxes.set(b.id, b);
  }
  const updatedBoxes: Box[] = [];
  for (let i = 0; i < afterDoc.boxes.length; i++) {
    const b = afterDoc.boxes[i];
    const prev = beforeBoxes.get(b.id);
    if (!prev) {
      updatedBoxes.push(b);
    } else {
      beforeBoxes.delete(b.id);
      if (boxChanged(prev, b)) {
        updatedBoxes.push(b);
      }
    }
  }
  const deletedBoxIds = beforeBoxes.size > 0 ? [...beforeBoxes.keys()] : [];

  // 3. Wires diff
  const beforeWires = new Map<string, Wire>();
  for (let i = 0; i < beforeDoc.wires.length; i++) {
    const w = beforeDoc.wires[i];
    beforeWires.set(w.id, w);
  }
  const updatedWires: Wire[] = [];
  for (let i = 0; i < afterDoc.wires.length; i++) {
    const w = afterDoc.wires[i];
    const prev = beforeWires.get(w.id);
    if (!prev) {
      updatedWires.push(w);
    } else {
      beforeWires.delete(w.id);
      if (wireChanged(prev, w)) {
        updatedWires.push(w);
      }
    }
  }
  const deletedWireIds = beforeWires.size > 0 ? [...beforeWires.keys()] : [];

  // 4. Incremental parsed & trust deltas ONLY for changed entities
  const parsedDelta: Record<string, ParsedCard> = {};
  const cardTrustDelta: Record<string, TrustState> = {};
  for (let i = 0; i < updatedCards.length; i++) {
    const c = updatedCards[i];
    const p = parseCard(c.text);
    parsedDelta[c.id] = p;
    cardTrustDelta[c.id] = computeCardTrust(c, p);
  }

  let lookupIndex: DocLookupIndex | undefined;
  const evalWireTrust = (w: Wire): TrustState => {
    if (w.author !== "user" && w.kind !== "context" && w.armedHash) {
      lookupIndex ??= buildDocLookupIndex(afterDoc);
    }
    return computeWireTrust(afterDoc, w, lookupIndex);
  };

  const wireTrustDelta: Record<string, TrustState> = {};
  for (let i = 0; i < updatedWires.length; i++) {
    const w = updatedWires[i];
    wireTrustDelta[w.id] = evalWireTrust(w);
  }
  if (anyCardTextOrBoxChanged && afterDoc.wires.length > 0 && updatedCards.length <= 16) {
    const changedNodeIds = new Set<string>(touchedBoxIds);
    for (const c of updatedCards) {
      changedNodeIds.add(c.id);
      if (c.boxId) changedNodeIds.add(c.boxId);
    }
    for (let i = 0; i < afterDoc.wires.length; i++) {
      const w = afterDoc.wires[i];
      if (wireTrustDelta[w.id] !== undefined) continue;
      if (changedNodeIds.has(w.fromId) || changedNodeIds.has(w.toId)) {
        wireTrustDelta[w.id] = evalWireTrust(w);
      }
    }
  }

  const delta: FieldSyncDelta = {
    delta: true,
    field: afterDoc.name,
    baseRevision,
    revision: afterDoc.revision ?? baseRevision + 1,
  };
  if (updatedCards.length > 0) {
    delta.updatedCards = updatedCards;
    delta.parsedDelta = parsedDelta;
    delta.cardTrustDelta = cardTrustDelta;
  }
  if (deletedCardIds.length > 0) delta.deletedCardIds = deletedCardIds;
  if (updatedBoxes.length > 0) delta.updatedBoxes = updatedBoxes;
  if (deletedBoxIds.length > 0) delta.deletedBoxIds = deletedBoxIds;
  if (updatedWires.length > 0) delta.updatedWires = updatedWires;
  if (deletedWireIds.length > 0) delta.deletedWireIds = deletedWireIds;
  if (Object.keys(wireTrustDelta).length > 0) delta.wireTrustDelta = wireTrustDelta;
  if (beforeDoc.autoDispatchPaused !== afterDoc.autoDispatchPaused) {
    delta.autoDispatchPaused = afterDoc.autoDispatchPaused;
  }
  if (action === "set_field_defaults") {
    delta.defaults = afterDoc.defaults;
  }
  if (action === "set_backdrop") {
    delta.backdrop = afterDoc.backdrop ?? null;
  }
  if ((beforeDoc.anchorTinkId ?? null) !== (afterDoc.anchorTinkId ?? null)) delta.anchorTinkId = afterDoc.anchorTinkId ?? null;
  if (supervisor) {
    delta.activeDispatches = supervisor.listActive(afterDoc.name);
  }
  if (canRedo !== undefined) delta.canRedo = canRedo;
  if (updatedCards.length > 0) {
    // meta.unknownCommand / meta.scope for the changed cards only (one lazy index).
    annotateCards(afterDoc, updatedCards, (c) => parsedDelta[c.id]!);
    if (updatedCards.some((c) => c.meta?.receipt?.costUsd != null)) {
      delta.costUsd = fieldCostUsd(afterDoc);
    }
  }
  return delta;
}

/**
 * Everything one change made, as a delta from `before` to `after`: what a page that did not make
 * the change needs, in proportion to what changed (cards, boxes, wires, ink, the Field's own
 * settings and title). Per-viewer values (the camera) are not compared.
 */
export function changeDelta(before: FieldDocument, after: FieldDocument, canRedo?: boolean): FieldSyncDelta {
  const delta = buildFieldSyncDelta(before, after, before.revision ?? 0, "get", undefined, canRedo);
  if (JSON.stringify(before.defaults ?? null) !== JSON.stringify(after.defaults ?? null)) delta.defaults = after.defaults ?? {};
  if (JSON.stringify(before.backdrop ?? null) !== JSON.stringify(after.backdrop ?? null)) delta.backdrop = after.backdrop ?? null;
  if (Boolean(before.autoDispatchPaused) !== Boolean(after.autoDispatchPaused)) delta.autoDispatchPaused = Boolean(after.autoDispatchPaused);
  const was = new Map((before.strokes ?? []).map((s) => [s.id, s]));
  const updatedStrokes: FieldStroke[] = [];
  for (const s of after.strokes ?? []) {
    const p = was.get(s.id);
    was.delete(s.id);
    if (!p || (p !== s && JSON.stringify(p) !== JSON.stringify(s))) updatedStrokes.push(s);
  }
  if (updatedStrokes.length) delta.updatedStrokes = updatedStrokes;
  if (was.size) delta.deletedStrokeIds = [...was.keys()];
  if ((before.title ?? null) !== (after.title ?? null)) {
    delta.title = after.title ?? null;
    delta.fieldTitles = { [after.name]: after.title ?? after.name };
  }
  return delta;
}

export interface ReactiveContext {
  cwd?: string;
  supervisor?: DispatchSupervisor;
  onFieldChanged?: (fieldName: string) => void;
}

export function enrichWithRuntime(
  store: FieldStore,
  fieldName: string,
  supervisor?: DispatchSupervisor,
  docOverride?: FieldDocument,
): EnrichedFieldSnapshot {
  const snap = store.enrich(docOverride ?? loadDocFast(store, fieldName));
  return {
    ...snap,
    harnesses: snap.harnesses ?? getHarnessCatalog(),
    activeDispatches: supervisor ? supervisor.listActive(fieldName) : (snap.activeDispatches ?? []),
  };
}

export async function handleAppSync(
  store: FieldStore,
  raw: AppSyncRequest,
  ctx?: ReactiveContext | ((fieldName: string) => void),
): Promise<(EnrichedFieldSnapshot & { field?: string }) | FieldSyncDelta> {
  const reactive: ReactiveContext =
    typeof ctx === "function" ? { onFieldChanged: ctx } : (ctx ?? {});
  const { cwd, supervisor, onFieldChanged } = reactive;
  const input: AppSyncRequest = raw.payload
    ? { ...raw, ...(raw.payload as Partial<AppSyncRequest>) }
    : raw;
  const fieldName = input.field || "main";

  // Honest running state: a card left running/queued with no live job (server restart,
  // crashed process) is shown as stale or ready. Cheap scan; never dispatches.
  if (input.action === "get") {
    try {
      store.reconcileOrphanRuns(fieldName);
    } catch {
      // best effort
    }
  }

  const wantDelta =
    typeof input.clientRevision === "number" &&
    DELTA_ELIGIBLE_ACTIONS.has(input.action);
  let beforeDocForDelta: FieldDocument | null = null;
  let baseRevisionForDelta = 0;
  if (wantDelta) {
    const pre = loadDocFast(store, fieldName);
    const preRev = pre.revision ?? 0;
    if (preRev === input.clientRevision) {
      beforeDocForDelta = pre;
      baseRevisionForDelta = preRev;
    }
  }

  const finishSync = (
    docOverride?: FieldDocument,
  ): EnrichedFieldSnapshot | FieldSyncDelta => {
    if (beforeDocForDelta) {
      const afterDoc = docOverride ?? loadDocFast(store, fieldName);
      return buildFieldSyncDelta(
        beforeDocForDelta,
        afterDoc,
        baseRevisionForDelta,
        input.action,
        supervisor,
        store.canRedo(fieldName),
      );
    }
    return enrichWithRuntime(store, fieldName, supervisor, docOverride);
  };

  if (
    input.action === "rename_field" ||
    input.action === "duplicate_field" ||
    input.action === "create_field" ||
    input.action === "retink_card" ||
    input.action === "import_field" ||
    input.action === "import_published"
  ) {
    // A name that is taken or a run in progress is an answer for the person, not a failure.
    try {
      return await handleAppSyncAction(store, input, fieldName, reactive, finishSync, beforeDocForDelta);
    } catch (e) {
      if (e instanceof FieldRefusal) return { refused: e.message } as unknown as EnrichedFieldSnapshot;
      throw e;
    }
  }
  return handleAppSyncAction(store, input, fieldName, reactive, finishSync, beforeDocForDelta);
}

async function handleAppSyncAction(
  store: FieldStore,
  input: AppSyncRequest,
  fieldName: string,
  reactive: ReactiveContext,
  finishSync: (docOverride?: FieldDocument) => EnrichedFieldSnapshot | FieldSyncDelta,
  beforeDocForDelta: FieldDocument | null,
): Promise<(EnrichedFieldSnapshot & { field?: string }) | FieldSyncDelta> {
  const { cwd, supervisor, onFieldChanged } = reactive;
  switch (input.action) {
    case "get": {
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    case "put_card": {
      if (!input.card) throw new Error("put_card requires `card` payload");
      const prevText = input.card.id
        ? loadDocFast(store, fieldName).cards.find((c) => c.id === input.card!.id)?.text
        : undefined;
      const card = store.putCard(fieldName, { ...input.card, author: "user" });
      // Only a new card or a change to the text is a commit. A colour, size or position
      // change on an AI card must never start a run.
      if (!input.holdRun && (prevText === undefined || prevText !== card.text)) {
        await store.reactToChange(fieldName, {
          changedCardIds: [card.id],
          origin: "commit",
          cwd,
          supervisor,
        });
      }
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "move_card": {
      if (!input.cardId || input.x === undefined || input.y === undefined) {
        throw new Error("move_card requires cardId, x, y");
      }
      store.moveCard(fieldName, input.cardId, input.x, input.y, input.w, input.h, {
        userResized: input.userResized,
        userResizedH: input.userResizedH,
      });
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "toggle_todo": {
      if (!input.cardId || input.lineIndex === undefined) {
        throw new Error("toggle_todo requires cardId and lineIndex");
      }
      store.toggleTodo(fieldName, input.cardId, input.lineIndex);
      await store.reactToChange(fieldName, {
        changedCardIds: [input.cardId],
        origin: "commit",
        cwd,
        supervisor,
      });
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "delete_card": {
      if (!input.cardId) throw new Error("delete_card requires cardId");
      supervisor?.cancelCard(fieldName, input.cardId);
      store.deleteCard(fieldName, input.cardId);
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "put_box": {
      if (!input.box) throw new Error("put_box requires `box` payload");
      store.putBox(fieldName, { ...input.box, author: "user" });
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "move_box": {
      if (!input.boxId || input.x === undefined || input.y === undefined) {
        throw new Error("move_box requires boxId, x, y");
      }
      store.moveBox(fieldName, input.boxId, input.x, input.y, input.w, input.h);
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "delete_box": {
      if (!input.boxId) throw new Error("delete_box requires boxId");
      store.deleteBox(fieldName, input.boxId);
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "put_wire": {
      if (!input.wire) throw new Error("put_wire requires `wire` payload");
      const beforeDoc = beforeDocForDelta ?? loadDocFast(store, fieldName);
      const prevWire = input.wire.id
        ? beforeDoc.wires.find((w) => w.id === input.wire!.id)
        : undefined;
      const wire = store.putWire(fieldName, { ...input.wire, author: "user" });
      const doc = loadDocFast(store, fieldName);
      const cardIdSet = new Set(doc.cards.map((c) => c.id));
      const candidateIds = new Set<string>();
      if (prevWire) {
        if (cardIdSet.has(prevWire.fromId)) candidateIds.add(prevWire.fromId);
        if (cardIdSet.has(prevWire.toId)) candidateIds.add(prevWire.toId);
      }
      if (cardIdSet.has(wire.fromId)) candidateIds.add(wire.fromId);
      if (cardIdSet.has(wire.toId)) candidateIds.add(wire.toId);
      const changedCardIds = [...candidateIds];
      if (changedCardIds.length > 0) {
        await store.reactToChange(fieldName, {
          changedCardIds,
          origin: "edit",
          cwd,
          supervisor,
        });
      }
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "delete_wire": {
      if (!input.wireId) throw new Error("delete_wire requires wireId");
      const beforeDoc = beforeDocForDelta ?? loadDocFast(store, fieldName);
      const prevWire = beforeDoc.wires.find((w) => w.id === input.wireId);
      store.deleteWire(fieldName, input.wireId);
      if (prevWire && beforeDoc.cards.some((c) => c.id === prevWire.toId)) {
        await store.reactToChange(fieldName, {
          changedCardIds: [prevWire.toId],
          origin: "edit",
          cwd,
          supervisor,
        });
      }
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "undo": {
      store.undo(fieldName);
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    case "redo": {
      const redone = store.redo(fieldName) !== null;
      if (redone) onFieldChanged?.(fieldName);
      return { ...enrichWithRuntime(store, fieldName, supervisor), redone } as EnrichedFieldSnapshot;
    }
    case "rename_field": {
      if (typeof input.to !== "string" || !input.to.trim()) {
        throw new Error("rename_field requires `to`");
      }
      assertFieldId(fieldName);
      const res = store.renameField(fieldName, input.to);
      onFieldChanged?.(res.id);
      return { ...enrichWithRuntime(store, res.id, supervisor, res.doc), field: res.id };
    }
    case "create_field": {
      // No name (New thought): the id is f- and 10 hex, and nothing is asked.
      const name = typeof input.to === "string" ? input.to : typeof input.title === "string" ? input.title : "";
      const res = store.createField(name);
      onFieldChanged?.(res.id);
      return { ...enrichWithRuntime(store, res.id, supervisor, res.doc), field: res.id };
    }
    case "import_field": {
      // `text` is the file's contents; `to` the file name, used when the file has no title.
      if (typeof input.text !== "string") throw new Error("import_field requires `text` (the file's contents)");
      const res = store.importField(input.text, input.to);
      // Its notes and page steps are worked out at once, as the file showed them; nothing else is touched.
      const ids = res.doc.cards.filter((c) => ((p) => !p.isActionable || pageStep(c, p))(parseCard(c.text))).map((c) => c.id);
      if (ids.length) await store.reactToChange(res.id, { changedCardIds: ids, origin: "edit", cwd });
      onFieldChanged?.(res.id);
      return { ...enrichWithRuntime(store, res.id, supervisor), field: res.id };
    }
    case "import_published": {
      // `text` is the JSON of a published Field; `to` a name to use when it has no title.
      if (typeof input.text !== "string") throw new Error("import_published requires `text` (the published Field's JSON)");
      let published;
      try {
        published = parsePublished(input.text);
      } catch (e) {
        if (e instanceof PublishRefusal) throw new FieldRefusal(e.message);
        throw e;
      }
      const res = store.importPublished(published, input.to);
      onFieldChanged?.(res.id);
      return { ...enrichWithRuntime(store, res.id, supervisor, res.doc), field: res.id };
    }
    case "duplicate_field": {
      assertFieldId(fieldName);
      const res = store.duplicateField(fieldName, input.to);
      onFieldChanged?.(res.id);
      return { ...enrichWithRuntime(store, res.id, supervisor, res.doc), field: res.id };
    }
    case "delete_field": {
      assertFieldId(fieldName);
      if (supervisor) {
        for (const id of supervisor.listActive(fieldName)) supervisor.cancelCard(fieldName, id);
      }
      const res = store.deleteField(fieldName);
      onFieldChanged?.(res.next);
      return { ...enrichWithRuntime(store, res.next, supervisor), field: res.next };
    }
    case "field_faces": {
      return { faces: store.fieldFaces() } as unknown as EnrichedFieldSnapshot;
    }
    case "wall": {
      return { tinks: store.wallCards(typeof input.limit === "number" ? input.limit : 240) } as unknown as EnrichedFieldSnapshot;
    }
    case "retink_card": {
      // `field` takes the copy; `to` is where it is now (this computer's thoughts only).
      if (!input.cardId) throw new Error("retink_card requires cardId and to (the thought it is in)");
      const from = typeof input.to === "string" && input.to ? input.to : fieldName;
      const card = store.retinkCard(fieldName, from, input.cardId, { x: input.x, y: input.y });
      onFieldChanged?.(fieldName);
      return { ...enrichWithRuntime(store, fieldName, supervisor), field: fieldName, cardId: card.id } as EnrichedFieldSnapshot;
    }
    case "search": {
      const results = await store.searchFields(
        typeof input.query === "string" ? input.query : "",
        typeof input.limit === "number" ? input.limit : 50,
      );
      return { results } as unknown as EnrichedFieldSnapshot;
    }
    case "peek_field": {
      const target = typeof input.to === "string" && input.to.trim() ? input.to.trim() : fieldName;
      const fields = store.listFields();
      if (!fields.includes(target)) {
        return {
          exists: false,
          field: target,
          title: target,
          cardCount: 0,
          boxCount: 0,
          wireCount: 0,
          miniNodes: [],
          miniWires: [],
        } as unknown as EnrichedFieldSnapshot;
      }
      const doc = loadDocFast(store, target);
      const collapsedIds = new Set(doc.boxes.filter((b) => b.collapsed).map((b) => b.id));
      const cardBoxById = new Map<string, string>();
      const miniNodes: Array<{ x: number; y: number; w: number; h: number; color: string; isBox?: boolean }> = [];
      for (const b of doc.boxes.slice(0, 16)) {
        miniNodes.push({ x: b.x, y: b.y, w: b.w, h: b.h, color: b.color || "paper", isBox: true });
      }
      const centerById = new Map<string, { x: number; y: number }>();
      for (const b of doc.boxes) centerById.set(b.id, { x: b.x + b.w / 2, y: b.y + b.h / 2 });
      for (const c of doc.cards) {
        if (c.boxId && collapsedIds.has(c.boxId)) {
          cardBoxById.set(c.id, c.boxId);
        } else {
          centerById.set(c.id, { x: c.x + (c.w || 260) / 2, y: c.y + (c.h || 100) / 2 });
        }
      }
      for (const c of doc.cards) {
        if (c.boxId && collapsedIds.has(c.boxId)) continue;
        if (miniNodes.length >= 72) break;
        miniNodes.push({ x: c.x, y: c.y, w: c.w || 260, h: c.h || 100, color: c.color || "paper" });
      }
      const miniWires: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
      for (const w of doc.wires.slice(0, 44)) {
        const effFrom = cardBoxById.get(w.fromId) ?? w.fromId;
        const effTo = cardBoxById.get(w.toId) ?? w.toId;
        if (effFrom === effTo && collapsedIds.has(effFrom)) continue;
        const a = centerById.get(effFrom);
        const b = centerById.get(effTo);
        if (a && b) miniWires.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
      }
      return {
        exists: true,
        field: target,
        // The thought by its anchor's face, never a typed name.
        title: anchorOf(doc) ? faceOf(anchorOf(doc)).words : "Empty thought",
        cardCount: doc.cards.length,
        boxCount: doc.boxes.length,
        wireCount: doc.wires.length,
        miniNodes,
        miniWires,
      } as unknown as EnrichedFieldSnapshot;
    }
    case "answer_ask": {
      const answer = input.answer ?? input.text;
      if (!input.cardId || typeof answer !== "string") {
        throw new Error("answer_ask requires cardId and answer (or text)");
      }
      const report = await store.answerAsk(fieldName, input.cardId, answer, cwd);
      await store.reactToChange(fieldName, {
        changedCardIds: [input.cardId],
        origin: "adopt",
        cwd,
        supervisor,
      });
      onFieldChanged?.(fieldName);
      return { ...enrichWithRuntime(store, fieldName, supervisor), report } as EnrichedFieldSnapshot;
    }
    case "set_box": {
      if (!input.boxId) throw new Error("set_box requires boxId");
      store.setBox(fieldName, {
        boxId: input.boxId,
        title: input.title,
        color: input.color,
        border: input.border,
        collapsed: input.collapsed,
      });
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    case "put_stroke": {
      if (!input.stroke || !Array.isArray(input.stroke.pts)) {
        throw new Error("put_stroke requires stroke.pts");
      }
      store.putStroke(fieldName, input.stroke);
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    case "put_strokes": {
      store.putStrokes(fieldName, Array.isArray(input.strokes) ? input.strokes : []);
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    case "delete_strokes": {
      if (Array.isArray(input.strokeIds) && input.strokeIds.length > 0) {
        store.deleteStrokes(fieldName, input.strokeIds);
        onFieldChanged?.(fieldName);
      }
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    case "clear_strokes": {
      store.clearStrokes(fieldName);
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    case "list_apple_notes": {
      const res = await listMacAppleNotes(
        typeof input.query === "string" ? input.query : "",
        typeof input.limit === "number" ? input.limit : 40,
      );
      return res as unknown as EnrichedFieldSnapshot;
    }
    case "get_apple_note": {
      const note = await getMacAppleNote(typeof input.query === "string" ? input.query : "");
      return { note } as unknown as EnrichedFieldSnapshot;
    }
    case "tidy": {
      const mode = input.mode === "relayout" ? "relayout" : "deoverlap";
      const doc = store.tidyField(fieldName, mode, Array.isArray(input.order) ? input.order : undefined);
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor, doc);
    }
    case "report_heights": {
      const heights = input.heights;
      if (heights && typeof heights === "object") {
        const doc = store.reportCardHeights(fieldName, heights);
        return finishSync(doc);
      }
      return finishSync();
    }
    case "follow_up": {
      if (!input.cardId || !input.followUp || !input.followUp.trim()) {
        throw new Error("follow_up requires cardId and non-empty followUp");
      }
      await store.followUpCard(fieldName, input.cardId, input.followUp, {
        cwd,
        supervisor,
      });
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    case "run_card": {
      if (!input.cardId) throw new Error("run_card requires cardId");
      await store.reactToChange(fieldName, {
        changedCardIds: [input.cardId],
        origin: "manual",
        cwd,
        supervisor,
      });
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    case "cancel_card": {
      if (!input.cardId) throw new Error("cancel_card requires cardId");
      supervisor?.cancelCard(fieldName, input.cardId);
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    case "reset_session": {
      if (!input.cardId) throw new Error("reset_session requires cardId");
      store.resetCardSession(fieldName, input.cardId);
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    case "set_auto_pause": {
      const paused = Boolean(input.paused);
      if (supervisor) {
        supervisor.setPaused(fieldName, paused, Boolean(input.cancelActive));
      } else {
        store.setAutoDispatchPaused(fieldName, paused, Boolean(input.cancelActive));
      }
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "set_backdrop": {
      const wanted = input.backdrop === null || input.backdrop === undefined || input.backdrop === "" ? null : parseFieldBackdrop(input.backdrop);
      if (input.backdrop && !wanted) throw new Error("set_backdrop needs a name (" + FIELD_BACKDROPS.map((b) => b.id).join(", ") + ") or a #rrggbb colour");
      store.setBackdrop(fieldName, wanted);
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "set_anchor": {
      // `cardId` becomes the anchor; none (or null) puts the default back: the oldest Tink.
      store.setAnchor(fieldName, typeof input.cardId === "string" && input.cardId ? input.cardId : null);
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "set_field_defaults": {
      store.setFieldDefaults(fieldName, input.defaults ?? {});
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "chat_send": {
      if (!input.cardId || !input.message || !input.message.trim()) {
        throw new Error("chat_send requires cardId and non-empty message");
      }
      await store.sendChatMessage(fieldName, input.cardId, input.message, {
        cwd,
        supervisor,
      });
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    case "chat_post": {
      if (!input.cardId) {
        throw new Error("chat_post requires cardId");
      }
      const msgText = (input.message ?? input.text ?? "").trim();
      if (!msgText && !input.chatAiMode && !input.askAi) {
        throw new Error("chat_post requires message text, askAi, or chatAiMode");
      }
      if (input.askAi && msgText && supervisor) {
        if (input.chatAiMode) {
          store.postChatMessage(fieldName, input.cardId, "", { chatAiMode: input.chatAiMode });
        }
        await store.sendChatMessage(fieldName, input.cardId, msgText, { cwd, supervisor });
        onFieldChanged?.(fieldName);
        return enrichWithRuntime(store, fieldName, supervisor);
      }
      if (msgText || input.chatAiMode) {
        store.postChatMessage(fieldName, input.cardId, msgText, {
          author: input.author,
          chatAiMode: input.chatAiMode,
        });
      }
      if (input.askAi && supervisor) {
        void supervisor.enqueue(fieldName, input.cardId, { origin: "manual", cwd });
      }
      onFieldChanged?.(fieldName);
      return finishSync();
    }
    case "chat_drop_card": {
      if (!input.cardId) {
        throw new Error("chat_drop_card requires cardId");
      }
      const { doc } = store.dropChatResponseAsCard(fieldName, {
        cardId: input.cardId,
        messageId: input.messageId,
        text: input.text,
        wireFromChat: input.wireFromChat,
        split: input.split,
      });
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor, doc);
    }
    case "chat_clear": {
      if (!input.cardId) {
        throw new Error("chat_clear requires cardId");
      }
      supervisor?.cancelCard(fieldName, input.cardId);
      store.resetCardSession(fieldName, input.cardId);
      onFieldChanged?.(fieldName);
      return enrichWithRuntime(store, fieldName, supervisor);
    }
    default:
      throw new Error(`Unknown app_sync action: ${String((input as { action: unknown }).action)}`);
  }
}

export interface AppAdoptRequest {
  action: "adopt_card" | "arm_wire" | "answer_ask" | "adopt_all";
  field?: string;
  cardId?: string;
  expectedText?: string;
  wireId?: string;
  answer?: string;
  /** A typed answer for an /ask card that lists no options. */
  text?: string;
  /** adopt_all from Keep it: only notes, page steps and the wires into them. */
  keep?: boolean;
}

export async function handleAppAdopt(
  store: FieldStore,
  input: AppAdoptRequest,
  cwd?: string,
  onFieldChanged?: (fieldName: string) => void,
  supervisor?: DispatchSupervisor,
): Promise<{ snapshot: EnrichedFieldSnapshot; report?: RunReport }> {
  const fieldName = input.field || "main";

  switch (input.action) {
    case "adopt_card": {
      if (!input.cardId) throw new Error("adopt_card requires cardId");
      store.adoptCard(fieldName, input.cardId, input.expectedText);
      await store.reactToChange(fieldName, {
        changedCardIds: [input.cardId],
        origin: "adopt",
        cwd,
        supervisor,
      });
      onFieldChanged?.(fieldName);
      return { snapshot: enrichWithRuntime(store, fieldName, supervisor) };
    }
    case "arm_wire": {
      if (!input.wireId) throw new Error("arm_wire requires wireId");
      const wire = store.armWire(fieldName, input.wireId);
      await store.reactToChange(fieldName, {
        changedCardIds: [wire.toId],
        origin: "adopt",
        cwd,
        supervisor,
      });
      onFieldChanged?.(fieldName);
      return { snapshot: enrichWithRuntime(store, fieldName, supervisor) };
    }
    case "answer_ask": {
      const answer = input.answer ?? input.text;
      if (!input.cardId || answer === undefined) {
        throw new Error("answer_ask requires cardId and answer (or text)");
      }
      const report = await store.answerAsk(fieldName, input.cardId, answer, cwd);
      await store.reactToChange(fieldName, {
        changedCardIds: [input.cardId],
        origin: "adopt",
        cwd,
        supervisor,
      });
      onFieldChanged?.(fieldName);
      return { snapshot: enrichWithRuntime(store, fieldName, supervisor), report };
    }
    case "adopt_all": {
      // One change, however many Tinks: `keep` leaves commands and AI Tinks with their own Adopt.
      const changedIds = store.adoptAll(fieldName, input.keep === true);
      if (changedIds.length > 0 && supervisor) {
        await store.reactToChange(fieldName, {
          changedCardIds: Array.from(new Set(changedIds)),
          origin: "adopt",
          cwd,
          supervisor,
        });
      }
      onFieldChanged?.(fieldName);
      return { snapshot: enrichWithRuntime(store, fieldName, supervisor) };
    }
    default:
      throw new Error(
        `Unknown app_adopt_and_arm action: ${String((input as { action: unknown }).action)}`,
      );
  }
}
