<p align="center">
  <img src="assets/logo.svg" width="72" alt="Tinking logo" />
</p>

<h1 align="center">Tinking</h1>

<p align="center">A whiteboard of plain-text cards, for you, the people you think with, and your AI.</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/node-%3E%3D22-brightgreen.svg" alt="Node 22 or newer" />
</p>

**Tinking** is a whiteboard of short, plain-text cards called **Tinks**. Put Tinks side by side, move them, wire them together, and the canvas becomes a **thought**. Its first Tink, the **anchor**, is the face the thought shows everywhere else.

A Tink's first line can make it do something: `/data` holds a table, `/compute` adds it up, `?` picks a path, `/ask` waits for a person, `/ai` asks an AI, `/sh` runs a command. Others draw an equation, code, a map, a paper, a PDF or a voice note. Nothing runs that you did not write or adopt: what an AI or another person writes waits for your **Adopt**.

This repository is the app: the canvas, the engine that runs Tinks, the MCP server your AI uses, and the `tinking` command. It runs on your computer with no account. [tinking.app](https://tinking.app/) is the service around it: accounts, live sharing, and the **Collective**, the home page where public thoughts meet.

**Docs: [tinking.app/docs](https://tinking.app/docs/)**, written in [docs/](docs/).

## Try it

In your browser, no install: [tinking.app](https://tinking.app/). The free account has no limit on Tinks.

On your computer (Node.js 22 or newer), the full app at `http://127.0.0.1:7420`, where `/sh` and AI Tinks run:

```sh
npx -y https://tinking.app/tinking.tgz web
```

Or put Tinking into your AI program (claude-code, antigravity or cursor; for codex, windsurf, claude-desktop or gemini-cli it prints the lines to paste into that program's settings), then restart it and say "open Tinking":

```sh
npx -y https://tinking.app/tinking.tgz install claude-code   # or codex, antigravity, cursor, windsurf, claude-desktop, gemini-cli, all
```

Your thoughts are files in `~/.tinking` (or `$TINKING_HOME`), shared by every program you install it into. See [Connect a computer and an AI](https://tinking.app/docs/intelligence/) and the [CLI](https://tinking.app/docs/cli/).

## An example

A thought written as text, the way the docs write their live examples:

```text
--- ballot
/data
| film | mins | votes |
| --- | --- | --- |
| Fantastic Planet | 72 | 5 |
| Stalker | 162 | 7 |
--- tonight
/compute filter mins < 100 | sort -votes | limit 1 | template Showing: {{film}}
---
ballot -> tonight
```

`tonight` shows "Showing: Fantastic Planet", and follows every change to the table.

## For your AI

The MCP server gives an AI tools to read a thought and lay out Tinks, boxes and wires on it (`field_read`, `field_batch`, and the rest; in code and tools a thought is a **field**). It is also an MCP App: hosts that show one draw the canvas in the chat. Everything an agent writes is marked as the agent's; anything that can run waits for a person's Adopt. See [MCP tools](https://tinking.app/docs/mcp/) and [Trust](https://tinking.app/docs/trust/).

## Build from source

```sh
git clone https://github.com/bushibuilds/tinking.git
cd tinking
npm install
npm run build
node bin/tinking.mjs web
```

`npm test` builds and runs the tests. `node scripts/docs.mjs check` runs every example in the docs. [docs/SPEC.md](docs/SPEC.md) describes the card language and the engine.

## Contributing and licence

Issues and pull requests are welcome at [github.com/bushibuilds/tinking](https://github.com/bushibuilds/tinking). Please run `npx tsc --noEmit && npm test` first.

Released under the [MIT License](LICENSE). The packages the program and the app page bundle, with their licences, are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
