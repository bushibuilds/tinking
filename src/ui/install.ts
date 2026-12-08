// The Install dialog (site build): how to run AI cards on your own computer.
// Every line comes from site/install.json, the one list of install lines.
// Named imports, so only these keys of the file are bundled.
import { harnesses, local, requires } from "../../site/install.json";
import { copyTextToClipboard } from "./render.js";
import { h } from "./kit.js";

function line(command: string): HTMLElement {
  const copy = h("button", { type: "button", class: "btn", text: "Copy", "aria-label": `Copy: ${command}` });
  copy.addEventListener("click", () => {
    void copyTextToClipboard(command).then(() => {
      copy.textContent = "Copied";
      window.setTimeout(() => (copy.textContent = "Copy"), 1400);
    });
  });
  return h("div", { class: "install-line" }, h("code", { text: command }), copy);
}

export function openInstallDialog(): void {
  if (document.querySelector("dialog.install-dialog")) return;
  const prevFocus = document.activeElement as HTMLElement | null;
  const title = "Run AI cards on your computer";
  const dlg = h("dialog", { class: "fw-dialog install-dialog", "aria-label": title });
  const close = h("button", { type: "button", class: "btn", text: "Close" });
  close.addEventListener("click", () => dlg.close());
  dlg.append(
    h("div", { class: "dialog-head" }, h("span", { text: title }), close),
    h("div", { class: "dialog-body" },
      h("p", { class: "dialog-message", text: "Tinking connects to the AI tools you already use. It runs on your computer, with your own subscriptions." }),
      h("div", { class: "install-choices" },
        ...harnesses.map((x) =>
          h("div", { class: "install-choice" },
            h("span", { class: "install-name", text: x.name }),
            line(x.command),
            h("p", { class: "install-then", text: x.then }),
          ),
        ),
      ),
      h("p", { class: "install-note", text: `Requires ${requires}.` }),
      h("p", { class: "install-note", text: "Installed, links unfold into previews." }),
      h("div", { class: "install-choice" },
        h("span", { class: "install-name", text: "Just the app, no AI:" }),
        line(local.command),
      ),
    ),
  );
  dlg.addEventListener("keydown", (e) => e.stopPropagation());
  dlg.addEventListener("close", () => {
    dlg.remove();
    prevFocus?.focus?.();
  });
  document.body.append(dlg);
  dlg.showModal();
  close.focus();
}
