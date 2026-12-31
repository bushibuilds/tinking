import type { AttachmentItem, MapMeta, UnfurledLink } from "../types.js";
import { lastBreak } from "../engine/parser.js";
import { rarePart } from "./part.js";
import { escapeHtml as esc } from "./wave2-cards.js";

// ============================================================================
// 1. Zero-Dependency LaTeX -> Browser-Native <math> MathML Renderer
// ============================================================================

const LATEX_SYMBOLS: Record<string, string> = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ϵ", varepsilon: "ε",
  zeta: "ζ", eta: "η", theta: "θ", vartheta: "ϑ", iota: "ι", kappa: "κ",
  lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ",
  tau: "τ", upsilon: "υ", phi: "ϕ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω",
  Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π",
  Sigma: "Σ", Upsilon: "Υ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
  infty: "∞", partial: "∂", nabla: "∇", forall: "∀", exists: "∃", empty: "∅", varnothing: "∅",
  hbar: "ℏ", ell: "ℓ", Re: "ℜ", Im: "ℑ", wp: "℘",
  pm: "±", mp: "∓", times: "×", cdot: "·", div: "÷", ast: "∗", star: "⋆", circ: "∘", bullet: "•",
  leq: "≤", le: "≤", geq: "≥", ge: "≥", neq: "≠", ne: "≠", approx: "≈", equiv: "≡", sim: "∼",
  simeq: "≃", cong: "≅", propto: "∝", ll: "≪", gg: "≫",
  in: "∈", notin: "∉", ni: "∋", subset: "⊂", supset: "⊃", subseteq: "⊆", supseteq: "⊇",
  cup: "∪", cap: "∩", setminus: "∖", oplus: "⊕", otimes: "⊗", perp: "⊥", parallel: "∥",
  to: "→", rightarrow: "→", leftarrow: "←", leftrightarrow: "↔",
  Rightarrow: "⇒", Leftarrow: "⇐", Leftrightarrow: "⇔", mapsto: "↦",
  uparrow: "↑", downarrow: "↓", nearrow: "↗", searrow: "↘",
  dots: "…", ldots: "…", cdots: "⋯", vdots: "⋮", ddots: "⋱",
  sum: "∑", prod: "∏", coprod: "∐", int: "∫", iint: "∬", iiint: "∭", oint: "∮",
  quad: "\u2003", qquad: "\u2003\u2003", ",": "\u2009", ";": "\u2004", "!": "", " ": "\u00a0",
  "{": "{", "}": "}", "%": "%", "$": "$", "&": "&", "_": "_",
};

const BIG_OPS = new Set(["∑", "∏", "∐", "lim", "max", "min", "sup", "inf"]);
const LATEX_FUNCS = new Set("sin cos tan cot sec csc ln log exp lim max min sup inf arg det dim gcd".split(" "));
const ACCENTS: Record<string, string> = {
  hat: "^", widehat: "^", bar: "¯", overline: "¯", vec: "→", overrightarrow: "→",
  tilde: "~", widetilde: "~", dot: "˙", ddot: "¨",
};
const BB_MAP: Record<string, string> = {
  C: "ℂ", H: "ℍ", N: "ℕ", P: "ℙ", Q: "ℚ", R: "ℝ", Z: "ℤ", E: "𝔼",
};

/** How deep groups may nest. Past it, the rest of a group is shown as its plain text, so no
 *  nesting can run the reader out of stack. */
const MATH_DEPTH = 40;

