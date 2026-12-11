// Strangers' Tinks are drawn in every reader's page: each text helper the page runs over a Tink, a
// title, a label or a chat message must be linear in its length, so no Tink of 60,000 characters
// (and no 2 MB Field of them) can stall the tab. Then: the same result as before for ordinary text.
// The expected values below were taken by running the code at a6ba997, before the rewrite.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  APPLE_NOTE_FIRST_RE,
  extractAskOptions,
  extractDirectAudioUrls,
  extractDirectEmbedVideos,
  extractDirectImageUrls,
  extractDirectPdfUrls,
  extractDirectVideoUrls,
  extractInlineMapLines,
  formatInlineMarkdown,
  hasPdfMedia,
  hasVideoMedia,
  isFileTokenLine,
  isFramelessMediaTink,
  isMediaTink,
  isPortalOrMapLine,
  isTableRule,
  renderChatMarkdown,
  rewriteAgentHeaderLine,
} from "../src/ui/render.js";
import { highlightCodeHtml } from "../src/ui/wave2-cards.js";
import { replaceDisplayMath, tokenizeMathExpressions } from "../src/ui/wave3-cards.js";
import type { Card } from "../src/types.js";

const N = 60_000;

function card(text: string): Card {
  return {
    id: "a", x: 0, y: 0, w: 248, h: 98, text, color: "paper", boxId: null, locked: false,
    author: "imported", adoptedHash: null, status: "idle", lastOutput: null,
    lastError: null, lastRunAt: null, createdAt: "", updatedAt: "",
  } as Card;
}

const HELPERS: Record<string, (t: string) => unknown> = {
  formatInlineMarkdown,
  renderChatMarkdown,
  extractDirectPdfUrls,
  extractDirectImageUrls,
  extractDirectVideoUrls,
  extractDirectAudioUrls,
  extractDirectEmbedVideos,
  isMediaTink: (t) => isMediaTink(card(t)),
  isFramelessMediaTink: (t) => isFramelessMediaTink(card(t)),
  hasPdfMedia: (t) => hasPdfMedia(card(t)),
  hasVideoMedia: (t) => hasVideoMedia(card(t)),
  isFileTokenLine,
  tokenizeMathExpressions: (t) => tokenizeMathExpressions(t, []),
  replaceDisplayMath: (t) => replaceDisplayMath(t, (m) => m),
  isPortalOrMapLine,
  extractInlineMapLines,
  isTableRule,
  extractAskOptions: (t) => extractAskOptions(card(t)),
  appleNoteFirstLine: (t) => APPLE_NOTE_FIRST_RE.exec(t),
  rewriteAgentHeaderLine: (t) => rewriteAgentHeaderLine(t, { model: "sonnet" }),
  highlightCodeHtml: (t) => highlightCodeHtml(t),
};

/** [what comes first, the unit repeated, what ends it]. */
const UNITS: Array<[string, string, string]> = [
  // The six an independent review found quadratic.
  ["```compute", "\n", "x"],
  ["", "[", ""],
  ["http://", ".png#", " x"],
  ["http://", ".mp3?", " x"],
  ["", "\\(", ""],
  ["", "[[file:", ""],
  // And the rest of the sweep.
  ["", "http://", ""], ["", "**", ""], ["", "`", ""], ["", "~~", ""], ["[a", "](http://x", ""],
  ["", "[a](http://x", ""], ["", "$", ""], ["", "$$", "x"], ["", "| ", ""], ["", "|--", "x"], ["", "- [ ] ", ""],
  ["", "#", ""], ["", "@a", ""], ["", "<", ""], ["", "&", ""], ["", "[[", ""], ["", "\\[", ""], ["", "\\]", ""],
  ["http://", ".pdf#", " x"], ["[a](http://", ".pdf#", " x"], ["", "http://a.pdf", "x"], ["", "](", ""], ["", "![", ""],
  ["/portal ", " ", "!"], ["/map ", " ", "a\u2028b"], ["📍", " ", "a\u2028b"], ["", " ", "x"], ["", "\n", "x"],
  ["", "[[a]", ""], ["", "\\(a\n", ""], ["", "*a", ""], ["# ", "x ", ""], ["> ", "\\(", ""],
  ["/notes", " ", "\u2028x"], ["|--|--", " ", "x"], ["# ", " ", "\u2028x"], ["1.", " ", "\u2028x"], ["/ai", "a", "\u2028x"],
  ["/ai", "[a]", "\u2028x"], ["/ai ", "[", ""],
  // Code in a fence: comments and strings with no closer.
  ["", "/* ", ""], ["", "\"\\", ""], ["", "'\\'", ""], ["", "`\\`", ""], ["", "\"", ""],
];

function shape([pre, unit, post]: [string, string, string], n: number, lines: boolean): string {
  const k = n - pre.length - post.length;
  let body = unit.repeat(Math.ceil(k / unit.length)).slice(0, k);
  if (lines) body = Array.from({ length: Math.ceil(k / 100) }, (_, i) => body.slice(i * 100, i * 100 + 99)).join("\n");
  return pre + body + post;
}

function time(f: (t: string) => unknown, text: string): number {
  let best = Infinity;
  for (let i = 0; i < 2; i++) {
    const t0 = performance.now();
    f(text);
    best = Math.min(best, performance.now() - t0);
  }
  return best;
}

