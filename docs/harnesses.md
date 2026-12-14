---
title: Claude Code, Codex and Antigravity
summary: /claude, /codex and /agy run an AI Tink on one program you have installed; this is what each is started with.
order: 33
section: Your AI on Tinking
---

# Claude Code, Codex and Antigravity

`/claude`, `/codex` and `/agy` are `/ai` with the program named. Each starts a program you have installed on your computer, with the Tink's question and what it sees, and lays the answer on the Field as Tinks. Everything on [`/ai` and `/chat`](ai.md) applies: options, follow-ups, sessions, proposals. *(To connect your AI tool directly to your `tinking.app` cloud Fields over HTTP `/mcp` with zero local install, start at [Connect Your Own AI](intelligence.md).)*

```field
--- spec
The parser must accept [all], [box], [wired] and [none]
as one word in the brackets.
--- tests
/codex [model=o3] Write the tests for this rule.
--- review
/claude [effort=high] Read the rule. What could go wrong?
---
spec -context-> tests
spec -context-> review
```

Both AI Tinks are yours and ready to run. They need a computer with Codex and Claude Code installed.

## /claude

<!-- command: claude -->

## /codex

<!-- command: codex -->

## /agy

<!-- command: agy -->

## What must be installed

Tinking looks for the program by name on your `PATH` when the app starts. If you install one while Tinking is running, restart Tinking to use it.

| Command | Program | Shown in the program picker when missing |
| --- | --- | --- |
| `/claude`, `/claude-code` | `claude` (Claude Code) | Claude Code (offline) |
| `/codex`, `/openai-codex` | `codex` (Codex) | Codex (offline) |
| `/agy`, `/antigravity` | `agy` (Antigravity) | Google Antigravity (offline) |

A run with the program missing stops with an error on the Tink, for example `Claude CLI binary ('claude') not found on PATH.` Signing in to the program is up to you: Tinking passes no keys.

The program runs in the folder Tinking was started in, with Tinking's own environment. Tinking puts the folder of the Node.js that runs it and `~/.local/bin` at the front of its `PATH`. For Claude Code it also removes `CLAUDECODE` and `CLAUDE_CODE_ENTRYPOINT`, so a run started from inside a Claude Code session is not taken for a nested one.

## What each program is started with

### Claude Code

```sh
claude -p --output-format json --model <model> --effort <effort> --mcp-config <a Tinking server for this run> --allowedTools <Field tools> --disallowedTools <refused tools> --session-id <id> -- <prompt>
```

- A continued turn has `--resume <id>` in place of `--session-id <id>`.
- With pictures, the prompt goes on standard input instead, as one stream-json message (the text, then each picture with a line saying which Tink it is from): `claude -p --input-format stream-json --output-format stream-json --verbose --model ...`.
- With PDFs, `--add-dir <folder>` gives it a folder that holds only this run's PDF copies, which is removed after the run.
- The answer is the `result` of Claude Code's JSON. Its cost goes on the receipt.

### Codex

```sh
codex exec --model <model> --image <picture> -- <prompt>
```

- A continued turn is `codex exec resume <session id> --model <model> ... -- <prompt>`.
- Each picture is one `--image <file>`.
- The answer is what Codex prints, trimmed. Codex reports no cost.

### Antigravity

```sh
agy chat --model <model> --effort <effort> -- <prompt>
```

- A continued turn adds `--conversation <session id>`.
- The answer is what Antigravity prints, trimmed. It reports no cost.

When a program exits with an error, the Tink shows ERROR with what it printed on standard error (or standard output), or `codex exited with code 1`.

## Models and effort

`model=` must be one of the ids below, exactly; `effort=` one the model accepts. Anything else stops the Tink before the program starts, with the list of valid values.

| Program | `model=` | `effort=` | Default |
| --- | --- | --- | --- |
| Claude Code | `haiku`, `sonnet`, `opus`, `fable` | `low`, `medium`, `high`, `xhigh`, `max` | `sonnet`, `medium` |
| Codex | `o4-mini`, `o3`, `codex-mini` | `low`, `medium`, `high` | `o4-mini`, `medium` |
| Antigravity | `gemini-4-neon` | `low`, `medium`, `high`, `xhigh` | `gemini-4-neon`, `medium` |
| | `gemini-4-carbon` | `low`, `medium`, `high` | |
| | `gemini-4-hydrogen` | `low`, `medium`, `high`, `xhigh` | |
| | `claude-sonnet-5-5` | `low`, `medium`, `high` | |
| | `claude-opus-5-5` | `low`, `medium`, `high` | |

