import type {
  AskOption,
  Box,
  Card,
  CardKind,
  CardStatus,
  EnrichedFieldSnapshot,
  ParsedCard,
  TrustState,
  Wire,
  WireKind,
} from "../types.js";

export const WIRE_BADGE_MAP: Record<WireKind, { symbol: string; colorVar: string; dashed?: boolean }> = {
  flow: { symbol: "flow →", colorVar: "var(--wire-flow)" },
  context: { symbol: "context ⋯", colorVar: "var(--wire-context)", dashed: true },
  dep: { symbol: "dep ☐", colorVar: "var(--wire-dep)", dashed: true },
  yes: { symbol: "yes ✓", colorVar: "var(--wire-yes)" },
  no: { symbol: "no ✕", colorVar: "var(--wire-no)" },
  loop: { symbol: "loop ↻", colorVar: "var(--wire-loop)" },
  watch: { symbol: "watch ⟳", colorVar: "var(--wire-watch)", dashed: true },
};

const STATUS_LABELS: Partial<Record<CardStatus, string>> = {
  ready: "READY",
  running: "RUNNING",
  ran: "RAN",
  skipped: "SKIPPED",
  waiting_dep: "WAIT ☐",
  waiting_ask: "ASK ?",
  blocked_trust: "PROPOSAL",
  error: "ERROR",
};

export interface RenderState {
  snapshot: EnrichedFieldSnapshot;
  zoom: number;
  selectedCardIds: Set<string>;
  selectedBoxId: string | null;
  selectedWireId: string | null;
  focusedCardId: string | null;
  dropTargetBoxId: string | null;
  wireTargetCardId: string | null;
  expandedResultIds: Set<string>;
  canMessage: boolean;
  draftWire: { x1: number; y1: number; x2: number; y2: number } | null;
}

export interface RenderHandlers {
  onToggleTodo: (cardId: string, lineIndex: number) => void;
  onAdoptCard: (card: Card) => void;
  onAnswerAsk: (cardId: string, answer: string) => void;
  onSendAgentCard: (card: Card) => void;
  onToggleResultExpand: (cardId: string) => void;
  onFocusTermSubmit: (card: Card, command: string) => void;
  onDeleteBox: (boxId: string) => void;
  onSelectWire: (wireId: string, clientX: number, clientY: number) => void;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatPreviewValue(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "string") return val;
  if (Array.isArray(val)) {
    const head = val.slice(0, 4).map((item) =>
      typeof item === "object" && item !== null ? JSON.stringify(item) : String(item),
    );
    const more = val.length > 4 ? `\n… +${val.length - 4} more` : "";
    return `[${val.length} items]\n${head.join("\n")}${more}`;
  }
  try {
    return JSON.stringify(val, null, 2);
  } catch {
    return String(val);
  }
}

function extractAskOptions(card: Card): AskOption[] {
  if (card.meta?.askOptions && card.meta.askOptions.length > 0) {
    return card.meta.askOptions;
  }
  const opts: AskOption[] = [];
  const lines = card.text.split("\n");
  for (const line of lines) {
    const m = line.trim().match(/^(\d+)[.)]\s+(.+)$/);
    if (m) {
      opts.push({ index: Number(m[1]), label: m[2].trim() });
    }
  }
  return opts;
}

function kindLabel(parsed?: ParsedCard): string {
  if (!parsed) return "idea";
  switch (parsed.kind) {
    case "data":
      return parsed.dataDepth === "shallow" ? "/data (shallow)" : "/data";
    case "compute":
      return "/compute";
    case "condition":
      return "? if";
    case "shell":
      return "/sh";
    case "agent":
      return `/${parsed.role || "agent"}`;
    case "ask":
      return "/ask";
    case "result":
      return "∴ result";
    default:
      return "idea";
  }
}