describe("the page's text helpers are linear in the text", () => {
  const slowest: Array<{ label: string; ms: number; name: string; u: [string, string, string]; lines: boolean }> = [];

  for (const [name, f] of Object.entries(HELPERS)) {
    it(`${name}: every shape of 60,000 characters in under 100 ms`, () => {
      for (const u of UNITS) for (const lines of [false, true]) {
        const text = shape(u, N, lines);
        const ms = time(f, text);
        const label = `${name} on ${JSON.stringify(u)}${lines ? " in 600 lines" : ""}`;
        slowest.push({ label, ms, name, u, lines });
        assert.ok(ms < 100, `${label}: ${ms.toFixed(0)} ms`);
      }
    });
  }

  it("the slowest shapes grow linearly: 30,000 to 120,000 characters costs under 8 times as much", () => {
    slowest.sort((a, b) => b.ms - a.ms);
    for (const s of slowest.slice(0, 12)) {
      const f = HELPERS[s.name]!;
      const small = time(f, shape(s.u, 30_000, s.lines));
      const big = time(f, shape(s.u, 120_000, s.lines));
      console.log(`# ${s.label}: ${s.ms.toFixed(1)} ms at 60,000; ${small.toFixed(1)} -> ${big.toFixed(1)} ms at 30,000 -> 120,000`);
      // Under a millisecond the clock says little: the floor keeps noise from failing the test.
      assert.ok(big < 8 * Math.max(small, 1), `${s.label}: ${small.toFixed(1)} -> ${big.toFixed(1)} ms`);
    }
  });
});


const INLINE: Array<[string, string]> = [
  ["plain words","plain words"],
  ["a [[tag]] b","a <span class=\"fw-tag\">[[tag]]</span> b"],
  ["[[a]] and [[b c]]","<span class=\"fw-tag\">[[a]]</span> and <span class=\"fw-tag\">[[b c]]</span>"],
  ["[[file:x.png]]",""],
  ["see [[file:a b.pdf]] here","see  here"],
  ["[[]]","[[]]"],
  ["[[ ]]","<span class=\"fw-tag\">[[ ]]</span>"],
  ["[[a]b]]","[[a]b]]"],
  ["**b** [[t]]","<strong>b</strong> <span class=\"fw-tag\">[[t]]</span>"],
  ["`[[x]]` [[y]]","<code style=\"font-family:var(--font-mono);font-size:11.5px;padding:0 4px;border-radius:4px;background:var(--bg-subtle)\">[[x]]</code> <span class=\"fw-tag\">[[y]]</span>"],
  ["http://a.com/x [[x]]","<a class=\"card-inline-link\" href=\"http://a.com/x\" target=\"_blank\" rel=\"noopener noreferrer\" data-open-url=\"http://a.com/x\">http://a.com/x</a> <span class=\"fw-tag\">[[x]]</span>"],
  ["$x^2$ here","<math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><msup><mi>x</mi><mn>2</mn></msup></math> here"],
  ["\\(a+b\\)","<math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mi>a</mi><mo>+</mo><mi>b</mi></math>"],
  ["\\(a\\) and \\(b\\)","<math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mi>a</mi></math> and <math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mi>b</mi></math>"],
  ["\\(a\n b\\)","\\(a\n b\\)"],
  ["$$x$$","<div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mi>x</mi></math></div>"],
  ["\\[x\\]","<div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mi>x</mi></math></div>"],
  ["$$ $$","$$ $$"],
  ["cost $5 and $10","cost $5 and $10"],
  ["@bob hi","<span class=\"card-mention\">@bob</span> hi"],
  ["a \\$ b","a $ b"],
  ["\\(\\)","\\(\\)"],
  ["\\(a","\\(a"],
  ["a\\)","a\\)"],
  ["[[file:]]",""],
  ["[[x]]]","<span class=\"fw-tag\">[[x]]</span>]"],
  ["\\(a\\(b\\)","<math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mi>a</mi><mo>(</mo><mi>b</mi></math>"],
  ["x \\(a \\) \\(b\\)","x <math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mi>a</mi></math> <math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mi>b</mi></math>"],
  ["$$a$$b$$c$$","<div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mi>a</mi></math></div>b<div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mi>c</mi></math></div>"],
  ["\\[a\\]\\[b\\]","<div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mi>a</mi></math></div><div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mi>b</mi></math></div>"],
  ["$$a\\[b$$\\]","<div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mi>a</mi><mo>[</mo><mi>b</mi></math></div>\\]"],
  ["[[a]] **[[b]]** [[file:c]] d","<span class=\"fw-tag\">[[a]]</span> <strong><span class=\"fw-tag\">[[b]]</span></strong>  d"],
  ["x [[file:a[1].png]] y","x [[file:a[1].png]] y"],
  ["[[file:a[1].png]]","[[file:a[1].png]]"],
];

