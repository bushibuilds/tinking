export const BRAND = "tinking" as const;
export const BRAND_DISPLAY = "Tinking" as const;
/** The same as "version" in package.json (test/version.test.ts holds them together). */
export const VERSION = "0.36.6" as const;

export const APP_URI = `ui://${BRAND}/canvas.html` as const;

export const CARD_COLORS = [
  "paper",
  "sky",
  "butter",
  "sage",
  "peach",
  "lavender",
] as const;

export const WIRE_KINDS = [
  "flow",
  "context",
  "dep",
  "yes",
  "no",
  "loop",
  "watch",
] as const;

export const MAX_DIRECT_CARD_CHARS = 8000;
export const MAX_NEIGHBOR_CARD_CHARS = 1600;
export const MAX_TOTAL_SUBGRAPH_CHARS = 140000;
export const DEFAULT_LOOP_MAX = 3;
export const HARD_LOOP_MAX = 8;
export const MAX_UNDO_SNAPSHOTS = 16;
export const MAX_ASSET_BYTES = 20 * 1024 * 1024;
export const PRESENCE_TTL_MS = 10 * 60 * 1000;
export const MAX_CONCURRENT_DISPATCHES = 2;
export const MAX_WATCH_DISPATCHES_PER_EPOCH = 4;
export const MAX_CRON_DISPATCHES_PER_EPOCH = 16;
export const DEFAULT_CARD_W = 248;
export const DEFAULT_CARD_H = 98;
export const DEFAULT_AGENT_W = 500;
export const DEFAULT_AGENT_H = 180;
export const DEFAULT_TERM_W = 440;
export const DEFAULT_TERM_H = 248;
export const DEFAULT_CHAT_W = 480;
export const DEFAULT_CHAT_H = 500;
export const DEFAULT_BOX_W = 420;
export const DEFAULT_BOX_H = 280;
