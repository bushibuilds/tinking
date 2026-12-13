---
title: Start
summary: Open Tinking in the browser, or add it to your AI tool, and make a first Field in a minute.
order: 10
section: Start
---

# Start

Tinking is a Field of plain-text cards called Tinks. A Tink that starts with a slash does something: holds a table, adds up a column, picks a path, asks you, or asks an AI. Wires pass what one Tink makes to the next.

## Open it in the browser

Go to [tinking.app/app](https://tinking.app/app/). There is no sign-up. Your Fields are kept in that browser, on that device. In the browser, notes, tables, `/compute`, `?` and `/ask` run; `/sh` and AI Tinks need Tinking on your computer.

## Add it to your AI tool

Each line installs Tinking's MCP server into one tool. You need Node.js 20 or newer.

| Your tool | Run this | Then |
| --- | --- | --- |
| Claude Code | `npx -y https://tinking.app/tinking.tgz install claude-code` | Restart Claude Code, then say: open Tinking |
| Codex | `npx -y https://tinking.app/tinking.tgz install codex` | Restart Codex, then say: open Tinking |
| Antigravity | `npx -y https://tinking.app/tinking.tgz install antigravity` | Restart Antigravity, then say: open Tinking |

For the app on your computer without an AI tool:

```sh
npx -y https://tinking.app/tinking.tgz web
```

It opens at `http://127.0.0.1:7420`. Your AI tools and this app share one data folder, `~/.tinking`, so they see the same Fields. The [CLI](cli.md) page lists every command.

## A first Field in a minute

Write a table, wire it into a sum, and change a number. Try it here: click the `/data` Tink and change 3 to 30.

```field
--- costs (sky)
/data
| item | cost |
| --- | --- |
| hosting | 3 |
| domain | 12 |
--- total (sage)
/compute sum cost
---
costs -> total
```

In the app it is the same: double-click the Field to write a Tink, type `/` to see the commands, and drag from a Tink's edge to another Tink to draw a wire.

## Next

- [Concepts](concepts.md): Field, Tink, wire, box.
- [/compute](compute.md): every step, each with a live example.
- [Trust](trust.md): why nothing an agent writes runs until you adopt it.
