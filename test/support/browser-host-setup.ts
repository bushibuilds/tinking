// Injected first into the dist/test/browser/ suites: a stand-in IndexedDB, and the browser
// store opened on it, so every engine write in these suites goes where the site keeps it.
import { openBrowserStore } from "../../src/engine/browser-store.js";
import { installFakeIndexedDB } from "./fake-indexeddb.js";

const dbs = installFakeIndexedDB();
const remote: string[][] = [];
const store = await openBrowserStore({ name: "tinking-test", onRemote: (p) => remote.push(p) });
(globalThis as Record<string, unknown>).__tinkingBrowserStore = { store, remote, dbs };
