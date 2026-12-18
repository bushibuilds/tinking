// The site build's engine: the engine inside the page. A browser with no thought opens on one empty thought.
// A shared Field (`#view=@h/s`) gets an in-memory engine instead, and nothing is opened in this
// browser's storage; Make it yours (`#import=@h/s`) copies one into the browser's own Fields.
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
  // one that does keeps opening them. An empty thought counts as none.
  const bare = /^\/app\/(index\.html)?$/.test(location.pathname) && !location.search && !location.hash.slice(1);
  const engine = createBrowserEngine({
    leave: bare ? (docs) => (docs.some(({ doc }) => kept(doc)) ? false : (location.replace("/"), true)) : undefined,
  });
  useLocalEngine(engine);
  useImporter((t) => fetchForImport(engine, t));
}

type Doc = { cards: unknown[]; boxes?: unknown[]; strokes?: unknown[] } | null;
/** A thought this browser keeps: anything with something in it. */
function kept(doc: Doc): boolean {
  return !doc || doc.cards.length > 0 || (doc.boxes?.length ?? 0) > 0 || (doc.strokes?.length ?? 0) > 0;
}