export function latexToMathMl(rawTex: string, display = false, depth = 0): string {
  const s = String(rawTex || "").trim();
  if (!s) return "";
  let pos = 0;
  const inner = (t: string): string => (depth >= MATH_DEPTH ? `<mtext>${esc(t)}</mtext>` : latexInner(t, depth + 1));

  const skipWs = () => {
    while (pos < s.length && /\s/.test(s[pos]!)) pos++;
  };

  const readGroupRaw = (): string => {
    skipWs();
    if (s[pos] !== "{") return pos < s.length ? s[pos++]! : "";
    pos++;
    let depth = 1;
    let start = pos;
    while (pos < s.length && depth > 0) {
      if (s[pos] === "\\" && pos + 1 < s.length) {
        pos += 2;
        continue;
      }
      if (s[pos] === "{") depth++;
      else if (s[pos] === "}") depth--;
      pos++;
    }
    return s.slice(start, Math.max(start, pos - 1));
  };

  const parseAtom = (): { html: string; bigOp?: boolean } | null => {
    skipWs();
    if (pos >= s.length) return null;
    const ch = s[pos]!;
    if (ch === "}" || ch === "&") return null;

    if (ch === "{") {
      if (depth >= MATH_DEPTH) {
        const from = pos;
        readGroupRaw();
        return { html: `<mtext>${esc(s.slice(from, pos))}</mtext>` };
      }
      pos++;
      depth++;
      const body = parseExpr("}");
      depth--;
      if (s[pos] === "}") pos++;
      return { html: `<mrow>${body}</mrow>` };
    }

    if (ch === "\\") {
      pos++;
      if (pos >= s.length) return { html: "" };
      if (!/[a-zA-Z]/.test(s[pos]!)) {
        const sym = s[pos++]!;
        const mapped = LATEX_SYMBOLS[sym] ?? sym;
        return { html: mapped ? `<mo>${esc(mapped)}</mo>` : "" };
      }
      let cmd = "";
      while (pos < s.length && /[a-zA-Z]/.test(s[pos]!)) cmd += s[pos++]!;

      if (cmd === "left" || cmd === "right") {
        skipWs();
        let d = "";
        if (s[pos] === "\\") {
          pos++;
          if (s[pos] === "{" || s[pos] === "}") d = s[pos++]!;
          else {
            let sub = "";
            while (pos < s.length && /[a-zA-Z]/.test(s[pos]!)) sub += s[pos++]!;
            d = sub === "langle" ? "⟨" : sub === "rangle" ? "⟩" : sub === "lvert" || sub === "vert" ? "|" : "|";
          }
        } else if (pos < s.length) {
          d = s[pos++]!;
        }
        return { html: d === "." ? "" : `<mo stretchy="true">${esc(d)}</mo>` };
      }

      if (cmd === "frac" || cmd === "dfrac" || cmd === "tfrac") {
        const num = inner(readGroupRaw());
        const den = inner(readGroupRaw());
        return { html: `<mfrac><mrow>${num}</mrow><mrow>${den}</mrow></mfrac>` };
      }

      if (cmd === "sqrt") {
        skipWs();
        if (s[pos] === "[") {
          pos++;
          const degStart = pos;
          while (pos < s.length && s[pos] !== "]") pos++;
          const deg = s.slice(degStart, pos);
          if (s[pos] === "]") pos++;
          const body = inner(readGroupRaw());
          return { html: `<mroot><mrow>${body}</mrow><mrow>${inner(deg)}</mrow></mroot>` };
        }
        return { html: `<msqrt><mrow>${inner(readGroupRaw())}</mrow></msqrt>` };
      }

      if (ACCENTS[cmd]) {
        const base = inner(readGroupRaw());
        return { html: `<mover accent="true"><mrow>${base}</mrow><mo>${esc(ACCENTS[cmd]!)}</mo></mover>` };
      }

      if (cmd === "text" || cmd === "textrm" || cmd === "mathrm" || cmd === "operatorname") {
        const txt = readGroupRaw();
        return { html: `<mtext>${esc(txt)}</mtext>` };
      }

      if (cmd === "mathbf" || cmd === "boldsymbol" || cmd === "bm") {
        const txt = readGroupRaw();
        return { html: `<mstyle mathvariant="bold">${inner(txt)}</mstyle>` };
      }

      if (cmd === "mathbb") {
        const txt = readGroupRaw().trim();
        const mapped = [...txt].map((c) => BB_MAP[c] || c).join("");
        return { html: `<mi>${esc(mapped)}</mi>` };
      }

      if (cmd === "mathcal") {
        return { html: `<mi mathvariant="script">${esc(readGroupRaw())}</mi>` };
      }

      if (cmd === "begin") {
        const env = readGroupRaw().trim();
        const endTag = `\\end{${env}}`;
        const endIdx = s.indexOf(endTag, pos);
        const bodyRaw = endIdx >= 0 ? s.slice(pos, endIdx) : s.slice(pos);
        pos = endIdx >= 0 ? endIdx + endTag.length : s.length;
        const rows = bodyRaw
          .split(/\\\\/)
          .map((r) => r.trim())
          .filter(Boolean)
          .map((r) => `<mtr>${r.split("&").map((c) => `<mtd>${inner(c.trim())}</mtd>`).join("")}</mtr>`)
          .join("");
        const table = `<mtable>${rows}</mtable>`;
        if (env === "pmatrix") return { html: `<mrow><mo>(</mo>${table}<mo>)</mo></mrow>` };
        if (env === "bmatrix") return { html: `<mrow><mo>[</mo>${table}<mo>]</mo></mrow>` };
        if (env === "vmatrix") return { html: `<mrow><mo>|</mo>${table}<mo>|</mo></mrow>` };
        return { html: table };
      }

      if (LATEX_FUNCS.has(cmd)) return { html: `<mi>${esc(cmd)}</mi>`, bigOp: BIG_OPS.has(cmd) };
      const sym = LATEX_SYMBOLS[cmd];
      if (sym !== undefined) {
        const isBig = BIG_OPS.has(sym);
        if (/^[α-ωΑ-Ωℏℓℜℑ℘∞∂∇∀∃∅]$/.test(sym)) return { html: `<mi>${esc(sym)}</mi>` };
        return { html: `<mo>${esc(sym)}</mo>`, bigOp: isBig };
      }
      return { html: `<mi>${esc(cmd)}</mi>` };
    }

    // Number literal
    if (/\d/.test(ch)) {
      let num = "";
      while (pos < s.length && /[\d.]/.test(s[pos]!)) num += s[pos++]!;
      return { html: `<mn>${esc(num)}</mn>` };
    }

    // Single variable letter
    if (/[a-zA-Z]/.test(ch)) {
      pos++;
      return { html: `<mi>${esc(ch)}</mi>` };
    }

    // Operator / delimiter
    pos++;
    const op = ch === "-" ? "−" : ch === "*" ? "∗" : ch;
    return { html: `<mo>${esc(op)}</mo>` };
  };

  const parseScripted = (): string | null => {
    const base = parseAtom();
    if (!base) return null;
    let sub: string | null = null;
    let sup: string | null = null;
    for (let k = 0; k < 2; k++) {
      skipWs();
      if (s[pos] === "_" && sub === null) {
        pos++;
        const a = parseAtom();
        sub = a ? a.html : "<mi></mi>";
      } else if (s[pos] === "^" && sup === null) {
        pos++;
        const a = parseAtom();
        sup = a ? a.html : "<mi></mi>";
      } else if (s[pos] === "'" && sup === null) {
        let primes = "";
        while (s[pos] === "'") {
          primes += "′";
          pos++;
        }
        sup = `<mo>${primes}</mo>`;
      }
    }
    const useUnderOver = display && Boolean(base.bigOp);
    if (sub !== null && sup !== null) {
      const tag = useUnderOver ? "munderover" : "msubsup";
      return `<${tag}>${base.html}${sub}${sup}</${tag}>`;
    }
    if (sub !== null) {
      const tag = useUnderOver ? "munder" : "msub";
      return `<${tag}>${base.html}${sub}</${tag}>`;
    }
    if (sup !== null) {
      const tag = useUnderOver ? "mover" : "msup";
      return `<${tag}>${base.html}${sup}</${tag}>`;
    }
    return base.html;
  };

  const parseExpr = (stopChar?: string): string => {
    let acc = "";
    while (pos < s.length) {
      skipWs();
      if (pos >= s.length || (stopChar && s[pos] === stopChar)) break;
      const item = parseScripted();
      if (item === null) {
        if (stopChar && s[pos] === stopChar) break;
        pos++;
      } else {
        acc += item;
      }
    }
    return acc;
  };

  const html = parseExpr();
  return `<math xmlns="http://www.w3.org/1998/Math/MathML"${display ? ' display="block"' : ""} class="fw-math">${html}</math>`;
}

function latexInner(subTex: string, depth: number): string {
  const full = latexToMathMl(subTex, false, depth);
  return full.replace(/^<math[^>]*>/, "").replace(/<\/math>$/, "");
}

/**
 * What `s.replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g, (m, a, b) => fn(m, a ?? b))` gives, in
 * linear time: the pattern read to the end again from every opener that has no closer.
 */
export function replaceDisplayMath(s: string, fn: (m: string, body: string) => string): string {
  let out = "", from = 0, d = s.indexOf("$$"), b = s.indexOf("\\[");
  for (;;) {
    if (d >= 0 && d < from) d = s.indexOf("$$", from);
    if (b >= 0 && b < from) b = s.indexOf("\\[", from);
    const o = d < 0 || (b >= 0 && b < d) ? b : d;
    if (o < 0) return out + s.slice(from);
    const end = s.indexOf(o == d ? "$$" : "\\]", o + 3);
    if (end < 0) {
      o == d ? (d = -1) : (b = -1);
      continue;
    }
    const m = s.slice(o, end + 2);
    out += s.slice(from, o) + fn(m, m.slice(2, -2));
    from = end + 2;
  }
}

/**
 * Safeguarded inline math detector: converts `$$...$$`, `\[...\]`, `\(...\)`, and `$...$`
 * without turning currency prose (`$12 and $25`) into accidental math!
 */
export function tokenizeMathExpressions(
  rawText: string,
  tokens: string[],
  placeholderPrefix = "\u0000MT",
): string {
  // 1. Display math $$...$$ or \[...\]
  let out = replaceDisplayMath(rawText, (m, body) => {
    const tex = body.trim();
    if (!tex) return m;
    const idx = tokens.push(`<div class="fw-math-block">${latexToMathMl(tex, true)}</div>`) - 1;
    return `${placeholderPrefix}${idx}\u0000`;
  });

  // 2. Explicit inline \(...\), closed on its own line. By hand, as /\\\(([^\n]+?)\\\)/g
  //    read a line of openers again from every one of them.
  let s = out, from = 0, at = 0, eol = -1, close = -2, q: number;
  out = "";
  while ((q = s.indexOf("\\(", at)) >= 0) {
    if (eol < q) eol = (eol = s.indexOf("\n", q)) < 0 ? s.length : eol;
    if (close != -1 && close < q + 3) close = s.indexOf("\\)", q + 3);
    if (close < 0) break;
    if (close > eol) {
      at = eol;
      continue;
    }
    out += s.slice(from, q) + `${placeholderPrefix}${tokens.push(latexToMathMl(s.slice(q + 2, close), false)) - 1}\u0000`;
    at = from = close + 2;
  }
  out += s.slice(from);

  // 3. Inline $...$ — require non-space adjacent to `$`, not preceded by `\` or alphanumeric,
  //    not followed by digit after closing `$`, and reject pure numbers like `$100`!
  out = out.replace(/(^|[^\\$A-Za-z0-9])\$(?!\s)([^$\n]{0,239}?[^\s$])\$(?![0-9A-Za-z])/g, (full, pre, inner) => {
    // Skip currency ranges like "$10 - $20" or pure numbers "$49.99"
    if (/^\d[\d,.]*$/.test(inner)) return full;
    if (/^\d/.test(inner) && !/[\\^_=+*/<>]/.test(inner)) return full;
    const idx = tokens.push(latexToMathMl(inner, false)) - 1;
    return `${pre}${placeholderPrefix}${idx}\u0000`;
  });
  return out;
}

