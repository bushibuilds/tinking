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
import { extractFieldPortalTargets, highlightCodeHtml, isPureFieldPortalText } from "../src/ui/wave2-cards.js";
import { latexToMathMl, replaceDisplayMath, tokenizeMathExpressions } from "../src/ui/wave3-cards.js";
import { effectiveCardWidth } from "../src/ui/spatial-index.js";
import { lineOptions } from "../src/ui/hints.js";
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
  // Found by drawing whole Fields: the width the page gives a Tink, portals, the LaTeX reader, options.
  effectiveCardWidth: (t) => effectiveCardWidth(card(t), "idea"),
  isPureFieldPortalText,
  extractFieldPortalTargets,
  latexToMathMl: (t) => latexToMathMl(t, true),
  lineOptions,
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
  // What drew slowly in a whole Field: portals, line breaks, dashes, LaTeX groups, web addresses.
  ["/portal ", " ", "]"], ["[[field:a]]", " ", "]"], ["", "\u2028", "x"], ["", "\r", "x"], ["/portal a", "-", "a"],
  ["$$", "{", "x$$"], ["/math ", "\\frac{", ""], ["", "\\sqrt{", "x"], ["", "\\begin{a}", ""], ["see ", "http://", ".pdf"],
  ["/ai", " ", ""], ["", " \u2028", "- [ ] "],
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
/** Inline $…$, read without a lookbehind, taken at 7516919. */
const INLINE_DOLLAR: Array<[string, [string, string[]]]> = [
  ["$a $",["$a $",[]]],
  ["$ a$",["$ a$",[]]],
  ["$a b$ c",["\u0000MT0\u0000 c",["<math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mi>a</mi><mi>b</mi></math>"]]],
  ["costs $5 and $6",["costs $5 and $6",[]]],
  ["$x$y",["$x$y",[]]],
  ["$x$1",["$x$1",[]]],
  ["a$x$",["a$x$",[]]],
  ["\\$x$",["\\$x$",[]]],
  ["$x\t$",["$x\t$",[]]],
  ["$x\u2028$",["$x\u2028$",[]]],
  ["$\u2028x$",["$\u2028x$",[]]],
  ["$a$ $b$",["\u0000MT0\u0000 \u0000MT1\u0000",["<math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mi>a</mi></math>","<math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mi>b</mi></math>"]]],
  ["$x $y$",["$x \u0000MT0\u0000",["<math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mi>y</mi></math>"]]],
  ["$$ a $",["$$ a $",[]]],
  ["($x$)",["(\u0000MT0\u0000)",["<math xmlns=\"http://www.w3.org/1998/Math/MathML\" class=\"fw-math\"><mi>x</mi></math>"]]],
  ["$x\ny$",["$x\ny$",[]]],
];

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

/** The width the page gives a Tink (effectiveCardWidth), taken at 7516919. */
const WIDTH: Array<[string, number]> = [
  ["/portal home",260], ["  /portal my field  ",260], ["/board a b",260], ["[[field:x]]",260], [" [[field:x]] \n",260],
  ["/portal x!",248], ["/portal a\tb",248], ["/portal\ttab",260], ["/notes",340], ["📍 52.5, 13.4",340],
  ["note\n/map Paris",340], ["a\n  geo: 1,2",340], ["x /map y",248], ["plain",248], ["http://a.com/x.pdf",420],
  ["see http://a.com/x.PDF?p=1",420], ["http://a.com/x.pdfx",248], ["(http://a.com/x.pdf)",420], ["http://x.pdf http://y",420],
  ["http:// .pdf",248], ["http://.pdf",248], ["https://youtu.be/abc",384], ["x".repeat(700),360],
];

/** isPureFieldPortalText, taken at 7516919. */
const PURE_PORTAL: Array<[string, boolean]> = [
  ["/portal home",true], [" /PORTAL My-Field_2 ",true], ["/doorway  a  b  ",true], ["[[field:abc]]",true], ["[[field:a b]]",false],
  ["/portal !!",false], ["/portal -",false], ["/portal a\nb",false], ["/portal",false], ["/field x\u2028",true],
  ["/portal\u2028x",true], ["x /portal a",false],
];

/** extractFieldPortalTargets, taken at 7516919. */
const PORTAL_TARGETS: Array<[string, string[]]> = [
  ["/portal Home Base",["home-base"]], ["/portal [[field:abc]]",["abc"]], ["/portal --a--",["a"]],
  ["/board  x\ny [[field:z]]",["x","z"]], ["[[field:a]] and [[field:b]] [[field:a]]",["a","b"]], ["/portal ¡hola!",["hola"]],
  ["/portal ---",[]], ["no portal",[]],
];

