// Small pieces built when opened and removed when closed: one dialog, one popover.

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, string> | null = null,
  ...kids: Array<Node | string | null | undefined | false>
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else el.setAttribute(k, v);
    }
  }
  for (const k of kids) if (k) el.append(k);
  return el;
}

export interface AskOptions {
  title: string;
  message?: string;
  /** Present: the dialog has one text field and resolves to its value. */
  input?: { value?: string; label: string; placeholder?: string };
  ok: string;
  cancel?: string;
  danger?: boolean;
  /**
   * Called with the typed text when OK is pressed. Resolve to an error sentence to keep the
   * dialog open and show it there; resolve to null to close.
   */
  submit?: (value: string) => Promise<string | null>;
}

/** One in-page dialog. Resolves to the typed text (input), true (confirm), or null (cancel). */
export function ask(o: AskOptions): Promise<string | true | null> {
  return new Promise((resolve) => {
    const prevFocus = document.activeElement as HTMLElement | null;
    const dlg = h("dialog", { class: "fw-dialog ask-dialog", "aria-label": o.title });
    const form = h("form", { method: "dialog" });
    const input = o.input
      ? h("input", { class: "dialog-input", type: "text", "aria-label": o.input.label, placeholder: o.input.placeholder || "", autocomplete: "off" })
      : null;
    if (input) input.value = o.input?.value || "";
    const okBtn = h("button", { class: `btn ${o.danger ? "danger-solid" : "primary"}`, type: "submit", value: "ok", text: o.ok });
    form.append(
      h("div", { class: "dialog-head" }, h("span", { text: o.title })),
      h("div", { class: "dialog-body" },
        o.message ? h("p", { class: "dialog-message", text: o.message }) : null,
        input ? h("label", { class: "dialog-section" }, h("span", { class: "dialog-label", text: o.input!.label }), input) : null,
        // OK first in the DOM so Enter submits it; CSS shows it on the right.
        h("div", { class: "dialog-actions" },
          okBtn,
          h("button", { class: "btn", type: "submit", value: "cancel", text: o.cancel || "Cancel" }),
        ),
      ),
    );
    const errLine = h("p", { class: "dialog-error", role: "alert" });
    errLine.hidden = true;
    form.querySelector(".dialog-actions")?.before(errLine);
    dlg.append(form);
    document.body.append(dlg);
    let busy = false;
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const sub = (e as SubmitEvent).submitter as HTMLButtonElement | null;
      const v = sub ? sub.value : "ok";
      if (v !== "ok" || !o.submit) {
        dlg.close(v);
        return;
      }
      const val = input ? input.value.trim() : "";
      if (input && !val) return;
      if (busy) return;
      busy = true;
      okBtn.disabled = true;
      void o.submit(val).then(
        (err) => {
          busy = false;
          okBtn.disabled = false;
          if (err) {
            errLine.textContent = err;
            errLine.hidden = false;
            input?.focus();
          } else dlg.close("ok");
        },
        (e2: unknown) => {
          busy = false;
          okBtn.disabled = false;
          errLine.textContent = ownWords(e2);
          errLine.hidden = false;
        },
      );
    });
    input?.addEventListener("input", () => {
      if (!errLine.hidden) errLine.hidden = true;
    });
    dlg.addEventListener("close", () => {
      const okd = dlg.returnValue === "ok";
      const val = input ? input.value.trim() : "";
      dlg.remove();
      prevFocus?.focus?.();
      if (!okd) resolve(null);
      else resolve(input ? (val || null) : true);
    });
    dlg.addEventListener("keydown", (e) => e.stopPropagation());
    dlg.showModal();
    if (input) {
      input.focus();
      input.select();
    } else okBtn.focus();
  });
}

// ---- One shared popover (stamps, scope chip, receipt detail) ----
let pop: HTMLElement | null = null;
let popAnchor: Element | null = null;
let popCleanup: (() => void) | null = null;

export function popoverAnchor(): Element | null {
  return pop ? popAnchor : null;
}

export function closePopover(): void {
  popCleanup?.();
  popCleanup = null;
  pop?.remove();
  pop = null;
  popAnchor = null;
}

