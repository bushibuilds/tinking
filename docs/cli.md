---
title: CLI
summary: Every tinking command and flag, from the CLI's own help.
order: 52
section: Reference
kind: reference
short: Every command, every flag.
---

# CLI

The `tinking` command starts the MCP server and the app on your computer, and talks to your account at tinking.app. It needs Node.js 20 or newer; `tinking runner` needs 22 or newer. To use it without installing anything, run it with `npx`:

```sh
npx -y https://tinking.app/tinking.tgz --help
```

Or install it once, and type `tinking`:

```sh
npm install -g https://tinking.app/tinking.tgz
```

The usage lines on this page are generated from that help, so they match the release.

## The whole help

<!-- cli-help -->

`tinking --version` (or `-v`, or `tinking version`) prints the version. `tinking --help` (or `-h`, or `tinking help`) prints the help above.

## Where your thoughts live

Every command reads and writes one data folder: `--data-dir <dir>` (or `--data_dir`) if you give it, else `$TINKING_HOME`, else `$TINKING_DATA_DIR`, else `~/.tinking`. Your AI tools and `tinking web` share that folder, so they all see the same thoughts at once.

## mcp

<!-- cli: mcp -->

The MCP server on standard input and output. This is what an AI tool starts; you rarely run it yourself. `--harness <name>` says which tool it serves, and `--agent-name <label>` how its writing is signed on the thought. Tinking starts it itself with three more flags for the run of an AI Tink: `--run-card <field>:<card>` (the run may work only on that thought, as that Tink sees it), `--run <id>` (the run it serves) and `--saw-command-output` (what it writes is marked as made from a command's output). See [MCP tools](mcp.md).

## install

<!-- cli: install -->

Puts the MCP server into an AI tool. `antigravity` (the default), `claude-code` and `cursor` write files; `codex`, `windsurf`, `claude-desktop` and `gemini-cli` print a block to paste and write nothing; `all` writes the first three and prints the `claude-desktop` block. `--print` prints what it would add and writes nothing. Every target, file by file: [tinking install](harnesses.md#tinking-install).

## web

<!-- cli: web -->

Starts the whole app on your computer, at `http://127.0.0.1:7420` unless you give `--port`. Here `/sh` and AI Tinks can run.

## demo

<!-- cli: demo -->

Puts the showcase thought into `--field` (default `main`).

## run

<!-- cli: run -->

Runs a thought from the terminal and prints what happened: what ran, what is blocked waiting for Adopt, open asks (`Pending asks (n):`), and AI steps that are ready. `--target <card id>` runs from one Tink (it works, though the help does not list it). It runs `/sh` Tinks even on a thought whose automatic runs are paused: you typed it.

`--adopt-all` adopts every proposal and arms every wire first. Use it only on a thought whose every Tink you have read.

## open

<!-- cli: open -->

Imports a `.field.json` file or a shared link as a new thought. Everything it brings is authored `imported`, so whatever can run waits for your Adopt, and the new thought starts with automatic runs paused ([Trust](trust.md#thoughts-from-someone-else)). `--port` changes only the address it prints.

## login

<!-- cli: login -->

Signs in to your account at tinking.app, and keeps the session in `cloud.json` in your data folder, readable only by you ([Accounts and the service](cloud.md)). `--name` gives the name or e-mail address, so only the password is asked. `--api <origin>` points at another server, for testing. `--key` (or `TINKING_KEY`) is the owner key, for the person who runs the service.

## publish

<!-- cli: publish -->

Publishing from the terminal needs the service's owner key for now. With an account, make a thought public from **Who can see this** ([Share and work together](share.md)). `--shelf` asks for it to be listed in the Collective too.

## unpublish

<!-- cli: unpublish -->

## plan

<!-- cli: plan -->

Shows the [Tinking Plus](plus.md) plans and yours. `monthly` or `yearly` opens the checkout for that plan; `manage` opens the billing page. `--print` prints the address instead of opening it.

## allow

<!-- cli: allow -->

For the person who runs the service: who may sign up while sign-up is closed. Sign-up at tinking.app is open, so it is not used there. `--list` shows the list, and `--remove <address>` takes one off.

## hide

<!-- cli: hide -->

Takes a public thought off the Collective; it stays public at its address. `--show <address>` puts it back. Only the owner key can do it, and any secret in the address is never sent.

## runner

<!-- cli: runner -->

Runs the `/ai`, `/claude` and `/sh` Tinks of your [thoughts at tinking.app](cloud.md#run-your-thoughts-on-your-computer) on this computer, after your yes here. An AI Tink runs on Claude Code only; `/chat`, `/codex`, `/agy`, a Tink with a `session=` option and `/data file:` run only in the local app for now. It needs Node.js 22 or newer.

| Command | What it does |
| --- | --- |
| `tinking runner on` | turns the switch on and keeps the runner going in this terminal until Ctrl-C, a stop signal, or the switch going off. If a runner already runs on this computer, it only turns the switch on. `tinking web` runs it too while the switch is on |
| `tinking runner off` | turns it off, and ends this computer's runner token |
| `tinking runner status` | whether the switch is on, whether a process runs it now, and what waits |
| `tinking runner pending` | the Tinks waiting for your yes |
| `tinking runner yes <id>` | runs that Tink once |
| `tinking runner yes <id> --always` | says yes to that Tink for as long as it stays exactly as it is |
| `tinking runner no <id>` | refuses it; the Tink says so on the page |
| `tinking runner trust …` | runs without asking (below) |
| `tinking runner log [-n 50]` | what ran here: when, which thought and Tink, and how it was allowed: by a yes, by an always-yes, or without asking (trust) |

**pending** lists each waiting Tink with a 12-character id, who the thought says wrote it, its whole text with every hidden character shown (`\x..`, `\u{..}`), and: for `/sh`, the exact command and the input it reads (the first 2,000 characters); for an AI Tink, the program, model and effort. A request to trust a thought, sent from a phone with **Ask my computer**, waits here too; answer it with `tinking runner trust …` or `no <id>` (`yes` is refused for it).

**yes** takes the id, or its start: 8 or more of its characters. **--always** holds while the thought, the Tink, its kind and its text stay the same, and, for `/sh`, its input; for an AI Tink, also what it sees and its program, model and effort. Any change needs a new yes.

Every run that goes without a fresh yes, by `--always` or by trust, is paced: one Tink at most once every 2 seconds and 120 times an hour. Runs by trust are also held to 600 an hour on this computer.

**trust** `<field>` lets this computer run that thought's AI Tinks without asking; `--sh` adds its `/sh` commands; `--all` (in place of a thought) covers every thought of your account; `--for 8h` ends it after that long (`30m`, `8h`, `2d`, at most 30 days). The thought is its address (`<handle>/<field id>`) or its link, and must be your own. Before anything changes it prints "Anyone who gets into your tinking.app account will be able to run AI Tinks on this computer without asking." (with "and commands" when `--sh` is given) and waits for you to type `yes`; `--yes` skips the question, for scripts and servers.

`tinking runner trust` alone lists what is trusted and until when. `--off <field>` takes one thought back (it does not undo `--all`, and says so); `--off` alone takes all of it back. Trust is kept only in `runner.json` on this computer; nothing at tinking.app can give or widen it.

A run after a yes treats everything else on the thought as untrusted, so its link, file and web tools are withheld; a run by trust does not. [Run a server](server.md) puts it all together for a machine with no screen.
