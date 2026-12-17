---
title: Tinking docs
summary: A guide for Tinkers. Put a thought down while it is warm, make it look like you meant it, and leave the door open.
order: 0
section: Start
kind: story
becomes: a Tinker
says: I think out loud, and it looks good.
face: this-week
short: Put it down while it's warm.
---

# Put it down while it's warm.

You have a head full of half-thoughts. Everywhere else wants the finished version: the post, the deck, the take. So the best part, the thinking, ends up in a notes app nobody opens.

Here, half is the point.

> Half a thought is still a thought.

You put it down as a **Tink**, a small card of plain words. You make it look like you meant it. You put more around it, wire a few together, and it becomes a **thought**. Then you leave the door open: people wander in from the **Collective**, take a piece, carry it somewhere new, and the way back to you stays.

The people who do this are Tinkers. These pages are how they work.

```field this-week
# Things I almost said this week
backdrop black
--- anchor (serif, size 44, ink white, w 430, at 0 0)
Things I almost said this week
--- bus (typewriter, size 16, w 250, at 1 0, nudge 24 46)
The 14 is late in a way that feels personal.
--- soup (marker, size 28, ink yellow, w 250, at 0 1, nudge 60 -6)
soup is a hot salad
--- meeting (strong, size 24, behind solid, ink red, w 290, at 1 1, nudge 8 8)
This meeting could have been a sandwich
--- moon (w 150, at 2 0, nudge 0 -10)
https://tinking.app/docs/art/moon.svg
--- friday (w 230, at 2 1)
Before Friday
- [x] return the library book
- [ ] text Sam back
- [ ] decide about the fringe
---
draw amber: loop around soup
draw ink: arrow from bus to meeting, thin
```

Every thought on these pages is real. It runs here, on Tinking's own engine: tick a box, change a word. Then press **Make it yours** and it is a thought of your own, changes and all.

## Three ways in

- **[Your first Tink](start.md)**: put one down in the next two minutes.
- **[Make it look like you](style.md)**: six fonts, any colour, pictures, ink, a background of its own.
- **[/compute](compute.md)**: for the thought that should add itself up.

<!-- github -->
## Every page

**Start**: [Your first Tink](start.md) · [Make it look like you](style.md) · [Share and work together](share.md) · [Wander the Collective](collective.md) · [Your Desk, profile and notifications](desk.md) · [Free and Plus](plus.md)

**Make**: [Kinds of Tinks](rich.md) · [Wires and boxes](wires.md)

**Make it work**: [/data and /table](data.md) · [/compute](compute.md) · [? (conditions)](conditions.md) · [/ask](ask.md) · [/sh](sh.md)

**With your AI**: [Connect a computer and an AI](intelligence.md) · [/ai and /chat](ai.md) · [What an AI sees](ai-sees.md) · [Claude Code, Codex and Antigravity](harnesses.md)

**Reference**: [Trust](trust.md) · [MCP tools](mcp.md) · [CLI](cli.md) · [Accounts and the service](cloud.md) · [Run a server](server.md)
<!-- /github -->

## Bring your AI

Your AI can read every page too. Give it `https://tinking.app/docs/llms.txt` (one line a page) or `https://tinking.app/docs/llms-full.txt` (all of it), or put `.md` on the end of any address here. It is welcome at the table. It does not get to be the one who had the idea.

In code, files, addresses and the AI tools, a thought is called a **field**: `.field.json` files, `/@name/<field>` addresses, the `field_*` tools.

## Open all the way down

Tinking is open source, under the MIT licence. Every page is a Markdown file in the app's repository, in [docs/](https://github.com/bushibuilds/tinking/tree/main/docs), and every example is a `field` block you can read like a recipe. `node scripts/docs.mjs check` runs every one of them, and fails when a command, an MCP tool or a CLI command has no entry.
