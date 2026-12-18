// Every form a door's target takes, pointed at a new address (src/cli/doors.ts). The same cases as the service's
// test/door-names.test.mjs, which reads the same forms (src/door-names.js there).
import { test } from "node:test";
import assert from "node:assert/strict";
import { doorTargets, pointDoors, targetOf, type DoorTarget } from "../src/cli/doors.js";
import type { FieldDocument } from "../src/types.js";

const CASES: Array<[string, string | null, string, string | null]> = [
  // [text, deep, expected text, expected deep]
  ["[[field:child]]", null, "[[field:@tink/f-child]]", null],
  ["Go [[field:@tink/child]] now", null, "Go [[field:@tink/f-child]] now", null],
  ["[[field:child.field.json]]", null, "[[field:@tink/f-child]]", null],
  ["[[field:./child.json]]", null, "[[field:@tink/f-child]]", null],
  ["/portal The Child\nmore", null, "/portal @tink/f-child\nmore", null],
  ["/doorway child", null, "/doorway @tink/f-child", null],
  ["/button Open\n[[field:child]]", null, "/button Open\n[[field:@tink/f-child]]", null],
  ["https://tinking.app/@tink/child", null, "https://tinking.app/@tink/f-child", null],
  ["(see https://view.tinking.app/app/#view=@tink/child)", null, "(see https://view.tinking.app/app/#view=@tink/f-child)", null],
  ["https://tinking.app/@tink/child/c-12", null, "https://tinking.app/@tink/f-child/c-12", null],
  ["/@tink/child", null, "/@tink/f-child", null],
  ["https://example.com/@tink/child", null, "https://example.com/@tink/child", null],
  ["[[field:@anna/child]]", null, "[[field:@anna/child]]", null],
  ["[[field:f-there]]", null, "[[field:f-there]]", null],
  ["x", "child", "x", "@tink/f-child"],
  ["x", "@tink/the-child", "x", "@tink/f-child"],
  ["x", "@anna/child", "x", "@anna/child"],
];
const resolve = (t: DoorTarget) => (t.h && t.h !== "tink" ? "keep" : t.name === "child" || t.name === "the-child" ? "@tink/f-child" : t.name === "f-there" ? "keep" : "missing");

test("every form of a door is pointed at the new address; someone else's, another site's and a thought that is there stay", () => {
  for (const [text, deep, want, wantDeep] of CASES) {
    const doc = { cards: [{ id: "a", text, ...(deep ? { meta: { deep } } : {}) }] } as unknown as FieldDocument;
    const { doc: out, missing } = pointDoors(doc, resolve);
    assert.equal(out.cards[0]!.text, want, text);
    if (wantDeep) assert.equal(out.cards[0]!.meta!.deep, wantDeep);
    assert.deepEqual(missing, [], text);
    assert.equal(doc.cards[0]!.text, text, "the document given is not changed");
  }
});

test("a door to nothing is said once per Tink; provenance is pointed without ever being missing; targets are read once", () => {
  const doc = { cards: [
    { id: "a", text: "[[field:ghost]] [[field:ghost]]", meta: { deep: "ghost" } },
    { id: "b", text: "y", meta: { provenance: { forkedFromField: "child", originField: "nowhere", originCardId: "c1" } } },
  ] } as unknown as FieldDocument;
  const { doc: out, missing } = pointDoors(doc, resolve);
  assert.deepEqual(missing, [{ cardId: "a", door: "[[field:ghost]]" }, { cardId: "a", door: "deep ghost" }]);
  assert.deepEqual(out.cards[1]!.meta!.provenance, { forkedFromField: "f-child", forkedFromHandle: "tink", originField: "nowhere", originCardId: "c1" });
  assert.deepEqual(doorTargets(doc).map((t) => t.name).sort(), ["child", "ghost", "nowhere"]);
  assert.deepEqual(targetOf("@Tink/My Child.field.json"), { h: "tink", name: "my-child" });
  assert.equal(targetOf("   "), null);
});
