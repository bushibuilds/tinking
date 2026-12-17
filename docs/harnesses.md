---
title: Claude Code, Codex and Antigravity
summary: Your tools talk to your thoughts. /claude, /codex and /agy run an AI Tink on one program you have installed; this is exactly what each is started with, and how to put Tinking into them.
order: 33
headline: Keep your tools. Point them at the thought.
section: With your AI
kind: story
becomes: the one who builds
says: My tools talk to my thoughts.
face: three-narrators
short: The programs, the flags, the models.
---

# Claude Code, Codex and Antigravity

Name one on the first line of a Tink and that is the one that answers.

```field three-narrators
# One bedtime story, three narrators
backdrop #10162f
--- anchor (serif, size 36, ink #f4c542, w 330, at 0 0)
One bedtime story, three narrators
--- claude (w 300, at 1 0)
/claude [effort=high] Tell the first page. Slowly, for someone half asleep.
--- premise (typewriter, size 16, ink white, w 300, at 0 1)
A lighthouse keeper's cat is afraid of the dark. The lighthouse finds out.
--- codex (w 300, at 1 1)
/codex Tell the first page as a list of things the cat can hear.
--- agy (w 300, at 1 2)
/agy Tell the first page from the lighthouse's side.
---
premise -context-> claude
premise -context-> codex
premise -context-> agy
draw amber: star by anchor
```

Same premise, three programs, three first pages. The premise is yours, and so is the order you read them in. On a computer with all three installed, each lays its page beside its question; here they show **Connect AI**.

> Name the tool on the first line; it answers in its own voice.

`/claude`, `/codex` and `/agy` are [`/ai`](ai.md) with the program named. Each starts a program you have installed on your computer, with the Tink's question and what it sees, and lays the answer on the thought as Tinks. Everything on [/ai and /chat](ai.md) applies: options, follow-ups, sessions, proposals. To let one of these programs work on your thoughts at tinking.app instead, see [Connect a computer and an AI](intelligence.md).

## /claude

<!-- command: claude -->

## /codex

<!-- command: codex -->

## /agy

<!-- command: agy -->

## What must be installed

Tinking looks for each program by name on its `PATH` when it starts, and remembers what it found. If you install one while Tinking is running, restart Tinking.

| Command | Program | In the program picker when missing |
| --- | --- | --- |
| `/claude`, `/claude-code` | `claude` (Claude Code) | Claude Code (offline) |
| `/codex`, `/openai-codex` | `codex` (Codex) | Codex (offline) |
| `/agy`, `/antigravity` | `agy` (Antigravity) | Google Antigravity (offline) |

A run with the program missing stops with an error on the Tink, such as `Claude CLI binary ('claude') not found on PATH.` Signing in to the program is up to you: Tinking passes no keys.

The program runs in the folder Tinking was started in, with Tinking's own environment. Tinking adds the folder of the Node.js that runs it and `~/.local/bin` to the front of the program's `PATH`, unless they are on it already. That is for the program's own use: the search for `claude`, `codex` and `agy` uses Tinking's `PATH` as it was, so a program that lives only in `~/.local/bin` is not found. For Claude Code it also removes `CLAUDECODE` and `CLAUDE_CODE_ENTRYPOINT`, so a run started from inside a Claude Code session is not taken for a nested one.

## What each program is started with

### Claude Code

```sh
claude -p --output-format json --model <model> --effort <effort> --mcp-config <a Tinking server for this run> --allowedTools <Tinking tools> --disallowedTools <refused tools> --session-id <id> -- <prompt>
```

- A continued turn has `--resume <id>` in place of `--session-id <id>`.
- With pictures, the prompt goes on standard input instead, as one stream-json message (the text, then each picture with a line saying which Tink it is from): `claude -p --input-format stream-json --output-format stream-json --verbose --model ...`.
- With PDFs, `--add-dir <folder>` gives it a folder holding only this run's PDF copies, removed after the run.
- When no `tinking.mjs` of this build can be found, `--mcp-config` is left out, and the run has no Tinking tools.
- The answer is the `result` of Claude Code's JSON, and its cost goes on the receipt. An error is that `result`, else what it printed on standard error, else on standard output, else `claude exited with code N`; a reply marked as an error counts even with exit code 0. With pictures and no result line, the error is `Claude Code ended without a result: …`.

### Codex

```sh
codex exec --model <model> --image <picture> -- <prompt>
```

- A continued turn is `codex exec resume <session id> --model <model> ... -- <prompt>`. Tinking gives the session its own id from the first turn.
- Each picture is one `--image <file>`.
- The answer is what Codex prints, trimmed. Codex reports no cost.

### Antigravity

```sh
agy chat --model <model> --effort <effort> -- <prompt>
```

- A continued turn adds `--conversation <session id>`, an id Tinking gives it.
- The answer is what Antigravity prints, trimmed. It reports no cost.

