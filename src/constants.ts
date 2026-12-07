export const BRAND = "fieldwork" as const;
export const BRAND_DISPLAY = "Fieldwork" as const;
export const VERSION = "0.1.0" as const;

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
export const MAX_NEIGHBOR_CARD_CHARS = 800;
export const MAX_TOTAL_SUBGRAPH_CHARS = 32000;
export const DEFAULT_LOOP_MAX = 3;
export const HARD_LOOP_MAX = 8;
export const MAX_UNDO_SNAPSHOTS = 16;
export const DEFAULT_CARD_W = 260;
export const DEFAULT_CARD_H = 112;
export const DEFAULT_TERM_W = 460;
export const DEFAULT_TERM_H = 260;
export const DEFAULT_BOX_W = 420;
export const DEFAULT_BOX_H = 280;