// ============================================================================
// 2. Music & Podcasts Inline Embeds (Spotify, SoundCloud, Apple Podcasts)
// ============================================================================

export function buildAudioEmbedSrc(rawUrl: string): { provider: string; embedSrc: string; height: number } | null {
  let u: URL;
  try {
    u = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const proto = u.protocol;
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const parts = u.pathname.split("/").filter(Boolean);

  if (host === "open.spotify.com") {
    const filtered = parts[0]?.startsWith("intl-") ? parts.slice(1) : parts;
    const kind = filtered[0] || "";
    const id = filtered[1] || "";
    if (["track", "album", "playlist", "episode", "show"].includes(kind) && /^[A-Za-z0-9]+$/.test(id)) {
      const h = kind === "track" || kind === "episode" ? 152 : 232;
      return {
        provider: "Spotify",
        embedSrc: `${proto}//open.spotify.com/embed/${kind}/${id}?utm_source=generator`,
        height: h,
      };
    }
  }

  if (host === "soundcloud.com" && parts.length >= 2) {
    return {
      provider: "SoundCloud",
      embedSrc: `${proto}//w.soundcloud.com/player/?url=${encodeURIComponent(rawUrl)}&auto_play=false&visual=false&show_teaser=false`,
      height: 166,
    };
  }

  if (host === "podcasts.apple.com" && parts.length >= 2) {
    return {
      provider: "Apple Podcasts",
      embedSrc: `${proto}//embed.podcasts.apple.com${u.pathname}${u.search}`,
      height: u.searchParams.has("i") ? 175 : 260,
    };
  }

  return null;
}

function mkOpenBtn(label: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "fw-unfurl-open";
  b.textContent = label;
  b.addEventListener("pointerdown", (e) => e.stopPropagation());
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });
  return b;
}

export function renderEmbedAudioSegment(
  cardId: string,
  rawUrl: string,
  title: string,
  thumbUrl: string | null,
  onOpenLink: (url: string) => void,
): HTMLElement | null {
  const info = buildAudioEmbedSrc(rawUrl);
  if (!info) return null;

  const wrap = document.createElement("div");
  wrap.className = "fw-media fw-music-card";

  const grip = document.createElement("div");
  grip.className = "fw-music-bar";
  grip.dataset.cardDrag = cardId;
  grip.innerHTML = `<span class="fw-music-badge">♫ ${esc(info.provider)}</span><span class="fw-music-title">${esc(title || info.provider)}</span>`;

  const rightBtns = document.createElement("div");
  rightBtns.style.display = "flex";
  rightBtns.style.gap = "4px";
  rightBtns.addEventListener("pointerdown", (e) => e.stopPropagation());

  const stopBtn = document.createElement("button");
  stopBtn.type = "button";
  stopBtn.className = "fw-unfurl-open hidden";
  stopBtn.textContent = "■ Close";
  rightBtns.appendChild(stopBtn);

  const openBtn = mkOpenBtn("↗", () => onOpenLink(rawUrl));
  rightBtns.appendChild(openBtn);
  grip.appendChild(rightBtns);
  wrap.appendChild(grip);

  const stage = document.createElement("div");
  stage.className = "fw-music-facade";
  stage.addEventListener("pointerdown", (e) => e.stopPropagation());

  // The player itself, at the height its provider draws it. It loads with the Tink (lazily, when it nears the
  // screen); Close puts the button back for anyone who would rather not have it running.
  const loadPlayer = () => {
    stage.innerHTML = "";
    stage.classList.add("is-loaded");
    const iframe = document.createElement("iframe");
    iframe.className = "fw-music-iframe";
    iframe.loading = "lazy";
    iframe.title = `${info.provider} player`;
    iframe.src = info.embedSrc;
    iframe.style.height = `${info.height}px`;
    iframe.allow = "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    stage.appendChild(iframe);
    stopBtn.classList.remove("hidden");
  };

  const renderFacade = () => {
    stopBtn.classList.add("hidden");
    stage.classList.remove("is-loaded");
    stage.innerHTML = "";
    if (thumbUrl) {
      const img = document.createElement("img");
      img.className = "fw-music-thumb";
      img.src = thumbUrl;
      img.alt = title || info.provider;
      img.draggable = false;
      stage.appendChild(img);
    }
    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.className = "btn primary fw-music-play";
    playBtn.textContent = `▶ Load ${info.provider} Player`;
    playBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      loadPlayer();
    });
    stage.appendChild(playBtn);
  };

  stopBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    renderFacade();
  });

  loadPlayer();
  wrap.appendChild(stage);
  return wrap;
}

// ============================================================================
// 3. Maps Cards (Addresses & Google Maps / Apple Maps / OpenStreetMap Links)
// ============================================================================

