---
title: Tinking
summary: Tinking is a whiteboard of plain-text cards called Tinks. Start here, make your first thought, share it, and wander the Collective.
order: 0
section: Start
---

# Tinking

Tinking is a whiteboard of short, plain-text cards called **Tinks**. You put Tinks side by side on a canvas, move them, join them with wires, and the canvas becomes a **thought**. The first Tink is its **anchor**: the face the thought shows everywhere else.

A thought can stay private, be shared with a few people, or be public. Public thoughts meet on the **Collective**, the home page at [tinking.app](https://tinking.app/), where you can wander everyone's thinking, step into any thought, and re-tink what you like into your own.

A Tink can also do things: hold a table, add it up, ask a question, or ask an AI. The app is open source, and the AI you already use can work on your thoughts with you.

## Start here

1. **[Your first thought](start.md)**: make an account, write a Tink, add more around it, style it, go deeper.
2. **[Share and work together](share.md)**: private, link only or public; invite someone by name; let others add Tinks.
3. **[Wander the Collective](collective.md)**: Now and Following, the dice, re-tink, paths, Story, your taste.
4. **[Your Desk, profile and notifications](desk.md)**: where your thoughts live, your profile, collections, the bell, Settings.
5. **[Free and Plus](plus.md)**: what is free (unlimited Tinks, 1 GB of files), and what Plus adds.

Every example in these docs runs on Tinking's own engine, here in the page. Tick the open box in `anchor`, or change `100` to `180` in `tonight`:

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
---
ballot -> tonight
anchor -> ready
ready -yes-> go
ready -no-> waiting
```

**Open in Tinking** under an example opens it, with your changes, as a thought of your own.

## Then

- **Make things**: [Kinds of Tinks](rich.md) and [Wires and boxes](wires.md).
- **Tinks that work**: [/data and /table](data.md), [/compute](compute.md), [? (conditions)](conditions.md), [/ask](ask.md), [/sh](sh.md).
- **Your AI**: [Connect a computer and an AI](intelligence.md), [/ai and /chat](ai.md), [What an AI sees](ai-sees.md), [Claude Code, Codex and Antigravity](harnesses.md).
- **Reference**: [Trust](trust.md), [MCP tools](mcp.md), [CLI](cli.md), [Accounts and the service](cloud.md), [Run a server](server.md).

In code, files, addresses and the AI tools, a thought is called a **field**: `.field.json` files, `/@name/<field>` addresses, the `field_*` tools.

## For an AI

These pages are plain Markdown too. Give your AI `https://tinking.app/docs/llms.txt` (one line a page) or `https://tinking.app/docs/llms-full.txt` (every page in one file), or add `.md` to a page's address.

## Change these docs

Every page is a Markdown file in the app's repository, in [docs/](https://github.com/bushibuilds/tinking/tree/main/docs), under the MIT licence; each ends with **Edit this page**. Examples are ```` ```field ```` blocks, and `node scripts/docs.mjs check` runs every one and fails when a command, MCP tool or CLI command has no entry.
