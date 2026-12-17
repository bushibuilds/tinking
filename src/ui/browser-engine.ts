// The site build's engine: the engine inside the page, with the bundled hello Field.
// A shared Field (`#view=@h/s`) gets an in-memory engine instead, and nothing is opened in this
// browser's storage; Make it yours (`#import=@h/s`) copies one into the browser's own Fields.
import helloField from "../../site/hello.field.json";
import { createBrowserEngine } from "./browser-engine-core.js";
import { LIVE } from "./live.js";
import { createLiveEngine } from "./live-engine.js";
import { useLocalEngine } from "./transport.js";
import { VIEW, VIEW_TOP, enterView, useImporter } from "./view.js";
import { createViewEngine, fetchForImport } from "./view-engine.js";

if (VIEW) {
  enterView();
  if (!VIEW_TOP) useLocalEngine(createViewEngine(VIEW));
} else if (LIVE) {
  // A Field that lives in the cloud: nothing of this browser's own Fields is opened.
  useLocalEngine(createLiveEngine(LIVE));
} else {
  // The bare /app/ (no #view, no ?field) of a browser that keeps no thought made here goes to the Collective;
  // one that does keeps opening them. The hello thought as it came counts as none.
  const bare = /^\/app\/(index\.html)?$/.test(location.pathname) && !location.search && !location.hash.slice(1);
  const engine = createBrowserEngine({
    hello: JSON.stringify(helloField),
    leave: bare ? (docs) => (docs.some(({ id, doc }) => kept(id, doc)) ? false : (location.replace("/"), true)) : undefined,
  });
  useLocalEngine(engine);
  useImporter((t) => fetchForImport(engine, t));
}

type Doc = { cards: Array<{ id: string; text?: string; x?: number; y?: number }>; boxes?: unknown[]; strokes?: unknown[] } | null;
/** A thought this browser keeps: anything with something in it, but the hello thought only once it was changed. */
function kept(id: string, doc: Doc): boolean {
  if (!doc) return true;
  const some = doc.cards.length > 0 || (doc.boxes?.length ?? 0) > 0 || (doc.strokes?.length ?? 0) > 0;
  if (!/^hello(-\d+)?$/.test(id)) return some;
  const orig = new Map((helloField as unknown as { cards: Array<{ id: string; text?: string; x?: number; y?: number }> }).cards.map((c) => [c.id, c]));
  if (doc.cards.length !== orig.size || (doc.strokes?.length ?? 0) > 0 || (doc.boxes?.length ?? 0) !== ((helloField as { boxes?: unknown[] }).boxes?.length ?? 0)) return true;
  return doc.cards.some((c) => {
    const o = orig.get(c.id);
    return !o || o.text !== c.text || o.x !== c.x || o.y !== c.y;
  });
}