export function parseClientMapUrl(rawUrl: string): MapMeta | null {
  let u: URL;
  try {
    u = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  if (host === "openstreetmap.org") {
    const hm = u.hash.match(/map=(\d+)\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/);
    const mlat = Number(u.searchParams.get("mlat"));
    const mlon = Number(u.searchParams.get("mlon"));
    if (hm) {
      const lat = Number(hm[2]), lon = Number(hm[3]);
      return { label: `${lat.toFixed(4)}, ${lon.toFixed(4)}`, lat, lon, zoom: Number(hm[1]) };
    }
    if (Number.isFinite(mlat) && Number.isFinite(mlon) && u.searchParams.has("mlat")) {
      return { label: `${mlat.toFixed(4)}, ${mlon.toFixed(4)}`, lat: mlat, lon: mlon, zoom: 14 };
    }
  }
  if (host === "maps.google.com" || (host.startsWith("google.") && u.pathname.startsWith("/maps"))) {
    const at = u.pathname.match(/@(-?\d+\.\d+),(-?\d+\.\d+)(?:,(\d+(?:\.\d+)?)z)?/);
    const q = u.searchParams.get("q") || u.searchParams.get("query") || "";
    const placePart = u.pathname.match(/\/maps\/place\/([^/]+)/)?.[1];
    const placeLabel = placePart ? decodeURIComponent(placePart.replace(/\+/g, " ")) : q;
    const qCoord = q.match(/^(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)$/);
    if (at) {
      const lat = Number(at[1]), lon = Number(at[2]);
      return { label: placeLabel || `${lat.toFixed(4)}, ${lon.toFixed(4)}`, lat, lon, zoom: at[3] ? Math.round(Number(at[3])) : 14 };
    }
    if (qCoord) {
      const lat = Number(qCoord[1]), lon = Number(qCoord[2]);
      return { label: `${lat.toFixed(4)}, ${lon.toFixed(4)}`, lat, lon, zoom: 14 };
    }
    if (placeLabel) return { label: placeLabel, query: placeLabel };
  }
  if (host === "maps.apple.com") {
    const ll = (u.searchParams.get("ll") || u.searchParams.get("sll") || "").match(/^(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)$/);
    const q = u.searchParams.get("q") || u.searchParams.get("address") || "";
    if (ll) {
      const lat = Number(ll[1]), lon = Number(ll[2]);
      return { label: q || `${lat.toFixed(4)}, ${lon.toFixed(4)}`, lat, lon, zoom: 14, query: q || undefined };
    }
    if (q) return { label: q, query: q };
  }
  return null;
}

export function renderMapSegment(
  cardId: string,
  rawUrl: string,
  map: MapMeta,
  onOpenLink: (url: string) => void,
  onCopyText: (txt: string) => Promise<void>,
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "fw-media fw-map-card";

  const bar = document.createElement("div");
  bar.className = "fw-music-bar";
  bar.dataset.cardDrag = cardId;
  bar.innerHTML = `<span class="fw-map-badge">📍 MAP</span><span class="fw-music-title" title="${esc(map.label)}">${esc(map.label)}</span>`;
  bar.appendChild(mkOpenBtn("Open ↗", () => onOpenLink(rawUrl)));
  wrap.appendChild(bar);

  if (typeof map.lat === "number" && typeof map.lon === "number") {
    const proto = (typeof window !== "undefined" ? window.location.protocol : rawUrl).replace(/^http:?$/, "https:");
    let zoom = Math.max(2, Math.min(18, Math.round(map.zoom || 13)));
    const lat = Math.max(-85, Math.min(85, map.lat));
    const lon = Math.max(-180, Math.min(180, map.lon));

    // Zero-iframe Web Mercator <img> tile mosaic — immune to Chromium OOPIF CSS-zoom bleed
    // and dynamically expands tile coverage & pin centering across any resized card width/height!
    const stage = document.createElement("div");
    stage.className = "fw-map-stage";
    stage.addEventListener("pointerdown", (e) => e.stopPropagation());

    const mosaic = document.createElement("div");
    mosaic.className = "fw-map-mosaic";
    stage.appendChild(mosaic);

    const pin = document.createElement("div");
    pin.className = "fw-map-pin";
    pin.innerHTML = `<svg width="26" height="34" viewBox="0 0 26 34" aria-hidden="true"><path d="M13 1C6.4 1 1 6.4 1 13c0 8.8 12 20 12 20s12-11.2 12-20C25 6.4 19.6 1 13 1z" fill="#dc2626" stroke="#fff" stroke-width="2"/><circle cx="13" cy="13" r="4.5" fill="#fff"/></svg>`;
    stage.appendChild(pin);

    const zCtrls = document.createElement("div");
    zCtrls.className = "fw-map-zoom";
    const zIn = document.createElement("button");
    zIn.type = "button";
    zIn.textContent = "+";
    zIn.title = "Zoom map in";
    const zOut = document.createElement("button");
    zOut.type = "button";
    zOut.textContent = "−";
    zOut.title = "Zoom map out";
    zCtrls.append(zIn, zOut);
    stage.appendChild(zCtrls);

    const attr = document.createElement("span");
    attr.className = "fw-map-attr";
    attr.textContent = "© OpenStreetMap";
    stage.appendChild(attr);

    const tileCache = new Map<string, HTMLImageElement>();
    let lastGridKey = "";

    const renderTiles = () => {
      const stageW = stage.clientWidth || 320;
      const stageH = stage.clientHeight || 190;
      const halfCols = Math.max(1, Math.min(4, Math.ceil(stageW / 512) + 1));
      const halfRows = Math.max(1, Math.min(4, Math.ceil(stageH / 512) + 1));
      const cols = halfCols * 2 + 1;
      const rows = halfRows * 2 + 1;

      const n = Math.pow(2, zoom);
      const exactX = ((lon + 180) / 360) * n;
      const latRad = (lat * Math.PI) / 180;
      const exactY = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
      const cxTile = Math.floor(exactX);
      const cyTile = Math.floor(exactY);
      const fracX = (exactX - cxTile) * 256;
      const fracY = (exactY - cyTile) * 256;

      const gridKey = `${zoom}:${cxTile}:${cyTile}:${halfCols}:${halfRows}`;
      if (gridKey !== lastGridKey) {
        lastGridKey = gridKey;
        mosaic.style.width = `${cols * 256}px`;
        mosaic.style.height = `${rows * 256}px`;
        mosaic.style.gridTemplateColumns = `repeat(${cols}, 256px)`;
        mosaic.style.gridTemplateRows = `repeat(${rows}, 256px)`;
        mosaic.replaceChildren();
        for (let dy = -halfRows; dy <= halfRows; dy++) {
          for (let dx = -halfCols; dx <= halfCols; dx++) {
            const tx = ((cxTile + dx) % n + n) % n;
            const ty = Math.max(0, Math.min(n - 1, cyTile + dy));
            const key = `${zoom}/${tx}/${ty}`;
            let tileImg = tileCache.get(key);
            if (!tileImg) {
              tileImg = document.createElement("img");
              tileImg.className = "fw-map-tile";
              tileImg.src = `${proto}//tile.openstreetmap.org/${key}.png`;
              tileImg.alt = "";
              tileImg.draggable = false;
              tileCache.set(key, tileImg);
            }
            mosaic.appendChild(tileImg);
          }
        }
      }

      const offsetLeft = Math.round(stageW / 2 - (halfCols * 256 + fracX));
      const offsetTop = Math.round(stageH / 2 - (halfRows * 256 + fracY));
      mosaic.style.transform = `translate(${offsetLeft}px, ${offsetTop}px)`;
    };

    zIn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (zoom < 18) { zoom++; lastGridKey = ""; renderTiles(); }
    });
    zOut.addEventListener("click", (e) => {
      e.stopPropagation();
      if (zoom > 2) { zoom--; lastGridKey = ""; renderTiles(); }
    });

    renderTiles();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(() => {
        if (!stage.isConnected) {
          ro.disconnect();
          return;
        }
        renderTiles();
      });
      ro.observe(stage);
    }
    wrap.appendChild(stage);

    const foot = document.createElement("div");
    foot.className = "fw-map-foot";
    const coords = `${map.lat.toFixed(5)}, ${map.lon.toFixed(5)}`;
    foot.innerHTML = `<span class="fw-map-coords">${esc(coords)}</span>`;
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "chat-action-btn";
    copyBtn.textContent = "Copy coords";
    copyBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    copyBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      void onCopyText(coords).then(() => {
        copyBtn.textContent = "Copied!";
        window.setTimeout(() => (copyBtn.textContent = "Copy coords"), 1200);
      });
    });
    foot.appendChild(copyBtn);
    wrap.appendChild(foot);
  } else {
    const addrBox = document.createElement("div");
    addrBox.className = "fw-map-address";
    addrBox.innerHTML = `<div class="fw-map-pin-art" aria-hidden="true">🗺️</div><div><div style="font-weight:700;font-size:13px">${esc(map.label)}</div></div>`;
    wrap.appendChild(addrBox);
  }

  return wrap;
}

// ============================================================================
// 4. Slides & Office Documents Page Strip (.pptx, .docx, .key, .pages, GDocs)
// ============================================================================

export interface OfficeDocBlock {
  kind: "h" | "p" | "li" | "img" | "tbl";
  text?: string;
  html?: string;
  bullet?: string;
  center?: boolean;
  blobUrl?: string;
  rows?: string[][];
}

export interface OfficeStripPage {
  index: number;
  title: string;
  lines: string[];
  blocks?: OfficeDocBlock[];
  imageBlobUrl?: string;
}

/** `xml` up to its last `</tag>`. A tag left open after it made /<tag\b[\s\S]*?<\/tag>/g read to the end
 *  again from each one. Before it, each tag finds its close, so the pattern reads the text once. */