const CHAT: Array<[string, string]> = [
  ["[a](http://x.com)","<p><a href=\"http://x.com\" target=\"_blank\" rel=\"noopener noreferrer\" data-open-url=\"http://x.com\">a</a></p>"],
  ["[a](https://x.com/p?q=1#h)","<p><a href=\"https://x.com/p?q=1#h\" target=\"_blank\" rel=\"noopener noreferrer\" data-open-url=\"https://x.com/p?q=1#h\">a</a></p>"],
  ["[**b**](http://x)","<p><a href=\"http://x\" target=\"_blank\" rel=\"noopener noreferrer\" data-open-url=\"http://x\"><strong>b</strong></a></p>"],
  ["[a](javascript:alert(1))","<p>[a](javascript:alert(1))</p>"],
  ["[a](http://x y)","<p>[a](http://x y)</p>"],
  ["[a](http://x)(b)","<p><a href=\"http://x\" target=\"_blank\" rel=\"noopener noreferrer\" data-open-url=\"http://x\">a</a>(b)</p>"],
  ["text [a](http://x) and [b](http://y)","<p>text <a href=\"http://x\" target=\"_blank\" rel=\"noopener noreferrer\" data-open-url=\"http://x\">a</a> and <a href=\"http://y\" target=\"_blank\" rel=\"noopener noreferrer\" data-open-url=\"http://y\">b</a></p>"],
  ["$$x^2$$","<div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><msup><mi>x</mi><mn>2</mn></msup></math></div>"],
  ["$$\n\\frac{a}{b}\n$$","<div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mfrac><mrow><mi>a</mi></mrow><mrow><mi>b</mi></mrow></mfrac></math></div>"],
  ["\\[a\\]","<div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mi>a</mi></math></div>"],
  ["\\[ \\]","<p>\\[ \\]</p>"],
  ["$$ $$ x","<p>$$ $$ x</p>"],
  ["a $$b","<p>a $$b</p>"],
  ["\\[a","<p>\\[a</p>"],
  ["$$a$$ and \\[b\\]","<div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mi>a</mi></math></div><p>and</p><div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mi>b</mi></math></div>"],
  ["```js\nconst a = 1;\n```","<div class=\"chat-code-block\"><div class=\"chat-code-bar\"><span class=\"chat-code-lang\">js</span><button type=\"button\" class=\"chat-code-copy\" data-code=\"const a = 1;\" aria-label=\"Copy code snippet\">Copy code</button></div><pre><code><span class=\"tok-kw\">const</span> a = <span class=\"tok-num\">1</span>;</code></pre></div>"],
  ["# H [a](http://x)","<h1>H <a href=\"http://x\" target=\"_blank\" rel=\"noopener noreferrer\" data-open-url=\"http://x\">a</a></h1>"],
  ["- [a](http://x)\n- b","<ul><li><a href=\"http://x\" target=\"_blank\" rel=\"noopener noreferrer\" data-open-url=\"http://x\">a</a></li><li>b</li></ul>"],
  ["| a | b |\n|---|---|\n| [x](http://y) | 2 |","<div class=\"chat-table-wrap\"><table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td><a href=\"http://y\" target=\"_blank\" rel=\"noopener noreferrer\" data-open-url=\"http://y\">x</a></td><td>2</td></tr></tbody></table></div>"],
  ["> q \\(x\\)","<blockquote>q <math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mi>x</mi></math></blockquote>"],
  ["1. one\n2. two","<ol><li>one</li><li>two</li></ol>"],
  ["[](http://x)","<p>[](http://x)</p>"],
  ["[a]( http://x)","<p>[a]( http://x)</p>"],
  ["[a](HTTP://X.COM)","<p>[a](HTTP://X.COM)</p>"],
  ["**[a](http://x/*y*)**","<p><strong><a href=\"http://x/*y*\" target=\"_blank\" rel=\"noopener noreferrer\" data-open-url=\"http://x/*y*\">a</a></strong></p>"],
  ["$$a$$$$b$$","<div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mi>a</mi></math></div><div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mi>b</mi></math></div>"],
  ["\\[a\\]$$b$$\\[c","<div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mi>a</mi></math></div><div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mi>b</mi></math></div><p>\\[c</p>"],
  ["x\n\n---\n\ny","<p>x</p><hr /><p>y</p>"],
  ["# Title","<h1>Title</h1>"],
  ["### three","<h3>three</h3>"],
  ["#### four","<p>#### four</p>"],
  ["#  spaced  title","<h1>spaced  title</h1>"],
  ["#\tx","<h1>x</h1>"],
  ["| a | b |\n| --- | :-: |\n| 1 | 2 |","<p>| a | b |<br />| --- | :-: |<br />| 1 | 2 |</p>"],
  ["| a | b |\n|---|\n| 1 |","<p>| a | b |<br />|---|<br />| 1 |</p>"],
  ["a | b\n--|--\nc | d","<div class=\"chat-table-wrap\"><table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>c</td><td>d</td></tr></tbody></table></div>"],
];