const MML = (inner: string) => `<math xmlns="http://www.w3.org/1998/Math/MathML" class="fw-math">${inner}</math>`;
/** latexToMathMl, taken at 7516919. */
const LATEX: Array<[string, string]> = [
  ["x^2",MML("<msup><mi>x</mi><mn>2</mn></msup>")],
  ["\\frac{a}{b}",MML("<mfrac><mrow><mi>a</mi></mrow><mrow><mi>b</mi></mrow></mfrac>")],
  ["\\frac{\\frac{1}{2}}{3}",MML("<mfrac><mrow><mfrac><mrow><mn>1</mn></mrow><mrow><mn>2</mn></mrow></mfrac></mrow><mrow><mn>3</mn></mrow></mfrac>")],
  ["\\sqrt[3]{x}",MML("<mroot><mrow><mi>x</mi></mrow><mrow><mn>3</mn></mrow></mroot>")],
  ["\\sqrt{x+1}",MML("<msqrt><mrow><mi>x</mi><mo>+</mo><mn>1</mn></mrow></msqrt>")],
  ["{a{b{c}}}",MML("<mrow><mi>a</mi><mrow><mi>b</mi><mrow><mi>c</mi></mrow></mrow></mrow>")],
  ["\\hat{x}",MML("<mover accent=\"true\"><mrow><mi>x</mi></mrow><mo>^</mo></mover>")],
  ["\\mathbf{v}",MML("<mstyle mathvariant=\"bold\"><mi>v</mi></mstyle>")],
  ["\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}",MML("<mrow><mo>(</mo><mtable><mtr><mtd><mi>a</mi></mtd><mtd><mi>b</mi></mtd></mtr><mtr><mtd><mi>c</mi></mtd><mtd><mi>d</mi></mtd></mtr></mtable><mo>)</mo></mrow>")],
  ["\\sum_{i=1}^{n} i",MML("<msubsup><mo>∑</mo><mrow><mi>i</mi><mo>=</mo><mn>1</mn></mrow><mrow><mi>n</mi></mrow></msubsup><mi>i</mi>")],
  ["\\left( x \\right)",MML("<mo stretchy=\"true\">(</mo><mi>x</mi><mo stretchy=\"true\">)</mo>")],
  ["\\text{a b}",MML("<mtext>a b</mtext>")],
  ["\\mathbb{R}",MML("<mi>ℝ</mi>")],
  ["x_{i_{j}}",MML("<msub><mi>x</mi><mrow><msub><mi>i</mi><mrow><mi>j</mi></mrow></msub></mrow></msub>")],
  ["{",MML("<mrow></mrow>")],
  ["}",MML("")],
  ["\\frac{a",MML("<mfrac><mrow></mrow><mrow></mrow></mfrac>")],
  ["{{{{x}}}}",MML("<mrow><mrow><mrow><mrow><mi>x</mi></mrow></mrow></mrow></mrow>")],
];

/** lineOptions, taken at 7516919. */
const LINE_OPTIONS: Array<[string, Record<string, string>]> = [
  ["/ai [model=opus] go",{"model":"opus"}], ["  /claude [sees=box][effort=low] x",{"sees":"box","effort":"low"}],
  ["/ai [all] x",{"sees":"field"}], ["[a=1, b=2]",{"a":"1","b":"2"}], ["/ai x [a=1]",{}], ["   ",{}],
  ["/ai [wired]",{"sees":"wired"}], ["/ai [ a = b ]",{}], ["/ai\t[x=1]",{"x":"1"}],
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
  {"f":"effectiveCardWidth","t":"/portal  ","why":"a /portal with only spaces after it is drawn as a note, so it takes a note's width","old":260,"now":248},
  {"f":"latexToMathMl","t":"{".repeat(41) + "x" + "}".repeat(41),"why":"past 40 groups deep the rest of the group is shown as plain text","old":MML("<mrow>".repeat(41) + "<mi>x</mi>" + "</mrow>".repeat(41)),"now":MML("<mrow>".repeat(40) + "<mtext>{x}</mtext>" + "</mrow>".repeat(40))},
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
  it("inline $ math, read without a lookbehind", () => {
    for (const [t, want] of INLINE_DOLLAR) {
      const tokens: string[] = [];
      assert.deepEqual([tokenizeMathExpressions(t, tokens), tokens], want, JSON.stringify(t));
    }
    // At most 240 characters between the two $ signs, as before.
    for (const [n, read] of [[239, true], [240, true], [241, false]] as const) {
      const tokens: string[] = [];
      tokenizeMathExpressions(`$${"a".repeat(n - 1)}b$`, tokens);
      assert.equal(tokens.length, read ? 1 : 0, `${n} characters`);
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
  it("the width of a Tink, portals, LaTeX and line options", () => {
    for (const [t, want] of WIDTH) assert.equal(effectiveCardWidth(card(t), "idea"), want, JSON.stringify(t));
    for (const [t, want] of PURE_PORTAL) assert.equal(isPureFieldPortalText(t), want, JSON.stringify(t));
    for (const [t, want] of PORTAL_TARGETS) assert.deepEqual(extractFieldPortalTargets(t), want, JSON.stringify(t));
    for (const [t, want] of LATEX) assert.equal(latexToMathMl(t), want, JSON.stringify(t));
    for (const [t, want] of LINE_OPTIONS) assert.deepEqual(lineOptions(t), want, JSON.stringify(t));
  });
  it("the LaTeX reader never throws, at any depth", () => {
    for (const n of [40, 41, 2000, 20_000]) {
      for (const t of ["{".repeat(n) + "x", "\\frac{".repeat(n), "\\sqrt{".repeat(n) + "x", "x^{".repeat(n), "\\begin{a}".repeat(n)]) {
        assert.doesNotThrow(() => latexToMathMl(t, true), `${JSON.stringify(t.slice(0, 12))} x ${n}`);
        assert.doesNotThrow(() => tokenizeMathExpressions(`$$${t}$$`, []));
      }
    }
  });
  it("and differs only where it should", () => {
    const fns: Record<string, (t: string) => unknown> = {
      formatInlineMarkdown, renderChatMarkdown, isFileTokenLine, extractDirectPdfUrls,
      effectiveCardWidth: (t) => effectiveCardWidth(card(t), "idea"), latexToMathMl: (t) => latexToMathMl(t),
    };
    for (const d of ON_PURPOSE) {
      assert.notDeepEqual(d.now, d.old, d.why);
      assert.deepEqual(fns[d.f]!(d.t), d.now, `${d.f} ${JSON.stringify(d.t)}: ${d.why}`);
    }
  });
});