const closed = (xml: string, tag: string): string => xml.slice(0, xml.lastIndexOf(`</${tag}>`) + tag.length + 3);

/** The text of each `<tag…>…</tag>`, as /<tag[^>]*>([\s\S]*?)<\/tag>/g found it. By hand, as that read
 *  to the next > again from each tag left open. */
function xmlTexts(xml: string, tag: string): string[] {
  const out: string[] = [], shut = `</${tag}>`;
  for (let at = 0, gt = -1, end = -1, i: number; (i = xml.indexOf(`<${tag}`, at)) >= 0; ) {
    at = i + tag.length + 1;
    const ch = xml.charCodeAt(at);
    if (ch !== 62 && ch !== 32 && ch !== 9 && ch !== 10 && ch !== 13 && ch !== 47) continue;
    if (gt < at && (gt = xml.indexOf(">", at)) < 0) break;
    if (xml.charCodeAt(gt - 1) === 47) { at = gt + 1; continue; }
    if (end <= gt && (end = xml.indexOf(shut, gt + 1)) < 0) break;
    out.push(xml.slice(gt + 1, end));
    at = end + shut.length;
  }
  return out;
}

const OFFICE_EXT_RE = /\.(?:pptx|docx|key|pages)$/i;
const OFFICE_MIMES = new Set([
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/x-iwork-keynote-sffkey",
  "application/x-iwork-pages-sffpages",
]);

export function isOfficeAttachment(att: AttachmentItem): boolean {
  if (att.missing) return false;
  const mime = (att.mimeType || "").split(";")[0]!.trim().toLowerCase();
  return OFFICE_EXT_RE.test(att.originalName || att.name) || OFFICE_EXT_RE.test(att.name) || OFFICE_MIMES.has(mime);
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  const DS = (globalThis as any).DecompressionStream;
  if (!DS) throw new Error("DecompressionStream unavailable");
  const ds = new DS("deflate-raw");
  const writer = ds.writable.getWriter();
  void writer.write(compressed);
  void writer.close();
  const ab = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(ab);
}

/**
 * Zero-dependency ZIP reader using built-in Web Compression Streams (`deflate-raw`)
 * to extract slide/page strips from `.pptx`, `.docx`, `.key`, and `.pages` bundles!
 */