const PDF: Array<[string, Array<{ url: string; label: string; domain: string }>]> = [
  ["http://a.com/x.pdf",[{"url":"http://a.com/x.pdf","label":"x.pdf","domain":"a.com"}]],
  ["see https://a.com/x.pdf?page=2 now",[{"url":"https://a.com/x.pdf?page=2","label":"x.pdf","domain":"a.com"}]],
  ["HTTP://A.COM/X.PDF",[{"url":"HTTP://A.COM/X.PDF","label":"X.PDF","domain":"a.com"}]],
  ["[Paper](http://a.com/p.pdf)",[{"url":"http://a.com/p.pdf","label":"Paper","domain":"a.com"}]],
  ["[Paper](http://a.com/p.pdf#page=3)",[{"url":"http://a.com/p.pdf#page=3","label":"Paper","domain":"a.com"}]],
  ["[Paper](http://a.com/p.pdf?x=1&y=2)",[{"url":"http://a.com/p.pdf?x=1&y=2","label":"Paper","domain":"a.com"}]],
  ["[ Spaced ](http://a.com/p.pdf)",[{"url":"http://a.com/p.pdf","label":"Spaced","domain":"a.com"}]],
  ["[a](http://a.com/p.html)",[]],
  ["http://a.com/x.pdf http://a.com/x.pdf",[{"url":"http://a.com/x.pdf","label":"x.pdf","domain":"a.com"}]],
  ["http://a.com/a.pdf.html",[{"url":"http://a.com/a.pdf","label":"a.pdf","domain":"a.com"}]],
  ["http://a.com/a.pdf.b.pdf",[{"url":"http://a.com/a.pdf.b.pdf","label":"a.pdf.b.pdf","domain":"a.com"}]],
  ["http://a.com/a.pdf?x.pdfz",[{"url":"http://a.com/a.pdf?x.pdf","label":"a.pdf","domain":"a.com"}]],
  ["http://a.com/a.pdfx",[{"url":"http://a.com/a.pdf","label":"a.pdf","domain":"a.com"}]],
  ["http://.pdf",[]],
  ["http://x.pdf",[{"url":"http://x.pdf","label":"Document.pdf","domain":"x.pdf"}]],
  ["(http://a.com/x.pdf)",[{"url":"http://a.com/x.pdf","label":"x.pdf","domain":"a.com"}]],
  ["<http://a.com/x.pdf>",[{"url":"http://a.com/x.pdf","label":"x.pdf","domain":"a.com"}]],
  ["\"http://a.com/x.pdf\"",[{"url":"http://a.com/x.pdf","label":"x.pdf","domain":"a.com"}]],
  ["[a](http://b.pdf)[c](http://d.pdf)",[{"url":"http://b.pdf","label":"a","domain":"b.pdf"},{"url":"http://d.pdf","label":"c","domain":"d.pdf"}]],
  ["http://a.com/%E2%9C%93.pdf",[{"url":"http://a.com/%E2%9C%93.pdf","label":"✓.pdf","domain":"a.com"}]],
  ["http://a.com/x.pdf]rest",[{"url":"http://a.com/x.pdf","label":"x.pdf","domain":"a.com"}]],
  ["[see http://a.pdf](http://b.com)",[{"url":"http://a.pdf","label":"Document.pdf","domain":"a.pdf"}]],
  ["http://x[see more](http://b.pdf)",[{"url":"http://b.pdf","label":"see more","domain":"b.pdf"}]],
  ["http://a.pdf[see",[{"url":"http://a.pdf","label":"Document.pdf","domain":"a.pdf"}]],
  ["[a](http://x.pdf>y)",[{"url":"http://x.pdf","label":"Document.pdf","domain":"x.pdf"}]],
  ["http://http://a.pdf",[{"url":"http://http://a.pdf","label":"a.pdf","domain":"http"}]],
  ["text without links",[]],
  ["[a](http://x.pdf",[{"url":"http://x.pdf","label":"Document.pdf","domain":"x.pdf"}]],
  ["https://a.com/x.pdf#frag.pdf",[{"url":"https://a.com/x.pdf#frag.pdf","label":"x.pdf","domain":"a.com"}]],
  ["[a](http://x.pdf?q)http://y.pdf",[{"url":"http://x.pdf?q","label":"a","domain":"x.pdf"},{"url":"http://y.pdf","label":"Document.pdf","domain":"y.pdf"}]],
  ["[a](http://a.com/f(1).pdf)",[]],
  ["[a[1]](http://a.com/p.pdf)",[{"url":"http://a.com/p.pdf","label":"p.pdf","domain":"a.com"}]],
];

/** [text, [images, videos, sounds, isMediaTink, isFramelessMediaTink]]. */
const MEDIA: Array<[string, [string[], string[], string[], boolean, boolean]]> = [
  ["http://a.com/x.png",[["http://a.com/x.png"],[],[],true,true]],
  ["  https://a.com/x.JPG?w=2  ",[["https://a.com/x.JPG?w=2"],[],[],true,true]],
  ["http://a.com/x.png extra",[[],[],[],false,false]],
  ["http://a.com/x.mp4\nhttp://a.com/y.mp3",[[],["http://a.com/x.mp4"],["http://a.com/y.mp3"],true,false]],
  ["http://a.com/x.webm#t=3",[[],["http://a.com/x.webm#t=3"],[],true,true]],
  ["https://en.wikipedia.org/wiki/File:A.png",[[],[],[],false,false]],
  ["http://a.com/x.png\thttp://b.png",[[],[],[],false,false]],
  ["http://a.com/x.ogg",[[],[],["http://a.com/x.ogg"],false,false]],
  ["http://a.com/x.png.txt",[[],[],[],false,false]],
  ["nothing here",[[],[],[],false,false]],
  ["http://a.com/x.flac?x=1#y",[[],[],["http://a.com/x.flac?x=1#y"],false,false]],
  ["http://a.com/a b.png",[[],[],[],false,false]],
];

