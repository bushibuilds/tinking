---
title: CLI
summary: Every tinking command and flag, from its own help.
order: 23
section: Reference
---

# CLI

Every tinking command and flag, from its own help.

```sh
npx -y https://tinking.app/tinking.tgz --help
npm install -g https://tinking.app/tinking.tgz
```

- Node.js 20 or newer; `tinking runner` needs 22.
- Every command uses one data folder: `--data-dir <dir>` (or `--data_dir`), else `$TINKING_HOME`, else `$TINKING_DATA_DIR`, else `~/.tinking`. The app, the MCP server and your AI tools share it.
- `--version` (`-v`, `version`) prints the version; `--help` (`-h`, `help`) the help. The usage lines below are generated from that help.

## The whole help

<!-- cli-help -->

## mcp

<!-- cli: mcp -->

The MCP server on standard input and output, and the default command: what an AI tool starts. `--harness <name>` says which tool it serves; `--agent-name <label>` signs its writing. For an AI Tink's run Tinking adds `--run-card <field>:<card>`, `--run <id>` and `--saw-command-output`. The tools: [MCP](mcp.md).

## install

<!-- cli: install -->

Puts the MCP server into an AI tool: `node <tinking.mjs> mcp --harness=<target> --data-dir=<folder>`. `--print` writes nothing and prints what it would.

| Target | Does |
| --- | --- |
| `antigravity` (the default) | writes a plugin to `~/.gemini/config/plugins/tinking/` with its own copy of the app; asks a running Antigravity to reload when `ANTIGRAVITY_CSRF_TOKEN` is set |
| `claude-code` | adds `tinking` to `.mcp.json` here, and prints the `claude mcp add` line |
| `cursor` | adds `tinking` to `.cursor/mcp.json` here |
| `codex` | prints a `[mcp_servers.tinking]` block for `~/.codex/config.toml` |
| `windsurf` | prints a block for `~/.codeium/windsurf/mcp_config.json` |
| `claude-desktop` | prints a block for `~/Library/Application Support/Claude/claude_desktop_config.json` |
| `gemini-cli` | prints a block for `~/.gemini/settings.json` |
| `all` | `antigravity`, `claude-code` and `cursor`, and prints the `claude-desktop` block |

It keeps every other server in a file it adds to. A file that is not valid JSON stops it, named, with nothing changed.

## web

<!-- cli: web -->

The whole app at `http://127.0.0.1:7420` (or `--port`), where `/sh` and AI Tinks run.

## run

<!-- cli: run -->

Runs a thought (`--field`, `main` at first) and prints what ran, what waits for Adopt, open asks (`Pending asks`), and AI steps that are ready. It runs `/sh` even on a paused thought. `--adopt-all` adopts and arms everything first. `--target <card id>` runs from one Tink (not in the help).

## open

<!-- cli: open -->

A `.field.json` file or a shared link, as a new thought: everything in it is `imported`, and it starts paused ([Trust](trust.md#thoughts-from-someone-else)). `--port` changes only the address it prints.

## login

<!-- cli: login -->

Signs in to tinking.app and keeps the session in `cloud.json` in the data folder, readable only by you. `--name` gives the name or e-mail; with no terminal the password is read from standard input. `--api <origin>` points elsewhere. `--key` (or `TINKING_KEY`) is the service owner's key.

## publish

<!-- cli: publish -->

Only with the service owner's key; `--shelf` lists it on the Collective too. With an account, a thought is made public in **Who can see this** ([Share](share.md)).

## unpublish

<!-- cli: unpublish -->

## plan

<!-- cli: plan -->

Your plan. Paying is not open: it says "No plan is for sale yet."

## allow

<!-- cli: allow -->

The service owner's: who may sign in while sign-up is closed. `--list`, `--remove <address>`.

## hide

<!-- cli: hide -->

The service owner's: takes a public thought off the Collective; it stays at its address. `--show <address>` puts it back.

## runner

<!-- cli: runner -->

Runs the `/sh` and Claude Code AI Tinks of your thoughts at tinking.app on this computer, after your yes here: [Computer and AI](intelligence.md#connect-a-computer), and without a screen, [Run a server](server.md).

- `on` keeps running until Ctrl-C or `off`; `off` also ends this computer's token. `status`, `pending`, `yes <id> [--always]`, `no <id>`, `log [-n 50]`.
- `pending` shows each waiting Tink's 12-character id, its author, its whole words with hidden characters shown, and for `/sh` its command and input, for an AI Tink its program, model and effort. A trust request from **Ask my computer** waits there too.
- `trust <thought>` or `--all`, `--sh`, `--for <30m|8h|2d>` (at most 30 days), `--yes`, `--off [<thought>]`; alone it lists. Trust is kept in `runner.json` on this computer only.
