// A small fake DOM: enough for renderCards, renderWires and the ink layer to run in Node. It keeps
// the tree and the text, and ignores layout. Call installFakeDom() before drawing.
/* eslint-disable @typescript-eslint/no-explicit-any */

class Classes {
  s = new Set<string>();
  add(...a: string[]) { for (const x of a) this.s.add(x); }
  remove(...a: string[]) { for (const x of a) this.s.delete(x); }
  toggle(x: string, f?: boolean) { const on = f === undefined ? !this.s.has(x) : f; if (on) this.s.add(x); else this.s.delete(x); return on; }
  contains(x: string) { return this.s.has(x); }
  replace(a: string, b: string) { this.s.delete(a); this.s.add(b); }
}

const style = (): any =>
  new Proxy({ setProperty() {}, removeProperty() {}, getPropertyValue() { return ""; } } as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : ""),
    set: (t, k: string, v) => { t[k] = v; return true; },
  });

export class FakeNode {
  childNodes: FakeNode[] = [];
  parentNode: FakeNode | null = null;
  nodeType = 1;
  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  // The page reads it before it keeps a Tink's text lines: without it no line is ever attached.
  get childElementCount() { return this.children.length; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] ?? null; }
  get firstElementChild() { return this.children[0] ?? null; }
  get lastElementChild() { const c = this.children; return c[c.length - 1] ?? null; }
  get parentElement() { return this.parentNode; }
  get nextSibling(): FakeNode | null { const c = this.parentNode?.childNodes; return c ? (c[c.indexOf(this) + 1] ?? null) : null; }
  get previousSibling(): FakeNode | null { const c = this.parentNode?.childNodes; return c ? (c[c.indexOf(this) - 1] ?? null) : null; }
  get nextElementSibling(): FakeNode | null { return this.nextSibling; }
  get isConnected() { return true; }
  appendChild(n: FakeNode): FakeNode {
    if (n instanceof FakeFragment) { for (const k of [...n.childNodes]) this.appendChild(k); return n; }
    n.parentNode?.removeChild(n);
    n.parentNode = this;
    this.childNodes.push(n);
    return n;
  }
  append(...ns: Array<FakeNode | string>) { for (const n of ns) this.appendChild(typeof n === "string" ? new FakeText(n) : n); }
  prepend(...ns: Array<FakeNode | string>) { for (const n of ns.reverse()) this.insertBefore(typeof n === "string" ? new FakeText(n) : n, this.firstChild); }
  insertBefore(n: FakeNode, ref: FakeNode | null): FakeNode {
    if (!ref) return this.appendChild(n);
    n.parentNode?.removeChild(n);
    n.parentNode = this;
    this.childNodes.splice(this.childNodes.indexOf(ref), 0, n);
    return n;
  }
  removeChild(n: FakeNode) { const i = this.childNodes.indexOf(n); if (i >= 0) this.childNodes.splice(i, 1); n.parentNode = null; return n; }
  remove() { this.parentNode?.removeChild(this); }
  replaceChildren(...ns: Array<FakeNode | string>) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this.append(...ns); }
  replaceWith(n: FakeNode) { const p = this.parentNode; if (p) { p.insertBefore(n, this); this.remove(); } }
  before(n: FakeNode) { this.parentNode?.insertBefore(n, this); }
  after(n: FakeNode) { this.parentNode?.insertBefore(n, this.nextSibling); }
  contains(n: FakeNode | null) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  get textContent(): string { return this.childNodes.map((c) => c.textContent).join(""); }
  set textContent(v: string) { this.childNodes = []; if (v !== "" && v != null) this.appendChild(new FakeText(String(v))); }
  addEventListener() {}
  removeEventListener() {}
  dispatchEvent() { return true; }
  cloneNode() { return new FakeElement((this as any).tagName || "div"); }
}

export class FakeText extends FakeNode {
  constructor(public data: string) { super(); this.nodeType = 3; }
  override get textContent() { return this.data; }
  override set textContent(v: string) { this.data = v; }
}

class FakeFragment extends FakeNode {
  constructor() { super(); this.nodeType = 11; }
  querySelector() { return null; }
  querySelectorAll() { return []; }
}