const FILE_TOKEN: Array<[string, boolean]> = [
  ["[[file:a.png]]",true],
  ["  [[file:a.png]] [[file:b.pdf]]  ",true],
  ["[[file:a.png]] text",false],
  ["[[file:]]",true],
  ["text",false],
  ["[[file:a",false],
  ["[[file:a]] [[tag]]",false],
  ["[[FILE:a]]",false],
  ["[[file:a[1].png]]",false],
];

/** [text, [the text with placeholders, the tokens]]. */
const MATH: Array<[string, [string, string[]]]> = [
  ["$x$",["\u0000MT0\u0000",["<math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mi>x</mi></math>"]]],
  ["$$x$$",["\u0000MT0\u0000",["<div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mi>x</mi></math></div>"]]],
  ["\\(x\\)",["\u0000MT0\u0000",["<math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mi>x</mi></math>"]]],
  ["\\[x\\]",["\u0000MT0\u0000",["<div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mi>x</mi></math></div>"]]],
  ["a \\(x\\) b \\(y\\)",["a \u0000MT0\u0000 b \u0000MT1\u0000",["<math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mi>x</mi></math>","<math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mi>y</mi></math>"]]],
  ["\\(x\ny\\)",["\\(x\ny\\)",[]]],
  ["\\(a \\(b\\)",["\u0000MT0\u0000",["<math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mi>a</mi><mo>(</mo><mi>b</mi></math>"]]],
  ["$$ $$",["$$ $$",[]]],
  ["\\[\\]",["\\[\\]",[]]],
  ["\\[ \\]",["\\[ \\]",[]]],
  ["$$a$$$$b$$",["\u0000MT0\u0000\u0000MT1\u0000",["<div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mi>a</mi></math></div>","<div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mi>b</mi></math></div>"]]],
  ["$$a",["$$a",[]]],
  ["\\[a",["\\[a",[]]],
  ["\\(a",["\\(a",[]]],
  ["\\(\\)",["\\(\\)",[]]],
  ["\\(a\\)\\(b\\)",["\u0000MT0\u0000\u0000MT1\u0000",["<math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mi>a</mi></math>","<math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mi>b</mi></math>"]]],
  ["$$a\\[b$$c\\]",["\u0000MT0\u0000c\\]",["<div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mi>a</mi><mo>[</mo><mi>b</mi></math></div>"]]],
  ["\\[a$$b\\]c$$",["\u0000MT0\u0000c$$",["<div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mi>a</mi><mo>$</mo><mo>$</mo><mi>b</mi></math></div>"]]],
  ["cost $5",["cost $5",[]]],
  ["$$\\frac{1}{2}$$ and $x$",["\u0000MT0\u0000 and \u0000MT1\u0000",["<div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mfrac><mrow><mn>1</mn></mrow><mrow><mn>2</mn></mrow></mfrac></math></div>","<math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mi>x</mi></math>"]]],
  ["line1\n\\(a\\)\nline3",["line1\n\u0000MT0\u0000\nline3",["<math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mi>a</mi></math>"]]],
  ["\\(a\nb\\) \\(c\\)",["\\(a\nb\\) \u0000MT0\u0000",["<math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mi>c</mi></math>"]]],
  ["$$\na\n$$",["\u0000MT0\u0000",["<div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mi>a</mi></math></div>"]]],
  ["\\[\nx\n\\]",["\u0000MT0\u0000",["<div class=\"fw-math-block\"><math xmlns=\"http://www.w3.org/1998/Math/MathML\" display=\"block\" class=\"fw-math\"><mi>x</mi></math></div>"]]],
  ["x\\)y\\(z",["x\\)y\\(z",[]]],
  ["\\(\\(a\\)",["\u0000MT0\u0000",["<math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mo>(</mo><mi>a</mi></math>"]]],
];

/** What /^\/(?:portal|board|field|doorway)\s+[a-zA-Z0-9_ -]+$/i or /^(?:📍|geo:|\/(?:map|location|place|geo)\b)\s*.+$/i said of the trimmed line. */
const PORTAL_OR_MAP: Array<[string, boolean]> = [
  ["/portal home",true],
  ["/PORTAL my field-1",true],
  ["/portal  two  spaces",true],
  ["/portal\ttab",true],
  ["/portal a\tb",false],
  ["/portal",false],
  ["/portal x!",false],
  ["/board b",true],
  ["📍 52.5, 13.4",true],
  ["📍52.5,13.4 (Berlin)",true],
  ["geo: x",true],
  ["/map Paris",true],
  ["/mapx",false],
  ["/map",false],
  ["/location \u2028x",true],
  ["/map a\u2028b",false],
  ["/place   q",true],
  ["plain",false],
];

/** What extractInlineMapLines gave with /^(?:📍|geo:|\/(?:map|location|place|geo)\b)\s*(.+)$/i (window has no
 *  location in Node, so the addresses start "https:"). */