Codex checks `effort=` against its list, but Tinking does not pass an effort to `codex exec`: Codex uses its own setting.

```field error
--- quick
/claude [model=gpt-4] Sum up the meeting notes.
```

This Tink stops with ERROR: `Unknown model 'gpt-4' for harness 'claude'. Valid models: haiku, sonnet, opus, fable.` The check comes before anything starts, so nothing is spent. Change the model to `haiku` and the error goes.

## Pictures and PDFs

Pictures and PDFs on the Tinks the AI sees go with the prompt where the program can take them:

| Program | Pictures | PDFs |
| --- | --- | --- |
| Claude Code | shown (PNG, JPEG, GIF, WebP) | read from the run's own folder |
| Codex | shown, with `--image` | named only |
| Antigravity | named only | named only |

A run takes at most 8 pictures (5 MB in all, under 3.75 MB and 8,000 pixels a side each) and 4 PDFs. The prompt says what was attached, what was left out and why. A picture on a Tink you did not write is labelled as data. [What the AI sees](ai-sees.md) has the details.

## Field tools

| Program | How a run reaches the Field |
| --- | --- |
| Claude Code | a Tinking server started for this run only (named `tinking-run`), with the Field tools listed on [/ai and /chat](ai.md#what-the-ai-can-do-on-the-field), plus `WebSearch` and `WebFetch` |
| Codex | the Tinking server you installed in Codex, if any |
| Antigravity | the Tinking server you installed in Antigravity, if any |

A Claude Code run is refused every tool of a server named `tinking` (your own, if you installed one), so it reaches the Field only through its run's server, which knows which Tink is running and what it may see. When the prompt holds anything you did not write, the run also loses `field_add_link`, `field_attach_file`, `WebFetch` and `WebSearch`; the Tink says so once. See [Trust](trust.md).

Codex and Antigravity runs get no tools from Tinking. Whatever tools they have come from their own settings.

## tinking install

`tinking install` puts Tinking's MCP server into a program, so you can work on your Fields from inside it, and so Codex and Antigravity runs can reach the Field. Claude Code runs started by a Tink do not need it.

```sh
tinking install claude-code
tinking install antigravity --print
tinking install codex --data-dir ~/.tinking
```

Every target installs the same server: `node <path to tinking.mjs> mcp --harness=<target> --data-dir=<data folder>`. The data folder is `--data-dir`, else `$TINKING_HOME`, else `$TINKING_DATA_DIR`, else `~/.tinking`. `--print` prints what would be written and writes nothing. With no target, the target is `antigravity`.

| Target | What it does |
| --- | --- |
| `antigravity` | writes a plugin to `~/.gemini/config/plugins/tinking/`: `plugin.json`, `mcp_config.json`, the skill `skills/tinking/SKILL.md`, `rules/AGENTS.md`, and copies of the logo, `dist/canvas.html` and `bin/tinking.mjs`, so the plugin runs on its own. If `ANTIGRAVITY_CSRF_TOKEN` is set, it asks a running Antigravity to reload its MCP servers. |
| `claude-code` | adds a `tinking` server to `.mcp.json` in the current folder, keeping the other servers there; prints the `claude mcp add` line that does the same |
| `cursor` | adds a `tinking` server to `.cursor/mcp.json` in the current folder |
| `codex` | prints a `[mcp_servers.tinking]` block for `~/.codex/config.toml`; writes nothing |
| `windsurf` | prints a JSON block for `~/.codeium/windsurf/mcp_config.json`; writes nothing |
| `claude-desktop` | prints a JSON block for `~/Library/Application Support/Claude/claude_desktop_config.json`; writes nothing |
| `gemini-cli` | prints a JSON block for `~/.gemini/settings.json`; writes nothing |
| `all` | `antigravity`, `claude-code` and `cursor` as above, and prints the `claude-desktop` block |

`agy` is not a target: use `antigravity`. Cursor, Windsurf, Claude Desktop and Gemini CLI have no slash command of their own on the Field; once installed, they work on it through the MCP server like any agent.

For the Codex target, `--print` changes nothing: it prints this, which you paste into `~/.codex/config.toml`:

```text
[mcp_servers.tinking]
command = "node"
args = ["<path to tinking.mjs>", "mcp", "--harness=codex", "--data-dir=<data folder>"]
```