When Codex or Antigravity exits with an error, the Tink shows **ERROR** with what it printed on standard error (or standard output), or `codex exited with code 1` / `agy exited with code 1`. Tinking keeps at most 4 MB of what a program prints.

## Models and effort

`model=` must be one of these ids, exactly, case included; `effort=` one the model accepts. Anything else stops the Tink before the program starts, with the list of what is valid.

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
# A narrator who does not exist
--- quick
/codex [model=gpt-9] Tell it in one sentence.
```

This Tink stops with **ERROR**: `Unknown model 'gpt-9' for harness 'codex'. Valid models: o4-mini, o3, codex-mini.` The check comes before anything starts, so nothing is spent. Change the model to `o3` and the error goes.

## Pictures and PDFs

Claude Code is shown pictures (PNG, JPEG, GIF, WebP) and reads PDFs from the run's own folder; Codex is shown pictures with `--image` and told of PDFs by name; Antigravity is told of both by name. The limits and the labels are in [What an AI sees](ai-sees.md#pictures-and-pdfs).

## Tinking tools

| Program | How a run reaches the thought |
| --- | --- |
| Claude Code | a Tinking server started for this run only (named `tinking-run`), with the Tinking tools listed on [/ai and /chat](ai.md#what-the-ai-can-do-on-the-thought), plus `WebSearch` and `WebFetch` |
| Codex | the Tinking server you installed in Codex, if any |
| Antigravity | the Tinking server you installed in Antigravity, if any |

A Claude Code run is refused every tool of a server named `tinking` (your own, if you installed one), so it reaches the thought only through its run's server, which knows which Tink is running and what it may see. When the prompt holds anything you did not write, the run also loses `field_add_link`, `field_attach_file`, `WebFetch` and `WebSearch`; the Tink says so once. See [Trust](trust.md).

Codex and Antigravity runs get no tools from Tinking. Whatever tools they have come from their own settings, and their prompt still tells them they can reach the thought through the Tinking tools, which is true only once you installed them.

## tinking install

`tinking install` puts Tinking's MCP server into a program, so you can work on your thoughts from inside it, and so Codex and Antigravity runs can reach the thought. Claude Code runs started by a Tink do not need it.

```sh
tinking install claude-code
tinking install antigravity --print
tinking install codex --data-dir ~/.tinking
```

Each target installs the server `node <path to tinking.mjs> mcp --harness=<target> --data-dir=<data folder>`; Antigravity's points at its own copy, `${PLUGIN_ROOT}/bin/tinking.mjs`, and sets `TINKING_APP_HTML` to its copy of the app. The data folder is `--data-dir`, else `$TINKING_HOME`, else `$TINKING_DATA_DIR`, else `~/.tinking`. `--print` prints what would be written and writes nothing (for Antigravity, its `plugin.json` and `mcp_config.json`). With no target, the target is `antigravity`.

| Target | What it does |
| --- | --- |
| `antigravity` | writes a plugin to `~/.gemini/config/plugins/tinking/`: `plugin.json`, `mcp_config.json`, the skill `skills/tinking/SKILL.md`, `rules/AGENTS.md`, and copies of the logo, `dist/canvas.html` and `bin/tinking.mjs`, so the plugin runs on its own. It removes an old `fieldwork` plugin folder. If `ANTIGRAVITY_CSRF_TOKEN` is set, it asks a running Antigravity to reload its MCP servers |
| `claude-code` | adds a `tinking` server to `.mcp.json` in the current folder, keeping the other servers there; prints the `claude mcp add` line that does the same |
| `cursor` | adds a `tinking` server to `.cursor/mcp.json` in the current folder |
| `codex` | prints a `[mcp_servers.tinking]` block for `~/.codex/config.toml`; writes nothing |
| `windsurf` | prints a JSON block for `~/.codeium/windsurf/mcp_config.json`; writes nothing |
| `claude-desktop` | prints a JSON block for `~/Library/Application Support/Claude/claude_desktop_config.json`; writes nothing |
| `gemini-cli` | prints a JSON block for `~/.gemini/settings.json`; writes nothing |
| `all` | `antigravity`, `claude-code` and `cursor` as above, and prints the `claude-desktop` block |

When it adds to `.mcp.json` or `.cursor/mcp.json`, it keeps every other server, and drops an old `fieldwork` entry. If the file is not valid JSON, install stops, says which file it is, and changes nothing: fix the file and run it again.

`agy` is not a target: use `antigravity`. Cursor, Windsurf, Claude Desktop and Gemini CLI have no slash command of their own on the thought; once installed, they work on it through the MCP server like any agent.

For Codex, it prints this, to paste into `~/.codex/config.toml`:

```text
[mcp_servers.tinking]
command = "node"
args = ["<path to tinking.mjs>", "mcp", "--harness=codex", "--data-dir=<data folder>"]
```

Next: [Trust](trust.md), or the [MCP tools](mcp.md) these programs are given.