export async function extractOfficePagesFromZip(
  buf: ArrayBuffer,
  filename: string,
): Promise<OfficeStripPage[]> {
  const bytes = new Uint8Array(buf);
  const dv = new DataView(buf);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return [];
  const totalEntries = dv.getUint16(eocd + 10, true);
  const cdOffset = dv.getUint32(eocd + 16, true);

  const entries = new Map<string, { method: number; compSize: number; localOffset: number }>();
  let ptr = cdOffset;
  const dec = new TextDecoder();
  for (let i = 0; i < totalEntries && ptr + 46 <= bytes.length; i++) {
    if (dv.getUint32(ptr, true) !== 0x02014b50) break;
    const method = dv.getUint16(ptr + 10, true);
    const compSize = dv.getUint32(ptr + 20, true);
    const nameLen = dv.getUint16(ptr + 28, true);
    const extraLen = dv.getUint16(ptr + 30, true);
    const commentLen = dv.getUint16(ptr + 32, true);
    const localOffset = dv.getUint32(ptr + 42, true);
    const name = dec.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    entries.set(name, { method, compSize, localOffset });
    ptr += 46 + nameLen + extraLen + commentLen;
  }

  const readEntryBytes = async (name: string): Promise<Uint8Array | null> => {
    const e = entries.get(name);
    if (!e || e.localOffset + 30 > bytes.length) return null;
    if (dv.getUint32(e.localOffset, true) !== 0x04034b50) return null;
    const nLen = dv.getUint16(e.localOffset + 26, true);
    const xLen = dv.getUint16(e.localOffset + 28, true);
    const start = e.localOffset + 30 + nLen + xLen;
    if (start + e.compSize > bytes.length) return null;
    const raw = bytes.subarray(start, start + e.compSize);
    if (e.method === 0) return raw;
    if (e.method === 8) return inflateRawBytes(raw);
    return null;
  };

  const decodeXmlEntities = (s: string) =>
    s
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, "&");

  const lower = filename.toLowerCase();

  // 1. PowerPoint (.pptx): ppt/slides/slide1.xml ... slideN.xml
  if (lower.endsWith(".pptx")) {
    const slideNames = [...entries.keys()]
      .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
      .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
    const pages: OfficeStripPage[] = [];
    for (let i = 0; i < Math.min(slideNames.length, 40); i++) {
      const xmlBytes = await readEntryBytes(slideNames[i]!);
      if (!xmlBytes) continue;
      const xml = dec.decode(xmlBytes);
      const paras: string[] = [];
      for (const pm of closed(xml, "a:p").matchAll(/<a:p\b[\s\S]*?<\/a:p>/g)) {
        const runs = xmlTexts(pm[0], "a:t")
          .map(decodeXmlEntities)
          .join("")
          .trim();
        if (runs) paras.push(runs);
      }
      pages.push({
        index: i + 1,
        title: paras[0] || `Slide ${i + 1}`,
        lines: paras.slice(1, 10),
      });
    }
    return pages;
  }

  // 2. Word (.docx): rich word/document.xml -> headings, numbered/bulleted lists, bold/italic, tables & embedded images
  if (lower.endsWith(".docx") || entries.has("word/document.xml")) {
    const xmlBytes = await readEntryBytes("word/document.xml");
    if (!xmlBytes) return [];
    const rawXml = dec.decode(xmlBytes);

    // 2a. Resolve embedded media relationships (word/_rels/document.xml.rels -> Blob URLs, capped for safety)
    const relTargets = new Map<string, string>();
    const relBytes = await readEntryBytes("word/_rels/document.xml.rels");
    if (relBytes) {
      const relXml = dec.decode(relBytes);
      for (const m of relXml.matchAll(/<Relationship\b([^>]+)\/?>(?:<\/Relationship>)?/gi)) {
        const attrs = m[1] || "";
        const idM = /\bId="([^"]+)"/i.exec(attrs);
        const tgtM = /\bTarget="([^"]+)"/i.exec(attrs);
        if (idM && tgtM) {
          let tgt = tgtM[1]!.replace(/^\/+/, "");
          if (tgt.startsWith("../")) tgt = tgt.slice(3);
          else if (!tgt.startsWith("word/")) tgt = `word/${tgt}`;
          relTargets.set(idM[1]!, tgt);
        }
      }
    }
    const imgBlobByRid = new Map<string, string>();
    let totalImgBytes = 0;
    let imgCount = 0;
    const resolveEmbedImg = async (rId: string): Promise<string | undefined> => {
      if (imgBlobByRid.has(rId)) return imgBlobByRid.get(rId);
      const tgt = relTargets.get(rId);
      if (!tgt || !/\.(?:png|jpe?g|gif|webp)$/i.test(tgt) || imgCount >= 24 || totalImgBytes >= 16 * 1024 * 1024) return undefined;
      const ib = await readEntryBytes(tgt);
      if (!ib || totalImgBytes + ib.byteLength > 16 * 1024 * 1024) return undefined;
      totalImgBytes += ib.byteLength;
      imgCount++;
      const mime = /\.png$/i.test(tgt) ? "image/png" : /\.gif$/i.test(tgt) ? "image/gif" : /\.webp$/i.test(tgt) ? "image/webp" : "image/jpeg";
      const url = typeof URL.createObjectURL === "function"
        ? URL.createObjectURL(new Blob([ib as unknown as BlobPart], { type: mime }))
        : `data:${mime};base64,`;
      imgBlobByRid.set(rId, url);
      return url;
    };

    // 2b. Parse word/numbering.xml to tell bullet vs decimal numbered lists
    const numFmtMap = new Map<string, string>(); // `${numId}:${ilvl}` -> "bullet" | "decimal" | ...
    const numBytes = await readEntryBytes("word/numbering.xml");
    if (numBytes) {
      const nXml = dec.decode(numBytes);
      const absFmts = new Map<string, Map<string, string>>();
      for (const am of nXml.matchAll(/<w:abstractNum\b[^>]*w:abstractNumId="(\d+)"[^>]*>([\s\S]*?)<\/w:abstractNum>/g)) {
        const lvlMap = new Map<string, string>();
        for (const lm of (am[2] || "").matchAll(/<w:lvl\b[^>]*w:ilvl="(\d+)"[^>]*>([\s\S]*?)<\/w:lvl>/g)) {
          const fm = /<w:numFmt\b[^>]*w:val="([^"]+)"/i.exec(lm[2] || "");
          if (fm) lvlMap.set(lm[1]!, fm[1]!);
        }
        absFmts.set(am[1]!, lvlMap);
      }
      for (const nm of nXml.matchAll(/<w:num\b[^>]*w:numId="(\d+)"[^>]*>([\s\S]*?)<\/w:num>/g)) {
        const aid = /<w:abstractNumId\b[^>]*w:val="(\d+)"/i.exec(nm[2] || "")?.[1];
        const lvls = aid ? absFmts.get(aid) : undefined;
        if (lvls) {
          for (const [ilvl, fmt] of lvls) numFmtMap.set(`${nm[1]}:${ilvl}`, fmt);
        }
      }
    }

    const cleanXml = rawXml
      .replace(/<w:del\b[^>]*>[\s\S]*?<\/w:del>/g, "")
      .replace(/<w:instrText\b[^>]*>[\s\S]*?<\/w:instrText>/g, "");
    const bodyMatch = /<w:body\b[^>]*>([\s\S]*?)<\/w:body>/.exec(cleanXml);
    const bodyXml = bodyMatch ? bodyMatch[1]! : cleanXml;

    // Walk top-level <w:p> and <w:tbl> elements in document order
    const topNodes: Array<{ tag: "p" | "tbl"; xml: string }> = [];
    let scan = 0;
    while (scan < bodyXml.length) {
      const nextP = bodyXml.indexOf("<w:p", scan);
      const nextT = bodyXml.indexOf("<w:tbl", scan);
      if (nextP < 0 && nextT < 0) break;
      const pickTbl = nextT >= 0 && (nextP < 0 || nextT < nextP);
      const start = pickTbl ? nextT : nextP;
      const afterTag = bodyXml.charCodeAt(start + (pickTbl ? 6 : 4));
      if (afterTag !== 62 && afterTag !== 32 && afterTag !== 9 && afterTag !== 10 && afterTag !== 13 && afterTag !== 47) {
        scan = start + 4;
        continue;
      }
      const tag = pickTbl ? "tbl" : "p";
      const openEnd = bodyXml.indexOf(">", start);
      if (openEnd < 0) break;
      if (bodyXml.charCodeAt(openEnd - 1) === 47) {
        scan = openEnd + 1;
        continue;
      }
      const closeTag = `</w:${tag}>`;
      const end = bodyXml.indexOf(closeTag, openEnd + 1);
      if (end < 0) break;
      topNodes.push({ tag, xml: bodyXml.slice(start, end + closeTag.length) });
      scan = end + closeTag.length;
    }

    const pages: OfficeStripPage[] = [];
    let curBlocks: OfficeDocBlock[] = [];
    let curLines: string[] = [];
    let curChars = 0;
    let curImgs = 0;
    const flushPage = () => {
      if (curBlocks.length === 0) return;
      const title = (curLines[0] || `Page ${pages.length + 1}`).slice(0, 72);
      pages.push({ index: pages.length + 1, title, lines: curLines, blocks: curBlocks });
      curBlocks = [];
      curLines = [];
      curChars = 0;
      curImgs = 0;
    };

    const listCounters = new Map<string, number>();

    for (const node of topNodes) {
      if (pages.length >= 40) break;
      if (node.tag === "tbl") {
        const rows: string[][] = [];
        for (const trm of closed(node.xml, "w:tr").matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)) {
          const cells: string[] = [];
          for (const tcm of closed(trm[0], "w:tc").matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)) {
            const cellText = xmlTexts(tcm[0], "w:t").map(decodeXmlEntities).join("").replace(/\s+/g, " ").trim();
            cells.push(cellText);
          }
          if (cells.some(Boolean)) rows.push(cells);
        }
        if (rows.length > 0) {
          curBlocks.push({ kind: "tbl", rows });
          const plain = rows.map((r) => r.join(" | ")).join("\n");
          curLines.push(plain);
          curChars += plain.length;
          if (curChars >= 1150) flushPage();
        }
        continue;
      }

      const pXml = node.xml;
      const hasPageBreak = /<w:br\b[^>]*w:type="page"/i.test(pXml);
      const pPr = /<w:pPr\b[^>]*>([\s\S]*?)<\/w:pPr>/.exec(pXml)?.[1] || "";
      const styleVal = /<w:pStyle\b[^>]*w:val="([^"]+)"/i.exec(pPr)?.[1] || "";
      const isCentered = /<w:jc\b[^>]*w:val="center"/i.test(pPr);
      const numPr = /<w:numPr\b[^>]*>([\s\S]*?)<\/w:numPr>/.exec(pPr)?.[1] || "";
      const numId = /<w:numId\b[^>]*w:val="(\d+)"/i.exec(numPr)?.[1] || "";
      const ilvl = /<w:ilvl\b[^>]*w:val="(\d+)"/i.exec(numPr)?.[1] || "0";
      const pPrBold = /<w:b\b(?![^>]*w:val="(?:0|false)")/i.test(pPr);
      const pPrSz = Number(/<w:sz\b[^>]*w:val="(\d+)"/i.exec(pPr)?.[1] || 0);

      // Extract embedded images in this paragraph
      const paraRids: string[] = [];
      for (const bm of pXml.matchAll(/<a:blip\b[^>]*r:embed="([^"]+)"/gi)) paraRids.push(bm[1]!);
      for (const vm of pXml.matchAll(/<v:imagedata\b[^>]*r:id="([^"]+)"/gi)) paraRids.push(vm[1]!);
      for (const rId of paraRids) {
        const blobUrl = await resolveEmbedImg(rId);
        if (blobUrl) {
          curBlocks.push({ kind: "img", blobUrl });
          curImgs++;
        }
      }

      // Extract styled runs
      let plain = "";
      let html = "";
      let allBold = true;
      let maxSz = pPrSz;
      let hadText = false;
      for (const rm of closed(pXml, "w:r").matchAll(/<w:r(?:\s[^>]*)?>([\s\S]*?)<\/w:r>/g)) {
        const rBody = rm[1] || "";
        const rPr = /<w:rPr\b[^>]*>([\s\S]*?)<\/w:rPr>/.exec(rBody)?.[1] || "";
        const isBold = pPrBold || /<w:b\b(?![^>]*w:val="(?:0|false)")/i.test(rPr);
        const isItalic = /<w:i\b(?![^>]*w:val="(?:0|false)")/i.test(rPr);
        const sz = Number(/<w:sz\b[^>]*w:val="(\d+)"/i.exec(rPr)?.[1] || 0);
        if (sz > maxSz) maxSz = sz;
        let runText = "";
        for (const tm of rBody.matchAll(/<w:tab\b[^>]*\/?>|<w:(?:br|cr)\b[^>]*\/?>|<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)) {
          const w = tm[0]!;
          if (w.startsWith("<w:tab")) runText += " ";
          else if (w.startsWith("<w:br") || w.startsWith("<w:cr")) runText += "\n";
          else runText += decodeXmlEntities(tm[1] || "");
        }
        if (!runText) continue;
        plain += runText;
        if (runText.trim()) {
          hadText = true;
          if (!isBold) allBold = false;
        }
        let chunk = esc(runText).replace(/\n/g, "<br>");
        if (isItalic) chunk = `<em>${chunk}</em>`;
        if (isBold) chunk = `<strong>${chunk}</strong>`;
        html += chunk;
      }

      const trimmedPlain = plain.trim();
      if (trimmedPlain) {
        const isHeading =
          /^(?:title|subtitle|heading)/i.test(styleVal) ||
          (hadText && allBold && (maxSz >= 26 || isCentered || (trimmedPlain.length <= 72 && trimmedPlain.endsWith(":"))));
        if (numId && numId !== "0" && !isHeading) {
          const key = `${numId}:${ilvl}`;
          const fmt = numFmtMap.get(key) || "decimal";
          let bullet = "•";
          if (fmt !== "bullet" && fmt !== "none") {
            const nextN = (listCounters.get(key) || 0) + 1;
            listCounters.set(key, nextN);
            bullet = `${nextN}.`;
          }
          curBlocks.push({ kind: "li", bullet, text: trimmedPlain, html: html.trim() });
          curLines.push(`${bullet} ${trimmedPlain}`);
        } else if (isHeading) {
          curBlocks.push({ kind: "h", text: trimmedPlain, html: html.trim(), center: isCentered });
          curLines.push(trimmedPlain);
        } else {
          curBlocks.push({ kind: "p", text: trimmedPlain, html: html.trim(), center: isCentered });
          curLines.push(trimmedPlain);
        }
        curChars += trimmedPlain.length;
      }
      if (hasPageBreak || curChars >= 1150 || curImgs >= 2) flushPage();
    }
    flushPage();
    return pages;
  }

  // 3. Apple Keynote (.key) / Pages (.pages): embedded QuickLook JPEG thumbnails inside bundle
  // What /(?:preview|thumbnail).*\.(?:jpe?g|png)$/i said, without reading the rest again from each word.
  const previewCandidates = [...entries.keys()].filter(
    (k) => /\.(?:jpe?g|png)$/i.test(k) && /preview|thumbnail/i.test(k.slice(lastBreak(k) + 1)),
  );
  const pages: OfficeStripPage[] = [];
  for (let i = 0; i < Math.min(previewCandidates.length, 12); i++) {
    const imgBytes = await readEntryBytes(previewCandidates[i]!);
    if (!imgBytes) continue;
    const mime = /\.png$/i.test(previewCandidates[i]!) ? "image/png" : "image/jpeg";
    const blobUrl =
      typeof URL.createObjectURL === "function"
        ? URL.createObjectURL(new Blob([imgBytes as unknown as BlobPart], { type: mime }))
        : undefined;
    pages.push({
      index: i + 1,
      title: `${lower.endsWith(".key") ? "Slide" : "Page"} ${i + 1}`,
      lines: [],
      imageBlobUrl: blobUrl,
    });
  }
  return pages;
}

