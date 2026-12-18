// A picture is asked for at the size it shows (CONTRACT section 53): the Tink's width in the Field, times the
// zoom, times the screen's density (two at most), rounded up to a rung of the ladder the service keeps.
import { describe, it } from "node:test";
import assert from "node:assert/strict";

const win = { devicePixelRatio: 3 };
(globalThis as unknown as { window: typeof win }).window = win;
const { PICTURE_LADDER, fitPicture, rungFor, setPictureZoom, sizedImg } = await import("../src/ui/rich-cards.js");

/** Just enough of an <img> for sizedImg and fitPicture. */
function img(): HTMLImageElement & { fire(): void } {
  const on: Array<() => void> = [];
  return {
    dataset: {} as DOMStringMap,
    src: "",
    style: {},
    complete: false,
    naturalWidth: 0,
    addEventListener: (type: string, f: () => void) => type === "load" && on.push(f),
    fire: () => on.forEach((f) => f()),
  } as unknown as HTMLImageElement & { fire(): void };
}

describe("picture sizes by the size they show", () => {
  it("rounds up to a rung of a small fixed ladder, never past its top", () => {
    assert.deepEqual(PICTURE_LADDER, [240, 480, 960, 1920]);
    assert.deepEqual([0, 1, 240, 241, 480, 481, 960, 961, 1920, 1921, 14522].map(rungFor), [240, 240, 240, 480, 480, 960, 960, 1920, 1920, 1920, 1920]);
  });

  it("asks by the width shown: the Field's width times the zoom times the density, two at most", () => {
    win.devicePixelRatio = 3;
    for (const [w, z, want] of [
      [2600, 0.015, 240], // a big Tink on a phone that shows the whole thought: 78 px on the screen
      [2600, 0.1, 960],
      [1440, 1, 1920],
      [300, 1, 960],
      [120, 1, 240],
    ] as const) {
      setPictureZoom(z);
      const i = img();
      sizedImg(i, `/api/f/tink/wall/files/0123456789-p${w}${z}.png`, w);
      assert.equal(i.src, `/api/f/tink/wall/files/0123456789-p${w}${z}.png?w=${want}&o=0`, `${w} at ${z}`);
    }
    win.devicePixelRatio = 1;
    setPictureZoom(1);
    const one = img();
    sizedImg(one, "/api/f/tink/wall/files/0123456789-one.png", 300);
    assert.equal(one.src, "/api/f/tink/wall/files/0123456789-one.png?w=480&o=0");
  });

  it("sizes the owner's and a member's live addresses and a view link's, and leaves every other address alone", () => {
    win.devicePixelRatio = 2;
    setPictureZoom(0.2);
    const at = (src: string) => {
      const i = img();
      sizedImg(i, src, 1000);
      return i.src;
    };
    assert.equal(at("/api/live/ann/f-abcde/files/0123456789-a.jpg"), "/api/live/ann/f-abcde/files/0123456789-a.jpg?w=480&o=0");
    assert.equal(at("/api/f/ann/f-abcde/files/0123456789-b.jpg?k=AbCdEfGhIjKlMnOpQrStUv"), "/api/f/ann/f-abcde/files/0123456789-b.jpg?k=AbCdEfGhIjKlMnOpQrStUv&w=480&o=0");
    for (const other of ["blob:http://127.0.0.1/abc", "data:image/png;base64,AAAA", "https://example.com/a.png", "/api/live/ann/f-abcde/files/a.png?w=99&o=0", "/api/f/ann/f/files/a.png?x=1"]) {
      assert.equal(at(other), other);
    }
  });

  it("a Tink drawn again takes the width its picture was last shown at (in the cache: nothing blinks)", () => {
    win.devicePixelRatio = 2;
    setPictureZoom(1);
    const src = "/api/f/tink/wall/files/0123456789-again.png";
    const first = img();
    sizedImg(first, src, 1000);
    assert.equal(first.src, `${src}?w=1920&o=0`);
    first.fire(); // it arrived
    setPictureZoom(0.05);
    const again = img();
    sizedImg(again, src, 1000);
    assert.equal(again.src, `${src}?w=1920&o=0`, "not a smaller one that is not there yet");
  });

  it("at rest: one not yet arrived is asked for at the width it shows, or the smallest when it is far off the screen", () => {
    win.devicePixelRatio = 2;
    setPictureZoom(0.05);
    const near = img();
    sizedImg(near, "/api/f/tink/wall/files/0123456789-near.png", 2000);
    assert.equal(near.src, "/api/f/tink/wall/files/0123456789-near.png?w=240&o=0");
    fitPicture(near, 0.5);
    assert.equal(near.src, "/api/f/tink/wall/files/0123456789-near.png?w=1920&o=0");
    setPictureZoom(0.5);
    const far = img();
    sizedImg(far, "/api/f/tink/wall/files/0123456789-far.png", 2000);
    assert.equal(far.src, "/api/f/tink/wall/files/0123456789-far.png?w=1920&o=0");
    fitPicture(far, 0);
    assert.equal(far.src, "/api/f/tink/wall/files/0123456789-far.png?w=240&o=0");
  });
});
