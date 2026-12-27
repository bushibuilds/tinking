// Connect AI (site build): how to link the AI you already use, on your own computer.
// Every line comes from site/install.json, the one list of install lines.
// Named imports, so only these keys of the file are bundled.
import { harnesses, local, requires } from "../../site/install.json";
import { copyTextToClipboard } from "./render.js";
import { h } from "./kit.js";

function line(command: string): HTMLElement {
  const code = h("code", { text: command });
  const copy = h("button", { type: "button", class: "btn", text: "Copy", "aria-label": `Copy: ${command}` });
  copy.addEventListener("click", () => {
    void copyTextToClipboard(command).then(
      () => {
        copy.textContent = "Copied";
        window.setTimeout(() => (copy.textContent = "Copy"), 1400);
      },
      () => {
        try { window.getSelection()?.selectAllChildren(code); } catch {}
        copy.textContent = "Select & copy";
        window.setTimeout(() => (copy.textContent = "Copy"), 1800);
      },
    );
  });
  return h("div", { class: "install-line" }, code, copy);
}

export function openInstallDialog(): void {
  if (document.querySelector("dialog.install-dialog")) return;
  const prevFocus = document.activeElement as HTMLElement | null;
  const title = "Connect AI";
  const dlg = h("dialog", { class: "fw-dialog install-dialog", "aria-labelledby": "install-t" });
  const close = h("button", { type: "button", class: "btn", text: "Close" });
  close.addEventListener("click", () => dlg.close());
  dlg.append(
    h("div", { class: "dialog-head" }, h("span", { id: "install-t", text: title }), close),
    h("div", { class: "dialog-body" },
      h("p", { class: "dialog-message", text: "Tinking works with the AI you already use. Pick yours and paste the line into a terminal." }),
      h("div", { class: "install-choices" },
        ...harnesses.map((x) =>
          h("div", { class: "install-choice" },
            h("span", { class: "install-name", text: x.name }),
            line(x.command),
            h("p", { class: "install-then", text: x.then }),
          ),
        ),
      ),
      h("p", { class: "install-note", text: `Requires ${requires}. Once installed, pasted links also expand into previews.` }),
      h("div", { class: "install-choice" },
        h("span", { class: "install-name", text: "Or run Tinking locally without AI:" }),
        line(local.command),
      ),
    ),
  );
  dlg.addEventListener("keydown", (e) => e.stopPropagation());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener("close", () => {
    dlg.remove();
    prevFocus?.focus?.();
  });
  document.body.append(dlg);
  dlg.showModal();
  close.focus();
}