const officeStripCache = new Map<string, OfficeStripPage[]>();
const officeStripInflight = new Map<string, Promise<OfficeStripPage[] | null>>();

function fallbackPagesFromExcerpt(textExcerpt?: string): OfficeStripPage[] {
  const raw = (textExcerpt || "").trim();
  if (!raw) return [];
  const pageMatches = [...raw.matchAll(/\[Page\s+(\d+)\]\s*([^\n]*)\n([\s\S]*?)(?=(?:\n\n\[Page\s+\d+\])|$)/g)];
  if (pageMatches.length > 0) {
    return pageMatches.map((m, i) => {
      const heading = (m[2] || "").trim();
      const bodyLines = (m[3] || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const lines = bodyLines.length > 0 ? bodyLines : heading ? [heading] : [];
      return { index: i + 1, title: heading || lines[0] || `Page ${i + 1}`, lines };
    });
  }
  const paras = raw.split(/\r?\n+/).map((l) => l.trim()).filter(Boolean);
  const pages: OfficeStripPage[] = [];
  let cur: string[] = [];
  let chars = 0;
  for (const p of paras) {
    cur.push(p);
    chars += p.length;
    if (chars >= 900 && pages.length < 30) {
      pages.push({ index: pages.length + 1, title: cur[0]!.slice(0, 72), lines: cur });
      cur = [];
      chars = 0;
    }
  }
  if (cur.length > 0) pages.push({ index: pages.length + 1, title: cur[0]!.slice(0, 72), lines: cur });
  return pages;
}

async function fetchOfficeBufferWithRetry(url: string): Promise<ArrayBuffer | null> {
  const delays = [1000, 2200, 4000];
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(url);
    if (r.ok) return r.arrayBuffer();
    if (r.status === 404 && attempt < delays.length && !url.startsWith("blob:")) {
      await new Promise((res) => window.setTimeout(res, delays[attempt]));
      continue;
    }
    return null;
  }
}

function renderDocxBlocksHtml(blocks: OfficeDocBlock[]): string {
  return blocks
    .map((b) => {
      if (b.kind === "img" && b.blobUrl) {
        return `<img class="fw-docx-img" src="${esc(b.blobUrl)}" alt="Embedded figure" loading="lazy" />`;
      }
      if (b.kind === "tbl" && b.rows?.length) {
        const body = b.rows
          .map((row, ri) => `<tr>${row.map((c) => (ri === 0 ? `<th>${esc(c)}</th>` : `<td>${esc(c)}</td>`)).join("")}</tr>`)
          .join("");
        return `<table class="fw-docx-tbl"><tbody>${body}</tbody></table>`;
      }
      if (b.kind === "h") {
        return `<div class="fw-docx-h${b.center ? " is-center" : ""}">${b.html || esc(b.text || "")}</div>`;
      }
      if (b.kind === "li") {
        return `<div class="fw-docx-li"><span class="fw-docx-bul">${esc(b.bullet || "•")}</span><span>${b.html || esc(b.text || "")}</span></div>`;
      }
      return `<p${b.center ? ' class="is-center"' : ""}>${b.html || esc(b.text || "")}</p>`;
    })
    .join("");
}

function docStripShell(badge: string, title: string, btnLabel: string, onOpen: () => void): { wrap: HTMLElement; strip: HTMLElement; titleWrap: HTMLElement } {
  const wrap = document.createElement("div");
  wrap.className = "fw-media is-resizable-doc";
  const viewer = document.createElement("div");
  viewer.className = "fw-pdf-viewer";
  const bar = document.createElement("div");
  bar.className = "fw-pdf-bar";
  bar.innerHTML = `<span class="fw-pdf-title-wrap"><span class="fw-pdf-badge" style="background:var(--accent-soft);color:var(--accent-text)">${badge}</span><span class="fw-pdf-name" title="${esc(title)}">${esc(title)}</span></span>`;
  bar.appendChild(mkOpenBtn(btnLabel, onOpen));
  const strip = document.createElement("div");
  strip.className = "fw-pdf-pages";
  strip.addEventListener("pointerdown", (e) => e.stopPropagation());
  viewer.append(bar, strip);
  wrap.appendChild(viewer);
  return { wrap, strip, titleWrap: bar.querySelector(".fw-pdf-title-wrap")! };
}