const MAP_LINES: Array<[string, unknown]> = [
  ["/map Paris",[{"url":"https://www.openstreetmap.org/search?query=Paris","map":{"label":"Paris","query":"Paris"}}]],
  ["📍 52.5, 13.4",[{"url":"https://www.openstreetmap.org/?mlat=52.5&mlon=13.4#map=14/52.5/13.4","map":{"label":"52.5000, 13.4000","lat":52.5,"lon":13.4,"zoom":14}}]],
  ["/map   a  b",[{"url":"https://www.openstreetmap.org/search?query=a%20%20b","map":{"label":"a  b","query":"a  b"}}]],
  ["/map a\u2028b",[]],
  ["/location \u2028x",[]],
  ["geo:x",[]],
  ["/map",[]],
  ["/map \r\nq",[]],
  ["📍52.5,13.4 (Berlin)",[{"url":"https://www.openstreetmap.org/?mlat=52.5&mlon=13.4#map=14/52.5/13.4","map":{"label":"Berlin","lat":52.5,"lon":13.4,"zoom":14}}]],
  ["/map 91, 0",[{"url":"https://www.openstreetmap.org/search?query=91%2C%200","map":{"label":"91, 0","query":"91, 0"}}]],
  ["/place  Rome\n/map Oslo",[{"url":"https://www.openstreetmap.org/search?query=Rome","map":{"label":"Rome","query":"Rome"}},{"url":"https://www.openstreetmap.org/search?query=Oslo","map":{"label":"Oslo","query":"Oslo"}}]],
  ["geo: 10,20",[{"url":"https://www.openstreetmap.org/?mlat=10&mlon=20#map=14/10/20","map":{"label":"10.0000, 20.0000","lat":10,"lon":20,"zoom":14}}]],
  ["/mapx no",[]],
];

/** Whether /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]/ found display math (the card face then renders as markdown). */
const HAS_DISPLAY_MATH: Array<[string, boolean]> = [
  ["$$x$$",true],
  ["\\[x\\]",true],
  ["$$ $$",true],
  ["$$x",false],
  ["\\[x",false],
  ["a\\]b\\[",false],
  ["$$$",false],
  ["$$$$$",true],
  ["\\[\\]",false],
  ["\\[a\\]",true],
  ["plain",false],
];

/** isTableRule: what /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/ said of the trimmed line. */
const TABLE_RULE: Array<[string, boolean]> = [
  ["|---|---|",true],
  ["---|---",true],
  ["|:--|--:|",true],
  [" | :-: | --- | ",false],
  ["|--|",false],
  ["--",false],
  ["|---|---||",false],
  ["||---|---|",false],
  ["|---|---|\t",true],
  ["| --- | - |",false],
  ["|-- -|---|",false],
  ["---|---|---",true],
  ["|---|---| x",false],
  ["|:---:|:---:|:---:|",true],
  [":--|--:",true],
  ["|---| |",false],
  ["| - - |---|",false],
  ["",false],
  ["|",false],
  ["||",false],
];

/** The choices of an /ask, read with /^(\d+)[.)]\s+(.+)$/ before. */
const ASK: Array<[string, Array<{ index: number; label: string }>]> = [
  ["1. Yes\n2. No",[{"index":1,"label":"Yes"},{"index":2,"label":"No"}]],
  ["/ask Ship?\n1) one\n  2.   two  \n3.\n4.x\n10. ten",[{"index":1,"label":"one"},{"index":2,"label":"two"},{"index":10,"label":"ten"}]],
  ["1.  \u2028x",[{"index":1,"label":"x"}]],
  ["1. a\u2028b",[]],
  ["x",[]],
];

/** [whole match, title] of /^\s*\/(?:notes|applenotes|applenote|anote)(?:[ \t]+(.*))?$/i (the title is group 2 now). */
const APPLE_NOTE: Array<[string, [string, string | null] | null]> = [
  ["/notes",["/notes",null]],
  ["/notes My title",["/notes My title","My title"]],
  ["/NOTES \t https://www.icloud.com/notes/x",["/NOTES \t https://www.icloud.com/notes/x","https://www.icloud.com/notes/x"]],
  ["  /anote  a b  ",["  /anote  a b  ","a b  "]],
  ["/notes\u2028x",null],
  ["/notes x\u2028y",null],
  ["/notesx",null],
  ["/applenotes \t",["/applenotes \t",""]],
  ["/notes \u00a0t",["/notes \u00a0t","\u00a0t"]],
  ["/notes\tTab",["/notes\tTab","Tab"]],
];

const AGENT_HEADER: Array<[string, string]> = [
  ["/ai go","/ai [model=sonnet effort=high] go"],
  ["/ai [model=opus] go","/ai [model=sonnet effort=high] go"],
  ["  /claude [harness=claude][effort=low] go now","  /claude [harness=claude effort=high model=sonnet] go now"],
  ["/ai [sees=box] x","/ai [sees=box model=sonnet effort=high] x"],
  ["/ai\u2028x","/ai\u2028x"],
  ["/ai [a] b\u2028c","/ai [a] b\u2028c"],
  ["/chat [model=a, effort=b] topic","/chat [model=sonnet effort=high] topic"],
  ["note","note"],
  ["/ai[model=x]","/ai [model=sonnet effort=high]"],
  ["/ai [unclosed go","/ai [model=sonnet effort=high] [unclosed go"],
];