function formatInlineMarkdown(line: string): string {
  let out = escapeHtml(line);
  // **bold**
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  // `code`
  out = out.replace(/`([^`]+)`/g, `<code style="font-family:var(--font-mono);font-size:11px;padding:0 3px;border-radius:3px;background:var(--bg-subtle)">$1</code>`);
  // [[tag]]
  out = out.replace(/\[\[([^\]]+)\]\]/g, `<span class="card-tag">[[$1]]</span>`);
  // @mention
  out = out.replace(/(^|\s)@([a-zA-Z][a-zA-Z0-9_-]*)/g, `$1<span class="card-mention">@$2</span>`);
  return out;
}

export function getRectForNode(
  doc: EnrichedFieldSnapshot["doc"],
  id: string,
): { x: number; y: number; w: number; h: number } | null {
  const card = doc.cards.find((c) => c.id === id);
  if (card) return { x: card.x, y: card.y, w: card.w, h: card.h };
  const box = doc.boxes.find((b) => b.id === id);
  if (box) return { x: box.x, y: box.y, w: box.w, h: box.h };
  return null;
}

function computeWireCurve(
  from: { x: number; y: number; w: number; h: number },
  to: { x: number; y: number; w: number; h: number },
): { d: string; mx: number; my: number } {
  const fromRight = from.x + from.w;
  const fromCy = from.y + from.h / 2;
  const toLeft = to.x;
  const toCy = to.y + to.h / 2;

  // Normal left-to-right flow, or wrap-around loop curve if target is left of source
  if (toLeft >= fromRight - 24) {
    const x1 = fromRight;
    const y1 = fromCy;
    const x2 = toLeft;
    const y2 = toCy;
    const dx = Math.max(48, Math.abs(x2 - x1) * 0.45);
    const c1x = x1 + dx;
    const c1y = y1;
    const c2x = x2 - dx;
    const c2y = y2;
    const mx = 0.125 * x1 + 0.375 * c1x + 0.375 * c2x + 0.125 * x2;
    const my = 0.125 * y1 + 0.375 * c1y + 0.375 * c2y + 0.125 * y2;
    return {
      d: `M ${x1} ${y1} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${x2} ${y2}`,
      mx,
      my,
    };
  }

  // Loop-back arc over the top/bottom
  const x1 = fromRight;
  const y1 = fromCy;
  const x2 = toLeft;
  const y2 = toCy;
  const archOffset = Math.max(80, Math.min(180, Math.abs(x1 - x2) * 0.35));
  const dir = y1 <= y2 ? -1 : 1;
  const c1x = x1 + 70;
  const c1y = y1 + dir * archOffset;
  const c2x = x2 - 70;
  const c2y = y2 + dir * archOffset;
  const mx = 0.125 * x1 + 0.375 * c1x + 0.375 * c2x + 0.125 * x2;
  const my = 0.125 * y1 + 0.375 * c1y + 0.375 * c2y + 0.125 * y2;
  return {
    d: `M ${x1} ${y1} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${x2} ${y2}`,
    mx,
    my,
  };
}

export function renderWires(
  svg: SVGSVGElement,
  state: RenderState,
  handlers: RenderHandlers,
): void {
  const { doc, wireTrust } = state.snapshot;
  const ns = "http://www.w3.org/2000/svg";
  svg.innerHTML = "";

  // Arrowhead markers per wire kind
  const defs = document.createElementNS(ns, "defs");
  (Object.keys(WIRE_BADGE_MAP) as WireKind[]).forEach((kind) => {
    const marker = document.createElementNS(ns, "marker");
    marker.setAttribute("id", `arrow-${kind}`);
    marker.setAttribute("viewBox", "0 0 10 10");
    marker.setAttribute("refX", "8.5");
    marker.setAttribute("refY", "5");
    marker.setAttribute("markerWidth", "6.5");
    marker.setAttribute("markerHeight", "6.5");
    marker.setAttribute("orient", "auto-start-reverse");

    const poly = document.createElementNS(ns, "path");
    poly.setAttribute("d", "M 0 1.2 L 9 5 L 0 8.8 z");
    poly.setAttribute("fill", WIRE_BADGE_MAP[kind].colorVar);
    marker.appendChild(poly);
    defs.appendChild(marker);
  });
  svg.appendChild(defs);

  for (const wire of doc.wires) {
    const fromRect = getRectForNode(doc, wire.fromId);
    const toRect = getRectForNode(doc, wire.toId);
    if (!fromRect || !toRect) continue;

    const meta = WIRE_BADGE_MAP[wire.kind] || WIRE_BADGE_MAP.flow;
    const trust = wireTrust[wire.id];
    const isUnarmed = trust === "unarmed" || trust === "disarmed_by_change";
    const { d, mx, my } = computeWireCurve(fromRect, toRect);

    const g = document.createElementNS(ns, "g");
    g.setAttribute("class", `wire-group${state.selectedWireId === wire.id ? " selected" : ""}`);
    g.dataset.wireId = wire.id;

    const hit = document.createElementNS(ns, "path");
    hit.setAttribute("class", "wire-hit");
    hit.setAttribute("d", d);

    const path = document.createElementNS(ns, "path");
    path.setAttribute("class", "wire-path");
    path.setAttribute("d", d);
    path.setAttribute("stroke", isUnarmed ? "var(--warning)" : meta.colorVar);
    if (meta.dashed || isUnarmed) {
      path.setAttribute("stroke-dasharray", isUnarmed ? "5 4" : "6 4");
    }
    path.setAttribute("marker-end", `url(#arrow-${wire.kind})`);

    g.appendChild(hit);
    g.appendChild(path);

    // Wire kind badge (+ optional label)
    const badgeTextStr = wire.label
      ? `${meta.symbol} ${wire.label.slice(0, 26)}${wire.label.length > 26 ? "…" : ""}`
      : meta.symbol;
    const badgeW = Math.max(58, badgeTextStr.length * 6.5 + (isUnarmed ? 20 : 14));
    const badgeH = 20;

    const badgeG = document.createElementNS(ns, "g");
    badgeG.setAttribute("class", "wire-badge-group");
    badgeG.setAttribute("transform", `translate(${mx}, ${my})`);

    const rect = document.createElementNS(ns, "rect");
    rect.setAttribute("class", "wire-badge-bg");
    rect.setAttribute("x", String(-badgeW / 2));
    rect.setAttribute("y", String(-badgeH / 2));
    rect.setAttribute("width", String(badgeW));
    rect.setAttribute("height", String(badgeH));
    rect.setAttribute("rx", "10");

    const text = document.createElementNS(ns, "text");
    text.setAttribute("class", "wire-badge-text");
    text.setAttribute("x", isUnarmed ? "4" : "0");
    text.setAttribute("y", "0.5");
    text.textContent = badgeTextStr;

    badgeG.appendChild(rect);
    if (isUnarmed) {
      const dot = document.createElementNS(ns, "circle");
      dot.setAttribute("class", "wire-unarmed-dot");
      dot.setAttribute("cx", String(-badgeW / 2 + 8));
      dot.setAttribute("cy", "0");
      dot.setAttribute("r", "3.2");
      badgeG.appendChild(dot);
    }
    badgeG.appendChild(text);
    g.appendChild(badgeG);

    const onClick = (e: MouseEvent) => {
      e.stopPropagation();
      handlers.onSelectWire(wire.id, e.clientX, e.clientY);
    };
    hit.addEventListener("click", onClick);
    badgeG.addEventListener("click", onClick);

    svg.appendChild(g);
  }

  // Live draft wire preview
  if (state.draftWire) {
    const { x1, y1, x2, y2 } = state.draftWire;
    const dx = Math.max(40, Math.abs(x2 - x1) * 0.4);
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`);
    p.setAttribute("fill", "none");
    p.setAttribute("stroke", "var(--accent)");
    p.setAttribute("stroke-width", "2.4");
    p.setAttribute("stroke-dasharray", "6 4");
    svg.appendChild(p);
  }
}

export function renderBoxes(
  container: HTMLElement,
  state: RenderState,
  handlers: RenderHandlers,
): void {
  const { doc } = state.snapshot;
  container.innerHTML = "";

  for (const box of doc.boxes) {
    const memberCount = doc.cards.filter((c) => c.boxId === box.id).length;
    const el = document.createElement("div");
    el.className = "field-box";
    if (state.selectedBoxId === box.id) el.classList.add("selected");
    if (state.dropTargetBoxId === box.id) el.classList.add("drop-target");
    el.dataset.boxId = box.id;
    el.dataset.color = box.color || "paper";
    el.style.left = `${box.x}px`;
    el.style.top = `${box.y}px`;
    el.style.width = `${box.w}px`;
    el.style.height = `${box.h}px`;

    el.innerHTML = `
      <div class="box-header" data-box-drag="${escapeHtml(box.id)}">
        <span class="box-title">${escapeHtml(box.title || "Box")}</span>
        <span class="box-meta">
          <span>${memberCount} card${memberCount === 1 ? "" : "s"}</span>
          <button class="box-delete-btn" title="Delete Box" data-box-delete="${escapeHtml(box.id)}">×</button>
        </span>
      </div>
      <div class="port-out" data-port-out="${escapeHtml(box.id)}" title="Drag to wire Box context"></div>
      <div class="resize-handle" data-resize-box="${escapeHtml(box.id)}"></div>
    `;

    const delBtn = el.querySelector<HTMLButtonElement>("[data-box-delete]");
    if (delBtn) {
      delBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        handlers.onDeleteBox(box.id);
      });
    }

    container.appendChild(el);
  }
}

function renderShellCardContent(
  card: Card,
  parsed: ParsedCard | undefined,
  zoom: number,
  isFocused: boolean,
  handlers: RenderHandlers,
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.style.display = "flex";
  wrap.style.flexDirection = "column";
  wrap.style.flex = "1";
  wrap.style.minHeight = "0";

  const cmd = card.meta?.shell?.command || parsed?.body || card.text.replace(/^\/(sh|term)\s*/, "");
  const stdout = card.meta?.shell?.stdout ?? (typeof card.lastOutput === "string" ? card.lastOutput : "");
  const stderr = card.meta?.shell?.stderr ?? "";
  const exitCode = card.meta?.shell?.exitCode;

  // Lightweight still tile when zoomed out < 0.55 (and not focused)
  if (zoom < 0.55 && !isFocused) {
    const tile = document.createElement("div");
    tile.className = "term-still-tile";
    const lastLines = (stdout || stderr || "(not run yet)")
      .trim()
      .split("\n")
      .slice(-3)
      .join("\n");
    tile.innerHTML = `
      <div class="term-still-title">$ ${escapeHtml(cmd.split("\n")[0] || "shell")}</div>
      <div class="term-still-lines">${escapeHtml(lastLines)}</div>
    `;
    wrap.appendChild(tile);
    return wrap;
  }

  // Reading zoom or Focus mode: full dark monospace terminal face
  const face = document.createElement("div");
  face.className = "term-face";

  const exitBadge =
    exitCode !== undefined && exitCode !== null
      ? `<span style="float:right;font-size:10px;padding:0 5px;border-radius:4px;background:${
          exitCode === 0 ? "rgba(63,185,80,0.2)" : "rgba(248,81,73,0.2)"
        };color:${exitCode === 0 ? "var(--term-ok)" : "var(--term-err)"}">exit ${exitCode}</span>`
      : "";

  face.innerHTML = `
    <div class="term-cmd">${exitBadge}$ ${escapeHtml(cmd || "(empty command)")}</div>
    ${stdout ? `<div class="term-stdout">${escapeHtml(stdout)}</div>` : ""}
    ${stderr ? `<div class="term-stderr">${escapeHtml(stderr)}</div>` : ""}
    ${!stdout && !stderr ? `<div style="color:var(--term-muted);font-style:italic">Double-click to focus & run</div>` : ""}
  `;
  wrap.appendChild(face);

  // Interactive Focus Mode command input bar
  const bar = document.createElement("div");
  bar.className = "term-focus-bar";
  bar.innerHTML = `
    <span class="term-focus-prompt">$</span>
    <input class="term-focus-input" type="text" value="${escapeHtml(cmd.replace(/\n/g, " "))}" placeholder="Type shell command and press Enter…" />
    <span class="term-focus-hint">↵ run · Esc×2 exit</span>
  `;
  const input = bar.querySelector<HTMLInputElement>(".term-focus-input")!;
  input.addEventListener("pointerdown", (e) => e.stopPropagation());
  input.addEventListener("dblclick", (e) => e.stopPropagation());
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      const val = input.value.trim();
      if (val) handlers.onFocusTermSubmit(card, val);
    }
  });
  wrap.appendChild(bar);

  return wrap;
}

