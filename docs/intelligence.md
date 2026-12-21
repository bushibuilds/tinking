---
title: Computer and AI
summary: Your AI reading and writing your thoughts, and your computer running their AI and /sh Tinks.
order: 21
section: Reference
aliases: 1-let-your-ai-in-from-anywhere=from-anywhere, 3-everything-on-your-computer=everything-on-your-computer, 2-run-ai-and-sh-tinks-via-your-own-computer=connect-a-computer
---

# Computer and AI

Your AI reading and writing your thoughts, and your computer running their AI and /sh Tinks.

| You want | Use |
| --- | --- |
| an AI to read and write your thoughts at tinking.app | [an AI connection](#from-anywhere) |
| the `/ai` and `/sh` Tinks of your thoughts at tinking.app to run | [the runner](#connect-a-computer) |
| all of it on your computer, no account | [`tinking web`, `tinking mcp`](#everything-on-your-computer) |

Both of the first two need a confirmed e-mail address: "Connecting an AI or a computer needs a confirmed address. Confirm your e-mail (Send again in Settings or the bell)."

## From anywhere

**Settings** → **AI and computers** → **Connect AI** → **From anywhere**: give the connection a name (up to 60 characters), choose **It reaches** (**All my Tinks**, or one thought), enter your password, and press **New connection**. "Copy the token now. It is shown only this once." The page gives ready-to-paste lines for:

- **Any MCP app** (Jan, Claude, Cursor, Cherry Studio): `https://tinking.app/mcp` with `Authorization: Bearer tk_…` (and a ready-to-paste `mcpServers` JSON block).
- **Claude Code** and **Codex**:

```sh
claude mcp add --transport http tinking https://tinking.app/mcp --header "Authorization: Bearer tk_…"

export TINKING_TOKEN=tk_…
codex mcp add tinking --url https://tinking.app/mcp --bearer-token-env-var TINKING_TOKEN
```

Once connected, talk to your AI about your thoughts directly: for example, *"List my Tinks"* or *"Read my thought and brainstorm 3 ideas"*. You don't need to ask it to "connect to MCP"; it already sees Tinking as its tools.

### Use a local model (Ollama + Jan)

You can run a private, free local model on your Mac or PC and connect it to `tinking.app`:

1. Install Ollama and pull a small tool-calling model that fits your RAM (for example, on a 16 GB Mac: `ollama pull nemotron-3.5-bolt:e4b` or `qwen3:8b`).
2. Install an MCP-capable desktop chat app like Jan, add Ollama (`http://localhost:11434/v1`) as a provider, and select your model.
3. In Jan's **Settings → MCP Servers**, add `https://tinking.app/mcp` (Streamable HTTP) with your `Authorization: Bearer tk_…` header from **Connect AI** above (or paste the JSON block from the token page).

### Token rules and limits

- The token is `tk_` and 64 hex characters; only its hash is kept. Only a token works there, never a browser's session.
- **Revoke** ends a connection. A new password, and **Sign out everywhere**, end every connection.
- What it writes is the connection's (`agent:<name>`) and waits for your Adopt where it can run ([Trust](trust.md)). Its Undo takes back only its own last change: "The last change was not yours, so it was not undone. Read the thought, then decide."
- An invitation it makes (`field_invite`) waits for you under **Waiting for you**: "Your AI connection asks to invite @x to edit “…”. Nothing is sent unless you allow it." with **Allow** and **No**. A thought it makes is private.
- The tools are in [MCP](mcp.md).

| Limit | |
| --- | --- |
| connections | 20 an account |
| calls | 120 a minute, each |
| changes | 5,000 a day, each |
| new thoughts | 50 a day, each; none for one that reaches one thought |
| wrong tokens | 10 from one address in 10 minutes, then 10 minutes' wait |

## Connect a computer

Connect your Mac or PC so it can run the `/ai`, `/claude`, and `/sh` Tinks inside your thoughts at `tinking.app` (needs **Node 22**):

```sh
npx -y https://tinking.app/tinking.tgz login
npx -y https://tinking.app/tinking.tgz runner on
```

1. **`login`** signs in once with your `tinking.app` name (or e-mail) and password.
2. **`runner on`** starts the runner on your machine (the local app also has a **Run my cloud Tinks on this computer** switch).
3. When you press **Run** on `tinking.app`, the Tink says **WAITING FOR YES ON** your computer's name. Approve it in your terminal with `tinking runner pending`, then `yes <id>` (`--always` to remember that exact Tink) or `no <id>`.

### Run silently in the background

To keep the runner connected without leaving a terminal window open (after running `login` once):

```sh
nohup npx -y https://tinking.app/tinking.tgz runner on > ~/.tinking/runner.log 2>&1 &
```

On macOS, you can also run it automatically on login with a `LaunchAgent` (`~/Library/LaunchAgents/app.tinking.runner.plist`). Stop it anytime with `tinking runner off` or **Remove** in **Settings → Computers**.

<!-- cli: login -->

<!-- cli: runner -->

- **Safety:** Each approval covers the exact words, `/sh` input, what the Tink sees, and the program/model/effort. Any edit asks again. The runner re-checks that the thought is yours and that the Tink is yours or adopted.
- **Scope:** Runs `/ai`, `/claude`, and `/sh` on your own thoughts (not `/chat`, `/codex`, `/agy`, `session=`, `/data file:`, or thoughts you are only a member of).
- **Limits & status:** Up to 4 runs at once, 10 computers per account. **Settings → Computers** shows a green dot when seen within 2 minutes. End a computer anytime with `tinking runner off`, **Remove** in Settings, a password change, or **Sign out everywhere**.
- **Trust prompts:** **Ask my computer** in a thought's menu asks at most once an hour (10 a day). To run without asking on a server, see [Run a server](server.md#run-without-asking).

## Everything on your computer

- `tinking web` (`--port`, 7420 at first) opens the app at `127.0.0.1`; thoughts live in `~/.tinking`, or `$TINKING_HOME`.
- `tinking mcp`, put into an AI program with [`tinking install`](cli.md#install), gives it the same thoughts. **Connect AI** → **On this computer** has the lines for Claude Code, Codex and Antigravity.
- Every AI Tink and `/sh` runs there, with the program you have installed ([/ai](ai.md)).