/** These hung the old renderChatMarkdown for good: the heading pattern refused "\r" and "\u2028", the
 *  paragraph loop stopped at the heading, and nothing moved on. Now they are headings. */
const HUNG_BEFORE: Array<[string, string]> = [
  ["# a\u2028b","<h1>a\u2028b</h1>"],
  ["## a\rb","<h2>a\rb</h2>"],
  ["x\n# heading\u2029two","<p>x</p><h1>heading\u2029two</h1>"],
];

/** highlightCodeHtml, the colours of code in a fence. */
const CODE: Array<[string, string]> = [
  ["const a = 1;","<span class=\"tok-kw\">const</span> a = <span class=\"tok-num\">1</span>;"],
  ["function f(x) { return x * 2; }","<span class=\"tok-kw\">function</span> <span class=\"tok-fn\">f</span>(x) { <span class=\"tok-kw\">return</span> x * <span class=\"tok-num\">2</span>; }"],
  ["// a comment\nlet b","<span class=\"tok-com\">// a comment</span>\n<span class=\"tok-kw\">let</span> b"],
  ["# python comment\ndef g():","<span class=\"tok-com\"># python comment</span>\n<span class=\"tok-kw\">def</span> <span class=\"tok-fn\">g</span>():"],
  ["/* block */ x","<span class=\"tok-com\">/* block */</span> x"],
  ["/* open block\nx = 1","/* open block\nx = <span class=\"tok-num\">1</span>"],
  ["a /* one */ b /* two */","a <span class=\"tok-com\">/* one */</span> b <span class=\"tok-com\">/* two */</span>"],
  ["s = \"text\"","s = <span class=\"tok-str\">&quot;text&quot;</span>"],
  ["s = 'it' + \"s\"","s = <span class=\"tok-str\">&#39;it&#39;</span> + <span class=\"tok-str\">&quot;s&quot;</span>"],
  ["t = `multi\nline`","t = <span class=\"tok-str\">`multi\nline`</span>"],
  ["q = \"esc \\\" quote\"","q = <span class=\"tok-str\">&quot;esc \\&quot; quote&quot;</span>"],
  ["q = \"unclosed\nnext\"","q = &quot;unclosed\nnext&quot;"],
  ["q = \"\\\"","q = &quot;\\&quot;"],
  ["x = 0x1F + 3.14 + 2e10","x = <span class=\"tok-num\">0x1F</span> + <span class=\"tok-num\">3.14</span> + <span class=\"tok-num\">2e10</span>"],
  ["SELECT * FROM t WHERE a = 1","<span class=\"tok-kw\">SELECT</span> * <span class=\"tok-kw\">FROM</span> t <span class=\"tok-kw\">WHERE</span> a = <span class=\"tok-num\">1</span>"],
  ["class Foo extends Bar {}","<span class=\"tok-kw\">class</span> <span class=\"tok-typ\">Foo</span> <span class=\"tok-kw\">extends</span> <span class=\"tok-typ\">Bar</span> {}"],
  ["print(\"a\") # c","<span class=\"tok-fn\">print</span>(<span class=\"tok-str\">&quot;a&quot;</span>) <span class=\"tok-com\"># c</span>"],
  ["\"a\" 'b' `c`","<span class=\"tok-str\">&quot;a&quot;</span> <span class=\"tok-str\">&#39;b&#39;</span> <span class=\"tok-str\">`c`</span>"],
  ["'\\\\' after","<span class=\"tok-str\">&#39;\\\\&#39;</span> after"],
  ["`\\`` x","<span class=\"tok-str\">`\\``</span> x"],
  ["*/ stray","*/ stray"],
  ["/*/ x */","<span class=\"tok-com\">/*/ x */</span>"],
  ["a\"b\"c","a<span class=\"tok-str\">&quot;b&quot;</span>c"],
  ["\"\"''``","<span class=\"tok-str\">&quot;&quot;</span><span class=\"tok-str\">&#39;&#39;</span><span class=\"tok-str\">``</span>"],
  ["if (x) { y() }","<span class=\"tok-kw\">if</span> (x) { <span class=\"tok-fn\">y</span>() }"],
  ["<div class=\"a\">&amp;</div>","&lt;div <span class=\"tok-kw\">class</span>=<span class=\"tok-str\">&quot;a&quot;</span>&gt;&amp;amp;&lt;/div&gt;"],
  ["\"\\\n\" z","&quot;\\\n&quot; z"],
];

/** Where the result changes on purpose: a label or tag holding "[", an address holding "(". Those
 *  are what let a run of openers be read again from each one. */
