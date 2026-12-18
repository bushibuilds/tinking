// The first-visit thought browsers kept before 0.33.0 (`hello`, `hello-2`, ..., titled Hello): each Tink and box of
// every version the app and the site seeded, as a hash of its id and words. On start its untouched Tinks and
// boxes go (moved ones too), then the thought if nothing else is in it. A Tink a person wrote or rewrote stays,
// and a thought with none of them is never touched.
import type { FieldStore } from "../engine/runtime.js";

const SEED = new Set("u64k vhwp luo3 9pgd 5zsa xh42 ekc4 6upq rjm7 ff4n 4lhs xsoq g43c ufiz kv2d 1z6a sd5c d9sh ua57 5wpi j9fq 99bb 84ri k789 82vy k4gt 0mhx 208z cqjl m6mn rjhc 6r44 l2z1 fs30 klc9 js1e yxki ib1b fyqv tviu f0du 3lwl ccvh 2gal wg0d 0xwt z6hi xm0f 325v 5mfl kwfr q751 0hfi re3h 8fb7 9yu1 bxad jqej arxt 5h6d anie z1mz a2as a0e1 tbka 9ff2 wrwi cflv 9i09 978c vgql 1d6h".split(" "));
const seeded = (id: string, words?: string | null) => {
  let x = 0x811c9dc5;
  const s = `${id}\n${words ?? ""}`;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619);
  return SEED.has((x >>> 0).toString(36).slice(-4));
};

export function dropOldHello(store: FieldStore): void {
  try {
    localStorage.removeItem("tinking:hello");
  } catch {
    // no storage here
  }
  for (const id of store.listFields()) {
    try {
      const doc = store.loadReadOnly(id);
      if (!/^hello(-\d+)?$/.test(id) || !/^Hello( \d+)?$/.test(doc.title ?? "")) continue;
      const cards = doc.cards.filter((c) => seeded(c.id, c.text)), boxes = doc.boxes.filter((b) => seeded(b.id, b.title));
      if (!cards.length) continue;
      if (cards.length === doc.cards.length && boxes.length === doc.boxes.length && !doc.strokes?.length) {
        store.deleteField(id);
        continue;
      }
      for (const c of cards) store.deleteCard(id, c.id);
      for (const b of boxes) if (!store.loadReadOnly(id).cards.some((c) => c.boxId === b.id)) store.deleteBox(id, b.id);
    } catch {
      // a thought that cannot be read is left as it is
    }
  }
}