export function renderCards(
  container: HTMLElement,
  state: RenderState,
  handlers: RenderHandlers,
): void {
  const { doc, parsed: parsedMap, cardTrust } = state.snapshot;
  container.innerHTML = "";

  for (const card of doc.cards) {
    const parsed = parsedMap[card.id];
    const kind: CardKind = parsed?.kind || "idea";
    const trust: TrustState | undefined = cardTrust[card.id];
    const isProposal = trust === "proposal" || trust === "changed_since_adopted";
    const isFocused = state.focusedCardId === card.id;

    const el = document.createElement("div");
    el.className = `field-card kind-${kind}`;
    if (state.selectedCardIds.has(card.id)) el.classList.add("selected");
    if (isProposal) el.classList.add("is-proposal");
    if (state.wireTargetCardId === card.id) el.classList.add("wire-target");
    if (isFocused) el.classList.add("focused-card");

    el.dataset.cardId = card.id;
    el.dataset.color = card.color || "paper";
    el.style.left = `${card.x}px`;
    el.style.top = `${card.y}px`;
    el.style.width = `${card.w}px`;
    if (kind === "shell" || card.h > 0) {
      el.style.minHeight = `${card.h}px`;
      if (kind === "shell") el.style.height = `${card.h}px`;
    }

    // Header
    const head = document.createElement("div");
    head.className = "card-head";
    head.dataset.cardDrag = card.id;

    const pill = document.createElement("span");
    pill.className = `kind-pill kind-${kind}`;
    pill.textContent = kindLabel(parsed);
    head.appendChild(pill);

    const statusKey: CardStatus = isProposal && card.status === "idle" ? "blocked_trust" : card.status;
    const stampLabel = STATUS_LABELS[statusKey];
    if (stampLabel) {
      const stamp = document.createElement("span");
      stamp.className = `status-stamp status-${statusKey}`;
      stamp.textContent = stampLabel;
      head.appendChild(stamp);
    }
    el.appendChild(head);

    // Body
    if (kind === "shell") {
      el.appendChild(renderShellCardContent(card, parsed, state.zoom, isFocused, handlers));
    } else {
      const body = document.createElement("div");
      body.className = "card-body";

      const lines = card.text.split("\n");
      const todoByLine = new Map<number, { checked: boolean; text: string }>();
      if (parsed?.todos) {
        for (const t of parsed.todos) {
          todoByLine.set(t.lineIndex, { checked: t.checked, text: t.text });
        }
      }

      lines.forEach((rawLine, idx) => {
        const todo = todoByLine.get(idx);
        if (todo) {
          const row = document.createElement("label");
          row.className = `card-todo${todo.checked ? " checked" : ""}`;
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.checked = todo.checked;
          cb.addEventListener("pointerdown", (e) => e.stopPropagation());
          cb.addEventListener("click", (e) => e.stopPropagation());
          cb.addEventListener("change", () => handlers.onToggleTodo(card.id, idx));
          const span = document.createElement("span");
          span.innerHTML = formatInlineMarkdown(todo.text);
          row.appendChild(cb);
          row.appendChild(span);
          body.appendChild(row);
        } else {
          const div = document.createElement("div");
          div.className = "card-line";
          div.innerHTML = rawLine.trim() ? formatInlineMarkdown(rawLine) : "&nbsp;";
          body.appendChild(div);
        }
      });

      // Ask option buttons
      if (kind === "ask") {
        const options = extractAskOptions(card);
        if (options.length > 0) {
          const optsWrap = document.createElement("div");
          optsWrap.className = "ask-options";
          for (const opt of options) {
            const btn = document.createElement("button");
            btn.className = `ask-option-btn${card.meta?.selectedOption === opt.label ? " chosen" : ""}`;
            btn.textContent = `${opt.index}. ${opt.label}`;
            btn.addEventListener("pointerdown", (e) => e.stopPropagation());
            btn.addEventListener("click", (e) => {
              e.stopPropagation();
              handlers.onAnswerAsk(card.id, opt.label);
            });
            optsWrap.appendChild(btn);
          }
          body.appendChild(optsWrap);
        }
      }

      // Live output preview for /compute, /data, and ∴ result cards
      const hasOutput = card.lastOutput !== null && card.lastOutput !== undefined;
      if (hasOutput && (kind === "compute" || kind === "data" || kind === "result" || kind === "condition")) {
        const previewText = formatPreviewValue(card.lastOutput);
        if (previewText) {
          const pre = document.createElement("div");
          const isExpanded = state.expandedResultIds.has(card.id);
          pre.className = `card-output-preview${isExpanded ? " expanded" : ""}`;
          pre.textContent = previewText;
          pre.title = "Click to expand/collapse output";
          pre.addEventListener("pointerdown", (e) => e.stopPropagation());
          pre.addEventListener("click", (e) => {
            e.stopPropagation();
            handlers.onToggleResultExpand(card.id);
          });
          body.appendChild(pre);
        }
      }

      if (card.lastError) {
        const errBox = document.createElement("div");
        errBox.className = "card-error-box";
        errBox.textContent = card.lastError;
        body.appendChild(errBox);
      }

      el.appendChild(body);
    }

    // Card Footer Action Bar (Proposals, /agent Send button)
    const showAgentSend = kind === "agent" && state.canMessage && !isProposal;
    if (isProposal || showAgentSend) {
      const bar = document.createElement("div");
      bar.className = "card-actions-bar";

      if (isProposal) {
        const adoptBtn = document.createElement("button");
        adoptBtn.className = "proposal-btn";
        adoptBtn.textContent =
          trust === "changed_since_adopted" ? "changed · Adopt" : "proposes · Adopt";
        adoptBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
        adoptBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          handlers.onAdoptCard(card);
        });
        bar.appendChild(adoptBtn);
      }

      if (showAgentSend) {
        const sendBtn = document.createElement("button");
        sendBtn.className = "mini-btn";
        sendBtn.textContent = "Send to Agent ↗";
        sendBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
        sendBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          handlers.onSendAgentCard(card);
        });
        bar.appendChild(sendBtn);
      }

      el.appendChild(bar);
    }

    // Ports & Resize handle
    const portIn = document.createElement("div");
    portIn.className = "port-in";
    el.appendChild(portIn);

    const portOut = document.createElement("div");
    portOut.className = "port-out";
    portOut.dataset.portOut = card.id;
    portOut.title = "Drag to wire";
    el.appendChild(portOut);

    if (kind === "shell") {
      const rh = document.createElement("div");
      rh.className = "resize-handle";
      rh.dataset.resizeCard = card.id;
      el.appendChild(rh);
    }

    container.appendChild(el);
  }
}
