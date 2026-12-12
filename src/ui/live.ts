// A Field that lives in the cloud (site build only), the page side: where it is, public or private,
// and the doors the page calls besides the socket. The engine side is live-engine.ts; this file
// imports nothing from the engine, so the local app's page stays as it was.
export interface LiveTarget {
  h: string;
  s: string;
}

/** The live Field this page is at (`/@h/field`), or null. */
// `__SITE__ ? … : null`: in the local app's page LIVE is the constant null, so everything behind it is left out.
export const LIVE: LiveTarget | null = __SITE__ ? (() => {
  const m = /^\/@([a-z0-9][a-z0-9-]{1,30})\/([a-z0-9][a-z0-9-]{0,79})\/?$/.exec(location.pathname);
  return m ? { h: m[1]!, s: m[2]! } : null;
})() : null;

/** What the page shows of the Field's place in the cloud. */
export const liveInfo = { public: false, onPublic: null as null | ((p: boolean) => void) };

const enc = encodeURIComponent;

/** Public or private: the one switch on the Field. */
export async function setLivePublic(t: LiveTarget, value: boolean): Promise<boolean> {
  const res = await fetch(`/api/live/${enc(t.h)}/${enc(t.s)}/visibility`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ public: value }),
  });
  const j = (await res.json().catch(() => null)) as { public?: boolean; error?: string } | null;
  if (!res.ok || typeof j?.public !== "boolean") throw new Error(j?.error || "That did not work.");
  liveInfo.public = j.public;
  return j.public;
}

export async function deleteLive(t: LiveTarget): Promise<void> {
  const res = await fetch(`/api/live/${enc(t.h)}/${enc(t.s)}`, { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error || "That did not work.");
}
