// The way to the page's rare parts (rare.ts) for the modules that draw Tinks: the site's page carries rare.ts; the
// app's page (dist/canvas.html) asks its server for dist/rare.js the first time. app.ts says how (rareFrom).
import type * as R from "./rare.js";

export type Rare = typeof R;
let from: (() => Promise<Rare>) | null = null;
export const rareFrom = (f: () => Promise<Rare>): void => void (from = f);
export const rarePart = (): Promise<Rare> => (from ? from() : Promise.reject(new Error("not here")));
