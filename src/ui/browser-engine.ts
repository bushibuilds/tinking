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
  const engine = createBrowserEngine({ hello: JSON.stringify(helloField) });
  useLocalEngine(engine);
  useImporter((t) => fetchForImport(engine, t));
}
