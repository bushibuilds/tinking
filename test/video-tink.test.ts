// A video Tink, as the Collective's Tink composer saves one ("Selfie video", the file as an attachment and
// nothing in the text): drawn with what an iPhone needs to play it in place, tap to play with controls,
// and a plain sentence when the browser cannot play the file at all (a WebM on an iPhone).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { installFakeDom, FakeElement } from "./support/fake-dom.js";
import { parseCard } from "../src/engine/parser.js";
import { mediaVideo, renderCards, type RenderHandlers, type RenderState } from "../src/ui/render.js";
import { ClientSpatialIndex } from "../src/ui/spatial-index.js";
import type { Card, FieldDocument, ParsedCard } from "../src/types.js";

installFakeDom();

const URL_OF = (id: string) => `/api/live/ann/f-1/files/${encodeURIComponent(id)}`;
const handlers = new Proxy({ resolveAssetUrl: URL_OF } as Record<string, unknown>, {
  get: (t, k: string) => (k in t ? t[k] : () => null),
}) as unknown as RenderHandlers;

function selfie(id: string, meta: Record<string, unknown> = {}, name = "selfie-video.mp4", mimeType = "video/mp4"): Card {
  return {
    id, x: 0, y: 0, w: 248, h: 98, text: "Selfie video", color: "paper", boxId: null, locked: false,
    author: "user", adoptedHash: null, status: "idle", lastOutput: null, lastError: null, lastRunAt: null,
    createdAt: "", updatedAt: "",
    meta: { attachments: [{ assetId: `0123456789-${name}`, name, mimeType, sizeBytes: 5000, kind: "video" }], pinned: true, ...meta },
  } as unknown as Card;
}

function draw(cards: Card[]): FakeElement {
  const doc = { version: 1, name: "f-1", title: "Selfie", cards, boxes: [], wires: [] } as unknown as FieldDocument;
  const parsed: Record<string, ParsedCard> = {};
  for (const c of cards) parsed[c.id] = parseCard(c.text);
  const spatialIndex = new ClientSpatialIndex();
  spatialIndex.rebuild(doc);
  const state: RenderState = {
    snapshot: { doc, parsed, cardTrust: {}, wireTrust: {}, fields: [doc.name], presence: [] },
    zoom: 1, selectedCardIds: new Set(), selectedBoxId: null, selectedWireId: null, focusedCardId: null,
    dropTargetBoxId: null, wireTargetCardId: null, fileDropCardId: null, expandedResultIds: new Set(),
    canMessage: false, draftWire: null, measuredCardHeights: new Map(), chatDrafts: new Map(),
    spatialIndex, needsInstall: false,
  };
  const layer = document.createElement("div") as unknown as FakeElement;
  renderCards(layer as unknown as HTMLElement, state, handlers);
  return layer;
}

const videosIn = (layer: FakeElement, id: string) =>
  layer.all().find((e) => e.dataset.cardId === id)!.all().filter((e) => e.localName === "video") as Array<FakeElement & Record<string, unknown>>;

describe("a selfie video Tink in a Field", () => {
  it("is a video with controls that plays in place on an iPhone, its file asked for with ranges by the browser", () => {
    const layer = draw([selfie("v")]);
    const [v] = videosIn(layer, "v");
    assert.ok(v, "the Tink draws a video");
    assert.equal(v.className, "fw-media-video");
    for (const a of ["controls", "playsinline", "webkit-playsinline"]) assert.equal(v.getAttribute(a), "", `${a} is in the markup`);
    assert.equal(v.getAttribute("preload"), "auto");
    // Not autoplay: tap to play, with sound.
    assert.equal(v.hasAttribute("autoplay"), false);
    assert.equal(v.hasAttribute("muted"), false);
    assert.equal(v.muted, false);
    assert.equal(v.controls, true);
    assert.equal(v.playsInline, true);
    // The live file door, with the first-frame fragment.
    assert.equal(v.src, `${URL_OF("0123456789-selfie-video.mp4")}#t=0.001`);
  });

  it("set to autoplay: muted, looping and autoplaying in the markup, which is what lets an iPhone start it", () => {
    const [v] = videosIn(draw([selfie("a", { videoAutoplay: true })]), "a");
    for (const a of ["muted", "autoplay", "loop", "playsinline", "controls"]) assert.equal(v.getAttribute(a), "", a);
    assert.equal(v.muted, true);
    assert.equal(v.src, URL_OF("0123456789-selfie-video.mp4"));
  });

  it("says so in words when the browser cannot play the file (an old WebM on an iPhone)", () => {
    const g = globalThis as unknown as { document: { createElement: (t: string) => FakeElement } };
    const make = g.document.createElement;
    const on: Record<string, () => void> = {};
    g.document.createElement = (t: string) => {
      const e = make(t);
      if (t === "video") (e as unknown as { addEventListener: (k: string, f: () => void) => void }).addEventListener = (k, f) => { on[k] = f; };
      return e;
    };
    try {
      for (const [card, words] of [
        [selfie("w", {}, "selfie-video.webm", "video/webm"), /WebM, which this browser cannot play/],
        [selfie("m"), /^This browser cannot play this video\.$/],
      ] as const) {
        const wrap = make("div");
        const v = mediaVideo(URL_OF("x"), card, handlers) as unknown as FakeElement & { error: unknown };
        wrap.appendChild(v);
        v.error = { code: 4 };
        on.error!();
        on.error!(); // a second error adds nothing
        const notes = wrap.children.filter((e) => (e as FakeElement).classList.contains("fw-video-cannot"));
        assert.equal(notes.length, 1);
        assert.match(notes[0]!.textContent ?? "", words);
      }
    } finally {
      g.document.createElement = make;
    }
  });
});
