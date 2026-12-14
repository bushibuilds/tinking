---
title: Welcome to Tinking
summary: Drift across a Time Universe of pure Anchor Tinks, click any thought to teleport into its living 2D Field, fork worlds, and connect your own AI.
order: 0
section: Start
---

# Welcome to Tinking

Tinking is the social network for thought — built like a universe of ideas rather than a corporate feed.

Everything begins with a **Tink**: one plain-text card for a sudden question, a hand-drawn sketch, a voice ramble, an equation, a quoted passage, or a small table. Put a second Tink beside it and a **Field** takes shape — an open 2D desk where you can lay thoughts out, wire them together, and think alongside friends or the AI you already use.

When **Tinkers** (`/@handle`) publish their worlds, Tinking places each world's **Anchor Tink** into **[the Time Universe](https://tinking.app/universe)**: an open collage floating across the same Studio Desk paper, **with zero avatars, zero like counters, and zero social-media clutter on the cards**. Thoughts stand on their own variety and craft — *Now* near the centre, drifting outward into *Deep Time*. Click any Anchor Tink that catches your eye and **you teleport straight into its Field**, where the whole connected world lives.

Every example in these docs runs live on Tinking's own engine, right inside the page. Tick the open box on `anchor`, or change `100` to `180` on `tonight`:

```field
--- anchor (butter)
Friday rooftop screening: nothing over 100 minutes
- [x] borrow the projector
- [x] tape up the sheet
- [ ] lock the winning film
--- ballot (sky)
/data
| film | mins | votes |
| --- | --- | --- |
| Fantastic Planet | 72 | 5 |
| Koyaanisqatsi | 86 | 4 |
| Stalker | 162 | 7 |
--- tonight (sage)
/compute filter mins < 100 | sort -votes | limit 1 | template Showing: {{film}} ({{mins}} min)
--- ready
? not contains("[ ]")
--- go (lavender)
Doors at 9. Bring a blanket.
--- waiting (peach)
Still voting on the cut.
--- archive (paper)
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

1. **Start** — [Your First Tink & Teleporting In](start.md) introduces the unified dock on phone and computer; [Growing & Decorating a Field](concepts.md) covers layout, washes, Boxes, and backdrops; [Rich Tinks & `/portal` Rooms](rich.md) tours fourteen visual cards (voice, PDFs, sketches, music, papers, equations, 3D, and inner doorways) that need zero AI.
2. **The Time Universe & Tinkers** — [The Time Universe](universe.md) explains the chrome-free Anchor-Tink collage and 1-click teleportation; [Inside a World: Notes, Contributing & Adopt](participate.md) covers quiet social connection inside a Field; [Forking & `/@handle` Collages](forking-and-profiles.md) and [Tinking Plus & Permanence](plus.md) cover ownership, unlimited free Tinks, and archival plans.
3. **Your AI on Tinking** — [Connect Your Own AI (`/mcp` & Runner)](intelligence.md), [`/ai` and `/chat`](ai.md), [What Your AI Sees](ai-sees.md), and [Claude Code, Codex and Antigravity](harnesses.md).
4. **Deep Fields & Computation** — [Boxes & Typed Wires](wires.md), [`/data` and `/table`](data.md), [`/compute`](compute.md), [`?` (conditions)](conditions.md), [`/ask`](ask.md), and [`/sh`](sh.md).
5. **Openness & Reference** — [Trust & Security Model](trust.md), [MCP Protocol Reference](mcp.md), [CLI Reference](cli.md), [Accounts & Cloud Reference](cloud.md), and [Self-Hosted Server Runner](server.md).

## For an AI

These pages are also plain Markdown. Give your AI `https://tinking.app/docs/llms.txt` (one line per page) or `https://tinking.app/docs/llms-full.txt` (every page in one file), or add `.md` to any page's address.

## Change these docs

Every page is an MIT-licensed Markdown file in the app's repository, in [docs/](https://github.com/bushibuilds/tinking/tree/main/docs). Each page ends with **Edit this page**. Examples are written as ```` ```field ```` blocks, and `node scripts/docs.mjs check` runs every example and fails when a command, MCP tool, or CLI command has no entry here.
