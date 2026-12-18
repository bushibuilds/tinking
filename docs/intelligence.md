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

**Settings** → **AI and computers** → **Connect AI** → **From anywhere**: a name (up to 60 characters), **It reaches** (**All my Tinks**, or one thought), your password, **New connection**. "Copy the token now. It is shown only this once." The page then gives the lines with the token in them:

```sh
claude mcp add --transport http tinking https://tinking.app/mcp --header "Authorization: Bearer tk_…"

export TINKING_TOKEN=tk_…
codex mcp add tinking --url https://tinking.app/mcp --bearer-token-env-var TINKING_TOKEN
```

For a Claude custom connector, or any MCP client that sends a header: `https://tinking.app/mcp` with `Authorization: Bearer tk_…`.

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

The runner is the app on your computer, working for your thoughts at tinking.app: it runs their `/sh` Tinks, and their `/ai` and `/claude` Tinks on Claude Code, each after your yes there.

<!-- cli: login -->

<!-- cli: runner -->

- `tinking login` asks your name or e-mail and password; with no terminal, `--name` and the password on standard input. Then `tinking runner on`. It needs Node 22. The app on your computer has the same switch: **Run my cloud Tinks on this computer**.
- A Tink that needs a computer says **NEEDS YOUR COMPUTER** until one is on, then **WAITING FOR YES ON** and its name. `tinking runner pending` lists what waits; `yes <id>` (`--always` for this Tink as written) or `no <id>`. An id may be shortened to 8 characters.
- The yes covers the words, its `/sh` input, what it sees, and the program, model and effort. Any change asks again.
- The runner checks again before each run: the thought is the account's own, the words are yours or adopted, unchanged since Run.
- It does not run `/chat`, `/codex`, `/agy`, a `session=` option, `/data file:`, or thoughts you are only a member of.
- 4 runs at once. 10 computers an account. The menu lists them with a dot: green when seen in the last 2 minutes. `tinking runner off` on the machine ends its token; so do **Remove** under **Settings** → **AI and computers** → **Computers**, a new password and **Sign out everywhere**.
- **Ask my computer** in a thought's menu asks once an hour at most, 10 a day.
- Without asking: [Run a server](server.md#run-without-asking).

## Everything on your computer

- `tinking web` (`--port`, 7420 at first) opens the app at `127.0.0.1`; thoughts live in `~/.tinking`, or `$TINKING_HOME`.
- `tinking mcp`, put into an AI program with [`tinking install`](cli.md#install), gives it the same thoughts. **Connect AI** → **On this computer** has the lines for Claude Code, Codex and Antigravity.
- Every AI Tink and `/sh` runs there, with the program you have installed ([/ai](ai.md)).