const ON_PURPOSE: Array<{ f: string; t: string; why: string; old: unknown; now: unknown }> = [
  {"f":"formatInlineMarkdown","t":"[[a[b]]","why":"a tag that holds [ is no longer a tag","old":"<span class=\"fw-tag\">[[a[b]]</span>","now":"[[a[b]]"},
  {"f":"formatInlineMarkdown","t":"[[[x]]]","why":"the tag starts at the last [[ of a run, not the first","old":"<span class=\"fw-tag\">[[[x]]</span>]","now":"[<span class=\"fw-tag\">[[x]]</span>]"},
  {"f":"renderChatMarkdown","t":"[a](http://x.com/a_(b))","why":"an address holding ( is no longer a link (the old one was cut at the ) anyway)","old":"<p><a href=\"http://x.com/a_(b\" target=\"_blank\" rel=\"noopener noreferrer\" data-open-url=\"http://x.com/a_(b\">a</a>)</p>","now":"<p>[a](http://x.com/a_(b))</p>"},
  {"f":"renderChatMarkdown","t":"[x [y](http://z)","why":"a label holding [ : the link starts at the last [","old":"<p><a href=\"http://z\" target=\"_blank\" rel=\"noopener noreferrer\" data-open-url=\"http://z\">x [y</a></p>","now":"<p>[x <a href=\"http://z\" target=\"_blank\" rel=\"noopener noreferrer\" data-open-url=\"http://z\">y</a></p>"},
  {"f":"renderChatMarkdown","t":"[a](http://x/(1)/)","why":"an address holding ( is no longer a link","old":"<p><a href=\"http://x/(1\" target=\"_blank\" rel=\"noopener noreferrer\" data-open-url=\"http://x/(1\">a</a>/)</p>","now":"<p>[a](http://x/(1)/)</p>"},
  {"f":"isFileTokenLine","t":"[[file:a[b]]","why":"a file token that holds [ is no longer a file token","old":true,"now":false},
  {"f":"extractDirectPdfUrls","t":"[a [b](http://c.pdf)","why":"a label holding [ : the link starts at the last [","old":[{"url":"http://c.pdf","label":"a [b","domain":"c.pdf"}],"now":[{"url":"http://c.pdf","label":"b","domain":"c.pdf"}]},
];

describe("the rewritten patterns give the same result as before on ordinary text", () => {
  it("formatInlineMarkdown", () => {
    for (const [t, want] of INLINE) assert.equal(formatInlineMarkdown(t), want, JSON.stringify(t));
  });
  it("renderChatMarkdown", () => {
    for (const [t, want] of CHAT) assert.equal(renderChatMarkdown(t), want, JSON.stringify(t));
  });
  it("extractDirectPdfUrls", () => {
    for (const [t, want] of PDF) assert.deepEqual(extractDirectPdfUrls(t), want, JSON.stringify(t));
  });
  it("direct pictures, clips and sounds", () => {
    for (const [t, want] of MEDIA) {
      const got = [extractDirectImageUrls(t), extractDirectVideoUrls(t), extractDirectAudioUrls(t), isMediaTink(card(t)), isFramelessMediaTink(card(t))];
      assert.deepEqual(got, want, JSON.stringify(t));
    }
  });
  it("isFileTokenLine", () => {
    for (const [t, want] of FILE_TOKEN) assert.equal(isFileTokenLine(t), want, JSON.stringify(t));
  });
  it("tokenizeMathExpressions", () => {
    for (const [t, want] of MATH) {
      const tokens: string[] = [];
      assert.deepEqual([tokenizeMathExpressions(t, tokens), tokens], want, JSON.stringify(t));
    }
  });
  it("portal and map lines", () => {
    for (const [t, want] of PORTAL_OR_MAP) assert.equal(isPortalOrMapLine(t.trim()), want, JSON.stringify(t));
    for (const [t, want] of MAP_LINES) assert.deepEqual(extractInlineMapLines(t), want, JSON.stringify(t));
  });
  it("table rules, /ask choices, Apple Note titles and agent headers", () => {
    for (const [t, want] of TABLE_RULE) assert.equal(isTableRule(t), want, JSON.stringify(t));
    for (const [t, want] of ASK) assert.deepEqual(extractAskOptions(card(t)), want, JSON.stringify(t));
    for (const [t, want] of APPLE_NOTE) {
      const m = APPLE_NOTE_FIRST_RE.exec(t);
      assert.deepEqual(m ? [m[0], m[2] ?? null] : null, want, JSON.stringify(t));
    }
    for (const [t, want] of AGENT_HEADER) assert.equal(rewriteAgentHeaderLine(t, { model: "sonnet", effort: "high" }), want, JSON.stringify(t));
  });
  it("a heading holding a line separator is drawn, where the old code never returned", () => {
    for (const [t, want] of HUNG_BEFORE) assert.equal(renderChatMarkdown(t), want, JSON.stringify(t));
  });
  it("highlightCodeHtml", () => {
    for (const [t, want] of CODE) assert.equal(highlightCodeHtml(t), want, JSON.stringify(t));
  });
  it("display math is found where it was", () => {
    for (const [t, want] of HAS_DISPLAY_MATH) assert.equal(replaceDisplayMath(t, () => "") !== t, want, JSON.stringify(t));
  });
  it("and differs only where it should", () => {
    const fns: Record<string, (t: string) => unknown> = { formatInlineMarkdown, renderChatMarkdown, isFileTokenLine, extractDirectPdfUrls };
    for (const d of ON_PURPOSE) {
      assert.notDeepEqual(d.now, d.old, d.why);
      assert.deepEqual(fns[d.f]!(d.t), d.now, `${d.f} ${JSON.stringify(d.t)}: ${d.why}`);
    }
  });
});
