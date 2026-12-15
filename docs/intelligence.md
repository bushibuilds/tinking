---
title: Connect Your Own AI (/mcp & Runner)
summary: Give Claude, Claude Code, Codex, or Antigravity a direct seat on your Fields over cloud /mcp, and run /ai and /sh Tinks on your own computer via the Runner.
order: 30
section: Your AI on Tinking
---

# Connect Your Own AI (`/mcp` & Runner)

Tinking is built to think alongside AI by default — **without being an AI inference provider.**

We never resell model tokens at a markup, meter your curiosity behind monthly AI credits, or trap your work inside a vendor's 40-message chat scroll. You bring the intelligence you already pay for and trust (**Claude**, **Claude Code**, **Codex**, **Antigravity**, or any MCP client), let it co-inhabit your frameless 2D Fields, and float the sharpest resulting thought into [The Collective](collective.md) as an **Anchor Tink**.

Two pieces work together:

1. **Cloud `/mcp` (`https://tinking.app/mcp`):** Zero local install. Mint a scoped token in thirty seconds so your AI can read your Fields (including fleeting voice transcripts and notes you captured on your phone!) and lay out Tinks, Boxes, `/portal` connections, and proposed wires over HTTP from anywhere.
2. **The Runner (`tinking runner`):** When a Tink *on* a cloud Field needs a real computer to run `/ai` or `/sh` cards, your laptop or home server connects quietly out to `tinking.app` and executes them under local trust rules kept strictly on your hardware.

## 1. Connect to `tinking.app/mcp` in 30 seconds

Cloud-first MCP access is free for every Tinker — no plan required.

1. Log in and open `https://tinking.app/@<your-handle>#ai` (**Settings → AI connections**).
2. Name the connection (for example, `Claude Code on MacBook` or `Phone Claude connector`).
3. Choose **All my Fields** or lock the token to **one specific Field**.
4. Press **New connection** and copy your `tk_…` token (shown once; Tinking stores only its SHA-256 hash).

Paste the ready line `tinking.app` prints for your tool:

```sh
# Claude Code
claude mcp add --transport http tinking https://tinking.app/mcp \
  --header "Authorization: Bearer tk_<your-token>"

# Codex
export TINKING_TOKEN=tk_<your-token>
codex mcp add tinking --url https://tinking.app/mcp \
  --bearer-token-env-var TINKING_TOKEN
```

For a **Claude custom connector** (desktop or web) or any HTTP MCP client, point it at `https://tinking.app/mcp` with header `Authorization: Bearer tk_<your-token>`.

Now ask your AI: *"List my Tinking Fields"* or *"Read my moth-navigation Field and lay out two testable experiments beside my Anchor Tink."* Your open phone or desktop Field updates live. Anything your AI writes that could *run* waits safely as a **Proposal** until you press **Adopt** ([Inside a World: Collaborations, Upvotes & Adopt](participate.md)).

Notice in the live Field below how placing `ask-robot` inside a logical Box inside your Field bounds what it reads (**Sees this box (2 Tinks)** — see [What Your AI Sees](ai-sees.md)) instead of gulping down a bloated chat thread:

```field
--- anchor
Why do nocturnal moths spiral into porch bulbs instead of flying straight past?
--- clue
Open night sky stays brightest overhead; keeping your back to a close bulb bends a straight flight into a roll.
--- ask-robot (w 320)
/ai Check this hunch. What did high-speed infrared motion capture find about the dorsal-light reflex?
--- next-choice (by claude)
/ask Which wing of the Field should we build next?
1. Flight-roll SVG diagrams
2. Primary arXiv & DOI papers
---
box Moth study: anchor, clue, ask-robot
ask-robot -> next-choice (by claude)
```

### Loop brakes, never a paywall

We never charge for `/mcp` requests. Every account — Free and Tinking Plus alike — gets up to **20 active AI connections**, **120 calls per minute**, **5,000 Field changes per day**, and **50 new Fields created per day** per connection purely to stop runaway agent loops. Revoke any token instantly at `/@<your-handle>#ai`.

*(Working offline on disk without an account? Run `npx -y https://tinking.app/tinking.tgz install <claude-code|codex|antigravity>` to connect locally over `~/.tinking`; see [Claude Code, Codex and Antigravity](harnesses.md) and [MCP Protocol Reference](mcp.md).)*

## 2. Run `/ai` and `/sh` Tinks via your own computer

Notes, checklists, `/portal` doorways, `/data`, `/compute`, `?`, and `/ask` run everywhere in the cloud and on phones. Tinks that launch a local AI CLI (`/ai`, `/claude`) or a shell command (`/sh`) need a machine where your tools are signed in.

Install Tinking (Node.js 20+), sign in once, and turn the Runner on:

```sh
npm install -g https://tinking.app/tinking.tgz
```

<!-- cli: login -->

<!-- cli: runner -->

*(Inside `tinking web`, you can also flip on **Run my cloud Fields on this computer**.)*

Your computer connects **out** to `tinking.app` over HTTPS and WebSocket — zero open inbound ports, and zero API keys ever leave your machine. Your Field's top bar shows **Runs on `<computer>`**.

### Per-Tink `yes` vs. local-only Field trust

Nothing on the web can force your computer to run a Tink. Your machine checks three rules locally before starting any run:

1. The Field belongs to **your own account**.
2. You wrote the Tink yourself, or you pressed **Adopt** on its exact current words.
3. Your computer has your yes — either **per Tink** (`tinking runner pending` → `tinking runner yes <id>` or `--always`), **or** via **local Field trust**:

```sh
tinking runner trust <handle>/<field-id>          # AI Tinks on that Field
tinking runner trust <handle>/<field-id> --sh     # AI Tinks and /sh commands
tinking runner trust --all --for 8h               # every Field of yours for 8 hours
```

Trust lives strictly in `runner.json` on that computer — `tinking.app` can never grant or widen it. On your phone, **Ask my computer to trust this Field** in the Tink menu queues a request waiting at your keyboard, and **Settings → Computers** on `/@<your-handle>` lets you revoke a lost machine at once. For an always-on home server or VPS, see [Self-Hosted Server Runner](server.md), and see [Accounts & Cloud Reference](cloud.md#run-cloud-fields-on-your-computer) for full runner environment details.

*(Note: `/chat`, `/codex`, `/agy`, and `/data file:` Tinks run today in the local `tinking web` app, with cloud Runner support coming next.)*
