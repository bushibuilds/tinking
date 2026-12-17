---
title: CLI
summary: Every tinking command and flag, from the CLI's own help.
order: 52
section: Reference
kind: reference
---

# CLI

The `tinking` command starts the MCP server and the app on your computer, and talks to your account at tinking.app. It needs Node.js 20 or newer. Without installing anything, run it with `npx`:

```sh
npx -y https://tinking.app/tinking.tgz --help
```

The usage lines on this page are generated from that help, so they match the release.

## The whole help

<!-- cli-help -->

`tinking --version` (or `-v`, or `tinking version`) prints the version. `tinking --help` (or `-h`, or `tinking help`) prints the help above.

## Where your thoughts live

Every command reads and writes one data folder: `--data-dir <dir>` if you give it, else `$TINKING_HOME`, else `~/.tinking`. Your AI tools and `tinking web` share that folder, so they all see the same thoughts at once.

## mcp

<!-- cli: mcp -->

The MCP server on standard input and output. This is what an AI tool starts; you rarely run it yourself. `--harness <name>` says which tool it serves and `--agent-name <label>` how its writing is signed on the thought. Tinking starts it itself with three more flags for a run of an AI Tink: `--run-card <field>:<card>` (the run may work only on that thought, as that Tink sees it), `--run <id>` (the run it serves) and `--saw-command-output` (what it writes is marked as made from a command's output). See [For AI agents](mcp.md).

## install

<!-- cli: install -->

Adds the MCP server to an AI tool's settings. `--print` prints what it would add and writes nothing.

## web

<!-- cli: web -->

Starts the full app on your computer, at `http://127.0.0.1:7420` unless you give `--port`. Here `/sh` and AI Tinks can run.

## demo

<!-- cli: demo -->

Puts the showcase thought into `--field` (default `main`).

## run

<!-- cli: run -->

Runs a thought from the terminal and prints what happened: what ran, what is blocked waiting for Adopt, open asks, and AI steps that are ready. `--target <card id>` runs from one Tink. `--adopt-all` adopts every proposal first: use it only on a thought whose every Tink you have read.

## open

<!-- cli: open -->

Imports a `.field.json` file or a shared link as a new thought. Everything it brings arrives as a proposal ([Trust](trust.md)).

## login

<!-- cli: login -->

Signs in to your account at tinking.app ([Accounts and the service](cloud.md)). `--name` gives the name, so only the password is asked. `--api <origin>` points at another server (for testing). `--key` (or `TINKING_KEY`) is the owner key, for the person who runs the service.

## publish

<!-- cli: publish -->

Publishing needs the service's owner key for now; with an account, make a thought public from **Who can see this** ([Share and work together](share.md)). `--shelf` asks for it to be listed in the Collective too.

## unpublish

<!-- cli: unpublish -->

## plan

<!-- cli: plan -->

`--print` prints the address of the [Tinking Plus](plus.md) checkout or billing page instead of opening it.

## allow

<!-- cli: allow -->

For the person who runs the service: who may sign up while sign-up is closed. Sign-up at tinking.app is open, so it is not used there. `--list` shows the list and `--remove <address>` takes one off.

## hide

<!-- cli: hide -->

Takes a public thought off the Collective; it stays public at its address. `--show <address>` puts it back. Only the owner key can do it, and any secret in the address is never sent.

## runner

<!-- cli: runner -->

Runs the `/ai`, `/claude` and `/sh` Tinks of your [thoughts on tinking.app](cloud.md) on this computer, after your yes here (`/chat`, `/codex` and `/agy` Tinks run only in the local app for now). `tinking runner on` turns it on and keeps it running in that terminal until Ctrl-C (`tinking web` runs it too while the switch is on). `off` turns it off and ends this computer's runner token. `pending` lists the Tinks waiting for your yes, each with a 12-character id, who the thought says wrote it, its whole text with every hidden character shown, and: for `/sh`, the exact command and any input it reads; for an AI Tink, the program, model and effort it runs with. `yes <id>` runs it once (any part of the id of 8 or more characters that only one Tink has will do); `--always` says yes to that Tink for as long as its text, and for `/sh` its input, stay exactly as they are, at most once every 2 seconds and 120 times an hour. `no <id>` refuses it.

`trust <field>` lets this computer run that thought's AI Tinks without asking; `--sh` adds its `/sh` commands; `--all` (in place of a thought) covers every thought of your account; `--for 8h` ends it after that long (`30m`, `8h`, `2d`, at most 30 days). The thought is its address (`<handle>/<field id>`) or its link, and must be your own. Before anything changes it prints "Anyone who gets into your tinking.app account will be able to run AI Tinks [and commands] on this computer without asking." and waits for you to type `yes`; `--yes` skips the question, for scripts and servers. `trust` alone lists what is trusted and until when; `trust --off <field>` takes one back, `trust --off` takes all of it back. Trust is kept only in `runner.json` on this computer; nothing at tinking.app can give or widen it. `log [-n 50]` lists what ran here: when, which thought and Tink, and whether by a yes or by trust. See [Run thoughts on tinking.app on your computer](cloud.md#run-your-thoughts-on-your-computer).
