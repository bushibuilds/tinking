// Eyes (the service's CONTRACT section 57), site build only: uncaught errors and unhandled rejections, each message
// once a page (six sends a page at most, the timing among them), and once a visit the time to the thought's first frame
// and how long the first press waited, sent to the service's /api/oops. Only the stack's top frame goes, never the
// rest; the page's address and its fragment (a link's secret) never. Nothing about the person: the service keeps the
// message without addresses, tokens or quoted text, the top frame's file, the version, the browser's name, the surface
// and the device class; no account, address or thought.
import { VERSION } from "../constants.js";

let n = 0, painted = 0, sent = 0;
const seen = new Set<string>();
const send = (o: object): unknown => n++ < 6 && navigator.sendBeacon("/api/oops", JSON.stringify({ ...o, v: VERSION, s: location.hash.startsWith("#view=") ? "link" : "app" }));
const oops = (m: string, t?: string): unknown => !seen.has(m) && seen.add(m) && send({ m, t: t?.split("\n").find((l) => /:\d+:\d+/.test(l)) });
const timing = (i?: number): unknown => painted && !sent++ && send({ k: "t", p: painted, i, d: matchMedia("(pointer:coarse)").matches ? "phone" : "computer" });

/** Starts listening (once, at boot). */
export function eyesWatch(): void {
  addEventListener("error", (e) => oops(e.message, e.error?.stack || `${e.filename}:${e.lineno}:${e.colno}`));
  addEventListener("unhandledrejection", (e) => oops(String(e.reason?.message ?? e.reason), e.reason?.stack));
  addEventListener("pointerdown", (e) => timing(performance.now() - e.timeStamp), true);
  addEventListener("pagehide", () => timing());
}

/** The thought is drawn (the loader goes): its first frame's time, once. */
export function eyesPainted(): void {
  if (!painted) requestAnimationFrame(() => (painted = performance.now()));
}