/** Opens the popover under `anchor`. `pinned` popovers (from a tap) stay until dismissed. */
export function openPopover(anchor: Element, fill: (el: HTMLElement) => void, label: string): HTMLElement {
  closePopover();
  const el = h("div", { class: "pop", role: "dialog", "aria-label": label });
  fill(el);
  document.body.append(el);
  pop = el;
  popAnchor = anchor;
  const r = anchor.getBoundingClientRect();
  const w = el.offsetWidth;
  const hgt = el.offsetHeight;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left));
  const below = r.bottom + 6;
  el.style.left = `${left}px`;
  el.style.top = `${below + hgt > window.innerHeight - 8 ? Math.max(8, r.top - hgt - 6) : below}px`;
  const onDown = (e: PointerEvent) => {
    const t = e.target as Node;
    if (!el.contains(t) && !anchor.contains(t)) closePopover();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      closePopover();
    }
  };
  document.addEventListener("pointerdown", onDown, true);
  document.addEventListener("keydown", onKey, true);
  popCleanup = () => {
    document.removeEventListener("pointerdown", onDown, true);
    document.removeEventListener("keydown", onKey, true);
  };
  return el;
}

/** Up/Down move focus between rows inside a list; Home/End jump. */
export function arrowNav(container: HTMLElement, rowSelector: string, e: KeyboardEvent): boolean {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return false;
  const rows = Array.from(container.querySelectorAll<HTMLElement>(rowSelector)).filter((r) => !(r as HTMLButtonElement).disabled);
  if (rows.length === 0) return false;
  const i = rows.indexOf(document.activeElement as HTMLElement);
  const next = e.key === "ArrowDown" ? (i + 1) % rows.length : (i <= 0 ? rows.length - 1 : i - 1);
  rows[next].focus();
  e.preventDefault();
  return true;
}

/**
 * A search field with its ✕ at the end, shown while it has words: a press empties it (the focus stays,
 * and its input event shows everything again). Escape empties it first; the next Escape is the page's.
 * Returns the field in its wrap, to be placed where the field was.
 */
export function clearable(input: HTMLInputElement): HTMLElement {
  const x = h("button", { type: "button", class: "srch-x", text: "✕", "aria-label": "Clear search" });
  const sync = () => (x.hidden = !input.value);
  input.addEventListener("input", sync);
  x.addEventListener("pointerdown", (e) => e.preventDefault());
  x.addEventListener("click", () => {
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !input.value) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    x.click();
  });
  sync();
  queueMicrotask(sync);
  return h("span", { class: "srch" }, input, x);
}

/** The names the browser's own errors carry: their messages are its words, never ours. */
const BROWSER_ERROR = /^(?:NotAllowed|Security|Abort|NotFound|NotReadable|Overconstrained|QuotaExceeded|NotSupported|InvalidState|InvalidAccess|Network|Timeout|Data|Encoding|Operation|Unknown|Constraint|Syntax|Type|Range|Reference)Error$|^DOMException$/;
/**
 * What a person is told of an error (device lab, report 009): the app's and the service's own sentences as they are;
 * what the browser itself says (a refused permission, a lost connection, a reply that is not JSON) in a few words of
 * ours; nothing ("") for a cancel. A string made of one ("NotAllowedError: …", as String(e) gives) is read the same.
 */
export function ownWords(e: unknown): string {
  let name = e instanceof Error || (typeof DOMException !== "undefined" && e instanceof DOMException) ? (e as Error).name : "";
  let msg = name ? (e as Error).message : String(e ?? "");
  const m = /^(\w+): ([\s\S]*)$/.exec(msg);
  if (m && (!name || name === "Error") && (m[1] === "Error" || BROWSER_ERROR.test(m[1]!))) [name, msg] = [m[1]!, m[2]!];
  msg = msg.trim();
  try {
    const j = JSON.parse(msg) as { error?: unknown };
    if (typeof j?.error === "string") msg = j.error;
  } catch {
    // not JSON
  }
  if (!BROWSER_ERROR.test(name)) return !msg || msg.length > 240 || msg.startsWith("<") ? "That did not work. Try again." : msg;
  if (/^(?:NotAllowed|Security)Error$/.test(name)) return "This browser did not allow it. It can be allowed in the site's settings.";
  if (name === "AbortError") return "";
  if (/^(?:NotFound|NotReadable|Overconstrained)Error$/.test(name)) return "Nothing on this device could do that.";
  if (name === "QuotaExceededError") return "This browser's storage is full.";
  if (name === "TypeError" && /fetch|network|load failed/i.test(msg)) return "Could not reach Tinking. Try again.";
  return "That did not work. Try again.";
}