export function renderOfficeStripSegment(
  att: AttachmentItem,
  assetUrl: string | null,
  onOpen: () => void,
  onLayoutChange?: () => void,
): HTMLElement {
  const displayName = att.originalName || att.name;
  const isSlides = /\.(?:pptx|key)$/i.test(displayName);
  const { wrap, strip, titleWrap } = docStripShell(isSlides ? "SLIDES" : "DOC", displayName, "Download ↗", onOpen);
  const countSpan = document.createElement("span");
  countSpan.className = "fw-pdf-meta";
  titleWrap.appendChild(countSpan);

  const paintPages = (pages: OfficeStripPage[]) => {
    strip.innerHTML = "";
    countSpan.textContent = pages.length > 0 ? `${pages.length} ${isSlides ? "slides" : "pages"}` : "";
    if (pages.length === 0) {
      strip.innerHTML = `<div class="fw-pdf-fallback"><span>${esc(displayName)}</span></div>`;
      return;
    }
    for (const p of pages) {
      const card = document.createElement("div");
      card.className = `fw-pdf-page-card fw-office-page${isSlides ? " is-slide" : ""}`;
      if (p.imageBlobUrl) {
        const img = document.createElement("img");
        img.className = "fw-pdf-page-img";
        img.src = p.imageBlobUrl;
        img.alt = p.title;
        card.appendChild(img);
      } else if (isSlides) {
        card.innerHTML = `
          <div class="fw-slide-title">${esc(p.title)}</div>
          <ul class="fw-slide-bullets">${p.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>
        `;
      } else if (p.blocks && p.blocks.length > 0) {
        card.innerHTML = `<div class="fw-docx-body">${renderDocxBlocksHtml(p.blocks)}</div>`;
      } else {
        card.innerHTML = `<div class="fw-docx-body">${p.lines.map((l) => `<p>${esc(l)}</p>`).join("")}</div>`;
      }
      const num = document.createElement("span");
      num.className = "fw-pdf-page-num";
      num.textContent = `${p.index} / ${pages.length}`;
      card.appendChild(num);
      strip.appendChild(card);
    }
    onLayoutChange?.();
  };

  const cached = officeStripCache.get(att.assetId);
  if (cached) {
    paintPages(cached);
  } else {
    const excerptFallback = fallbackPagesFromExcerpt(att.textExcerpt);
    if (excerptFallback.length > 0) {
      paintPages(excerptFallback);
    } else {
      strip.innerHTML = `<div class="fw-pdf-fallback"><span>Tinking.... ${assetUrl ? "reading" : "loading"} ${esc(displayName)}</span></div>`;
    }
    if (assetUrl) {
      let pending = officeStripInflight.get(att.assetId);
      if (!pending) {
        // The reader (the page's rare part) is asked for beside the file.
        pending = Promise.all([fetchOfficeBufferWithRetry(assetUrl), rarePart()])
          .then(([ab, r]) => (ab ? r.extractOfficePagesFromZip(ab, displayName) : null))
          .then((pages) => {
            officeStripInflight.delete(att.assetId);
            if (pages && pages.length > 0) officeStripCache.set(att.assetId, pages);
            return pages;
          })
          .catch(() => {
            officeStripInflight.delete(att.assetId);
            return null;
          });
        officeStripInflight.set(att.assetId, pending);
      }
      void pending.then((pages) => {
        if (!strip.isConnected) return;
        if (pages && pages.length > 0) paintPages(pages);
        else if (excerptFallback.length === 0) paintPages([]);
      });
    }
  }

  return wrap;
}

export function parseGoogleWorkspaceDocUrl(
  rawUrl: string,
): { kind: "doc" | "slides" | "sheets"; id: string; proto: string } | null {
  let u: URL;
  try {
    u = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (u.hostname.toLowerCase() !== "docs.google.com") return null;
  const m = u.pathname.match(/^\/(document|presentation|spreadsheets)\/d\/([a-zA-Z0-9_-]+)/);
  if (!m) return null;
  const kind = m[1] === "presentation" ? "slides" : m[1] === "spreadsheets" ? "sheets" : "doc";
  return { kind, id: m[2]!, proto: u.protocol };
}

export function renderGoogleDocStripSegment(
  link: UnfurledLink,
  gdoc: { kind: "doc" | "slides" | "sheets"; id: string; proto: string },
  assetUrl: string | null,
  onOpenLink: (url: string) => void,
): HTMLElement {
  const label = gdoc.kind === "slides" ? "G·SLIDES" : gdoc.kind === "sheets" ? "G·SHEETS" : "G·DOCS";
  const { wrap, strip } = docStripShell(label, link.title || "Google Workspace", "Open ↗", () => onOpenLink(link.url));

  if (assetUrl) {
    const card = document.createElement("div");
    card.className = "fw-pdf-page-card";
    const img = document.createElement("img");
    img.className = "fw-pdf-page-img";
    img.src = assetUrl;
    img.alt = link.title;
    card.appendChild(img);
    strip.appendChild(card);
  }

  const text = (link.readableText || link.description || "").trim();
  if (text) {
    const chunks = text.split(/\n{2,}/).filter(Boolean);
    const pageSize = gdoc.kind === "slides" ? 3 : 6;
    const pageTotal = Math.max(1, Math.min(12, Math.ceil(chunks.length / pageSize)));
    for (let p = 0; p < pageTotal; p++) {
      const slice = chunks.slice(p * pageSize, (p + 1) * pageSize);
      const card = document.createElement("div");
      card.className = `fw-pdf-page-card fw-office-page${gdoc.kind === "slides" ? " is-slide" : ""}`;
      card.innerHTML = `<div class="fw-docx-body">${slice.map((s) => `<p>${esc(s)}</p>`).join("")}</div><span class="fw-pdf-page-num">${p + 1} / ${pageTotal}</span>`;
      strip.appendChild(card);
    }
  } else if (!assetUrl) {
    strip.innerHTML = `<div class="fw-pdf-fallback"><span>${esc(link.title || "Google Document")}</span></div>`;
  }

  return wrap;
}

// ============================================================================
// 5. Shared iCloud Apple Notes Unfurl Segment (icloud.com/notes/<token>)
// ============================================================================

export function renderAppleNoteUnfurlSegment(
  cardId: string,
  link: UnfurledLink,
  onOpenLink: (url: string) => void,
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "fw-media is-resizable-doc fw-apple-note-card";

  const bar = document.createElement("div");
  bar.className = "fw-anote-head";
  bar.dataset.cardDrag = cardId;
  const folder = link.appleNote?.folder || "iCloud Shared";
  bar.innerHTML = `<span class="fw-anote-head-left"><span class="fw-anote-badge">Apple Note</span><span class="fw-anote-folder">${esc(folder)}</span></span>`;

  bar.appendChild(mkOpenBtn("Open in Notes ↗", () => onOpenLink(link.url)));
  wrap.appendChild(bar);

  const body = document.createElement("div");
  body.className = "fw-doc-excerpt is-markdown fw-anote-body";
  const titleText = link.appleNote?.title || link.title || "Shared Apple Note";
  const prose = (link.readableText || link.description || "").trim();
  body.innerHTML = `<div class="fw-anote-title">${esc(titleText)}</div>${
    prose
      ? `<div class="fw-anote-prose">${esc(prose)}</div>`
      : ""
  }`;
  wrap.appendChild(body);
  return wrap;
}
