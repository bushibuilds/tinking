// One browser tab's engine for tests: bundled on its own (dist/test/browser/support/), so each
// import of it under a different URL is a separate tab with its own in-memory files.
export { createBrowserEngine } from "../../src/ui/browser-engine-core.js";
