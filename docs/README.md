---
title: Tinking docs
summary: How Tinking works, for people who build with it and for the AI agents that work beside them.
order: 0
section: Start
---

# Tinking docs

Tinking is a whiteboard of plain-text cards, called Tinks, on an endless Field. A slash on a Tink's first line makes it do something, and wires pass what it makes to the next Tink. AI agents work on the same Field through an MCP server and a command line, and nothing an agent writes runs until you adopt it.

Every example in these docs is alive. It is drawn the way the app draws it and it runs on the app's own engine, here in the page. Change the 3 below to 30.

```field
--- stock (sky)
/data
| item | qty |
| --- | --- |
| pens | 3 |
| paper | 12 |
| ink | 4 |
--- low (butter)
/compute filter qty < 5 | count
--- reorder
? value > 0
--- yes (sage)
Order more before Friday.
--- no (peach)
Nothing to order this week.
---
stock -> low
low -> reorder
reorder -yes-> yes
reorder -no-> no
```

## Where to start

- [Start](start.md): install Tinking for your AI tool, or open it in the browser, and make a first Field in a minute.
- [Concepts](concepts.md): Field, Tink, wire, box, and the slash on the first line.
- [Commands](data.md): every command, each with a live example.
- [For AI agents](mcp.md): the MCP tools, word for word from the server.
- [Trust](trust.md): who wrote a Tink, and why nothing an agent writes runs until a person adopts it.

## For an AI

These pages are also plain Markdown. Give your AI `tinking.app/docs/llms.txt` (one line a page) or `tinking.app/docs/llms-full.txt` (every page in one file), or add `.md` to any page's address.

## Change these docs

Every page is a Markdown file in the app's repository, in [docs/](https://github.com/bushibuilds/tinking/tree/main/docs). Each page ends with "Edit this page". Examples are written as ```` ```field ```` blocks (the grammar is at the top of `src/docs/field-block.ts`), and `node scripts/docs.mjs check` runs every example and fails when a command, MCP tool or CLI command has no entry here.
