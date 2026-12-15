---
title: Welcome to Tinking
summary: Wander the Collective of frameless Anchor Tinks, roll Doom Dice, capture fleeting moments privately, tap any thought to teleport into its Field, and connect your own AI.
order: 0
section: Start
---

# Welcome to Tinking

Tinking is the social network for thought — built as a living collective of ideas rather than a corporate feed.

Everything begins with a **Tink**: one frameless piece of thought — a sudden question, a voice note recorded in the car, a selfie video, a webpage link, a hand-drawn sketch, an equation, or a small table — captured privately in a second. Put a second Tink beside it and a **Field** takes shape: a clean, dotless 2D canvas (on any solid colour or uploaded background image) where you can style and resize your typography, draw connecting wires, pull in earlier Tinks of your own, and think alongside collaborators or the AI you already use.

When **Tinkers** (`/@handle`) publish a thought, its **Anchor Tink** floats into **[the Collective](https://tinking.app/collective)**: an open, dotless collage **with zero card frames, zero boxes, and zero vanity counters cluttering the Tinks**. Roll **Doom Dice** (`Dice`) to shuffle fresh thoughts onto your screen, glide across the collage with thumb-fidget physics, reflect on your own captures in **`You`**, or tap any Anchor Tink to **teleport straight into its Field** — complete with **Collections**, live collaborations, and **Spatial Git** provenance tracking every fork and connection.

Every example in these docs runs live on Tinking's own engine, right inside the page. Tick the open box on `anchor`, or change `100` to `180` on `tonight`:

```field
--- anchor
Friday rooftop screening: nothing over 100 minutes
- [x] borrow the projector
- [x] tape up the sheet
- [ ] lock the winning film
--- ballot
/data
| film | mins | votes |
| --- | --- | --- |
| Fantastic Planet | 72 | 5 |
| Koyaanisqatsi | 86 | 4 |
| Stalker | 162 | 7 |
--- tonight
/compute filter mins < 100 | sort -votes | limit 1 | template Showing: {{film}} ({{mins}} min)
--- ready
? not contains("[ ]")
--- go
Doors at 9. Bring a blanket.
--- waiting
Still voting on the cut.
--- archive
/portal past-screenings
---
ballot -> tonight
anchor -> ready
ready -yes-> go
ready -no-> waiting
anchor -> archive
```

Press **Open in Tinking** under any example to carry it — including the edits you just made — onto a Field of your own.

## Explore by layer

1. **Start** — [Your First Tink & Fleeting Capture](start.md) covers one-tap private capture (`Tink`), pulling existing Tinks into a thought, and mobile-first controls; [Frameless Fields, Typography & Backdrops](concepts.md) covers frameless Tinks, stylable/resizable text, solid & image backgrounds, and label-on-select wires; [Rich Tinks & `/portal` Connections](rich.md) tours fourteen visual cards and cross-Field doorways that need zero AI.
2. **The Collective & Tinkers** — [The Collective](collective.md) explains `All Time · Following · Now · You`, `Search`, `Profile · Tink · Dice` (`Doom Dice`), and thumb-fidget teleportation; [Inside a World: Collaborations, Upvotes & Adopt](participate.md) covers `Approve all` vs. `Must approve` live collaborations, Upvotes, Comments, and `Adopt`; [Spatial Git, Collections & `/@handle` Profiles](forking-and-profiles.md) and [Tinking Plus & Permanence](plus.md) cover provenance, forking, collections, and unlimited free Tinks.
3. **Your AI on Tinking** — [Connect Your Own AI (`/mcp` & Runner)](intelligence.md), [`/ai` and `/chat`](ai.md), [What Your AI Sees](ai-sees.md), and [Claude Code, Codex and Antigravity](harnesses.md).
4. **Deep Fields & Computation** — [Boxes & Typed Wires](wires.md), [`/data` and `/table`](data.md), [`/compute`](compute.md), [`?` (conditions)](conditions.md), [`/ask`](ask.md), and [`/sh`](sh.md).
5. **Openness & Reference** — [Trust & Security Model](trust.md), [MCP Protocol Reference](mcp.md), [CLI Reference](cli.md), [Accounts & Cloud Reference](cloud.md), and [Self-Hosted Server Runner](server.md).

## For an AI

These pages are also plain Markdown. Give your AI `https://tinking.app/docs/llms.txt` (one line per page) or `https://tinking.app/docs/llms-full.txt` (every page in one file), or add `.md` to any page's address.

## Change these docs

Every page is an MIT-licensed Markdown file in the app's repository, in [docs/](https://github.com/bushibuilds/tinking/tree/main/docs). Each page ends with **Edit this page**. Examples are written as ```` ```field ```` blocks, and `node scripts/docs.mjs check` runs every example and fails when a command, MCP tool, or CLI command has no entry here.
