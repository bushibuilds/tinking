// The Back trail (site build): the pages of Tinking this tab has been on, newest last, at most 30, kept
// in sessionStorage "tinking:trail" as [{"url": "<path+search>"}]. The service's pages keep the same
// list. A page adds itself on load, unless it is already the last; coming to the page before the last
// is a Back, and the last is dropped instead. Storage that is missing or broken is an empty trail.
const KEY = "tinking:trail";
type Step = { url: string };
const here = () => location.pathname + location.search;

function read(): Step[] {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v.filter((s): s is Step => typeof s?.url === "string") : [];
  } catch {
    return [];
  }
}

/**
 * This page was loaded, or (`was` null) shown again from the back/forward cache; or (with `was`) it changed its own
 * address from `was`, and its step in the trail follows. A page already on the trail drops every step after it (a
 * Back, or a place on the way entered again: Back never loops); entered again by a link, its Back is that step's
 * (history state tkJump, as the service's pages).
 */
export function noteTrail(was?: string | null): void {
  const t = read();
  const u = here();
  if (t[t.length - 1]?.url === u) return;
  let i = t.length - 2;
  while (i >= 0 && t[i]!.url !== u) i--;
  if (was && t[t.length - 1]?.url === was) t[t.length - 1] = { url: u };
  else if (i >= 0) {
    t.length = i + 1;
    if (was === undefined && (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type !== "back_forward")
      history.replaceState({ ...history.state, tkJump: 1 }, "");
  } else t.push({ url: u });
  try {
    sessionStorage.setItem(KEY, JSON.stringify(t.slice(-30)));
  } catch {
    // No storage: Back goes to the parent.
  }
}

/** The page before this one, or null when this tab came from outside Tinking. */
export function trailBack(): string | null {
  const t = read();
  return t.length > 1 ? t[t.length - 2]!.url : null;
}

/** Back along the trail: the browser's Back, or after a place entered again by a link, that trail step. */
export function trailGo(): void {
  if ((history.state as { tkJump?: 1 } | null)?.tkJump) location.assign(trailBack()!);
  else history.back();
}

/** A short name for where Back goes (shown beside ← on a desk), or "" when it has none. */
export function trailLabel(url: string): string {
  const u = new URL(url, location.origin);
  const p = u.pathname.replace(/\/$/, "");
  if (p === "" || p === "/collective") return u.searchParams.get("mode") === "mine" ? "Desk" : "Collective";
  if (p === "/desk") return "Desk";
  if (p === "/notifications") return "Notifications";
  if (p === "/settings") return "Settings";
  return /^\/@[a-z0-9-]+$/.test(p) ? p.slice(1) : "";
}
