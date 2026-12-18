// Eyes (the service's CONTRACT section 57), site build only: uncaught errors and unhandled rejections (six sends a page at
// most, the timing among them), and once a visit the time to the thought's first frame and how long the first press waited, sent to the
// service's /api/oops. Nothing about the person: the service keeps the message without addresses, tokens or quoted text,
// the top frame, the version, the browser's name, the surface and the device class; no account, address or thought.
import { VERSION } from "../constants.js";

let n = 0, painted = 0, sent = 0;
const send = (o: object): unknown => n++ < 6 && navigator.sendBeacon("/api/oops", JSON.stringify({ ...o, v: VERSION, s: location.hash.startsWith("#view=") ? "link" : "app" }));
const timing = (i?: number): unknown => painted && !sent++ && send({ k: "t", p: painted, i, d: matchMedia("(pointer:coarse)").matches ? "phone" : "computer" });

/** Starts listening (once, at boot). */
export function eyesWatch(): void {
  addEventListener("error", (e) => send({ m: e.message, t: e.error?.stack || `${e.filename}:${e.lineno}:${e.colno}` }));
  addEventListener("unhandledrejection", (e) => send({ m: String(e.reason?.message ?? e.reason), t: e.reason?.stack }));
  addEventListener("pointerdown", (e) => timing(performance.now() - e.timeStamp), true);
  addEventListener("pagehide", () => timing());
}

/** The thought is drawn (the loader goes): its first frame's time, once. */
export function eyesPainted(): void {
  if (!painted) requestAnimationFrame(() => (painted = performance.now()));
}