export class FakeElement extends FakeNode {
  tagName: string;
  localName: string;
  classList = new Classes();
  style = style();
  dataset: Record<string, string> = {};
  attrs: Record<string, string> = {};
  html = "";
  scrollTop = 0; scrollLeft = 0; offsetWidth = 200; offsetHeight = 100; clientWidth = 200; clientHeight = 100; scrollHeight = 100; scrollWidth = 200;
  constructor(tag: string) { super(); this.tagName = tag.toUpperCase(); this.localName = tag.toLowerCase(); }
  get nodeName() { return this.tagName; }
  get className() { return [...this.classList.s].join(" "); }
  set className(v: string) { this.classList = new Classes(); for (const x of String(v).split(/\s+/)) if (x) this.classList.add(x); }
  setAttribute(k: string, v: unknown) { this.attrs[k] = String(v); if (k === "class") this.className = String(v); }
  getAttribute(k: string) { return this.attrs[k] ?? null; }
  removeAttribute(k: string) { delete this.attrs[k]; }
  hasAttribute(k: string) { return k in this.attrs; }
  toggleAttribute(k: string, f?: boolean) { if (f === false) delete this.attrs[k]; else this.attrs[k] = ""; }
  get innerHTML() { return this.html; }
  set innerHTML(v: string) { this.html = String(v); this.childNodes = []; }
  get outerHTML() { return this.html; }
  insertAdjacentHTML(_p: string, h: string) { this.html += h; }
  insertAdjacentElement(_p: string, e: FakeNode) { this.appendChild(e); return e; }
  querySelector() { return this.html ? new FakeElement("div") : null; }
  /** A bare tag name finds the elements under this one (a redrawn Tink looks for its videos so). */
  querySelectorAll(sel?: string) { return /^[a-z]+$/.test(sel ?? "") ? this.all().slice(1).filter((e) => e.localName === sel) : []; }
  getElementsByClassName() { return []; }
  closest() { return null; }
  matches() { return false; }
  getBoundingClientRect() { return { x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 100, width: 200, height: 100 }; }
  getClientRects() { return []; }
  focus() {} blur() {} click() {} scrollIntoView() {} scrollTo() {} setPointerCapture() {} releasePointerCapture() {}
  animate() { return { cancel() {}, finished: Promise.resolve(), onfinish: null }; }
  play() { return Promise.resolve(); }
  pause() {} load() {}
  get id() { return this.attrs.id ?? ""; }
  set id(v: string) { this.attrs.id = v; }
  getContext() { return new Proxy({}, { get: () => () => ({}) }); }
  /** Every element under this one, this one first. */
  all(): FakeElement[] {
    const out: FakeElement[] = [this];
    for (const c of this.childNodes) if (c instanceof FakeElement) out.push(...c.all());
    return out;
  }
}

/** Puts the fake DOM on globalThis, once. */
export function installFakeDom(): void {
  const g = globalThis as any;
  if (g.__fakeDom) return;
  g.__fakeDom = true;
  const doc: any = {
    createElement: (t: string) => new FakeElement(t),
    createElementNS: (_n: string, t: string) => new FakeElement(t),
    createTextNode: (t: string) => new FakeText(t),
    createDocumentFragment: () => new FakeFragment(),
    addEventListener() {}, removeEventListener() {},
    querySelector() { return null; }, querySelectorAll() { return []; }, getElementById() { return null; },
    activeElement: null, fonts: { ready: Promise.resolve() }, visibilityState: "visible",
    createRange() { return { selectNodeContents() {}, getBoundingClientRect() { return { width: 0, height: 0 }; }, getClientRects() { return []; } }; },
  };
  doc.body = new FakeElement("body");
  doc.head = new FakeElement("head");
  doc.documentElement = new FakeElement("html");
  g.document = doc;
  for (const k of ["HTMLElement", "Element", "HTMLVideoElement", "HTMLImageElement", "HTMLCanvasElement", "SVGElement", "HTMLInputElement", "HTMLTextAreaElement", "HTMLAnchorElement", "HTMLButtonElement", "HTMLDialogElement"]) g[k] ??= FakeElement;
  g.Node ??= FakeNode;
  g.Text ??= FakeText;
  g.DocumentFragment ??= FakeFragment;
  g.window ??= g;
  g.location ??= { search: "", href: "http://x/", hash: "", origin: "http://x", protocol: "http:", host: "x", hostname: "x", pathname: "/" };
  g.innerWidth ??= 1200;
  g.innerHeight ??= 800;
  g.devicePixelRatio ??= 1;
  g.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  g.getComputedStyle ??= () => style();
  g.requestAnimationFrame ??= () => 0;
  g.cancelAnimationFrame ??= () => {};
  for (const k of ["ResizeObserver", "IntersectionObserver", "MutationObserver"]) g[k] ??= class { observe() {} unobserve() {} disconnect() {} };
  g.addEventListener ??= () => {};
  g.removeEventListener ??= () => {};
  g.localStorage ??= { getItem() { return null; }, setItem() {}, removeItem() {} };
  g.sessionStorage ??= g.localStorage;
  g.Image ??= class extends FakeElement { constructor() { super("img"); } };
  g.CSS ??= { escape: (s: string) => s, supports: () => false };
}
