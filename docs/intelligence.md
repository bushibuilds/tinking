---
title: Connect a computer
summary: Your AI on your thoughts, and your computer running their AI and /sh Tinks.
order: 21
section: Reference
aliases: 2-run-ai-and-sh-tinks-via-your-own-computer=connect-a-computer
---

# Connect a computer

Your AI on your thoughts, and your computer running their AI and /sh Tinks.


Tinking sells no AI. The AI is yours, on your subscription or your key, and it works on your thoughts as a guest: whatever it writes that could run waits for your **Adopt** ([Trust](trust.md)).

## Three ways in

| You want | Use |
| --- | --- |
| your AI to read and write your thoughts at tinking.app, from anywhere | [1. Let your AI in, from anywhere](#1-let-your-ai-in-from-anywhere) |
| the `/ai` and `/sh` Tinks of your thoughts at tinking.app to run, on a computer of yours | [Connect a computer](#connect-a-computer) |
| Tinking and your AI on your computer, no account at all | [3. Everything on your computer](#3-everything-on-your-computer) |

**Connect AI** in the menu (also **Settings** → **AI and computers**) has the lines for the first and the third. The second starts in a terminal.

The tools your AI is given call a thought a **field**: `field_read`, `field_put_card`, and the rest. The [MCP reference](mcp.md) lists them.

## 1. Let your AI in, from anywhere

An AI connection gives one AI program a token for your thoughts at tinking.app, over MCP at `https://tinking.app/mcp`.

1. Open **Connect AI**. Under **From anywhere**, give the connection a name, such as "Claude Code on laptop".
2. Under **It reaches**, choose **All my Tinks**, or one thought.
3. Press **New connection**. "Copy the token now. It is shown only this once."

The next page gives the token, and the line for your program with the token already in it:

```sh
# Claude Code
claude mcp add --transport http tinking https://tinking.app/mcp --header "Authorization: Bearer tk_…"

# Codex
export TINKING_TOKEN=tk_…
codex mcp add tinking --url https://tinking.app/mcp --bearer-token-env-var TINKING_TOKEN
```

For **A Claude custom connector**, it gives the address and the header: `https://tinking.app/mcp` and `Authorization: Bearer tk_…`. Any other MCP client that can send a header connects the same way.

Then ask it something: "List my Tinking thoughts", or "Read my balcony thought and put two ideas beside the anchor". The open thought shows its Tinks as they land.

Each connection is listed under **From anywhere** with when it was made and last used, and **Revoke** ends it at once. Changing your password ends them all.

| Limit | |
| --- | --- |
| Connections | 20 an account |
| Calls | 120 a minute, each connection |
| Changes | 5,000 a day, each connection |
| New thoughts | 50 a day, each connection; none for a connection that reaches one thought |

At tinking.app itself only notes, tables, `/compute`, `?` and `/ask` run. A Tink that needs a computer waits for one: that is the next part.

## Connect a computer

### Connect a computer

The `/ai`, `/claude` and `/sh` Tinks of your thoughts at tinking.app run on a computer of yours, where your AI program is already signed in. Install Tinking, sign in, and turn the runner on:

```sh
npm install -g https://tinking.app/tinking.tgz
```

<!-- cli: login -->

<!-- cli: runner -->

The runner needs Node.js 22 or newer (it uses Node's own WebSocket). In the app on your computer (`tinking web`) the same switch is **Run my cloud Tinks on this computer**.

Your computer connects out to tinking.app. Nothing connects in, and no key of your AI program leaves it. A thought's menu then says **Runs on** and the computer's name, and **Computers** in the menu lists it, with a green dot while it is online.

Before it runs anything, your computer checks three things itself:

1. The thought is your own, not one you only edit with someone.
2. You wrote the Tink, or adopted its exact words.
3. You said yes to it on this computer: one at a time, with `tinking runner pending` and `tinking runner yes <id>`, or for a whole thought, with `tinking runner trust`.

```sh
tinking runner trust <handle>/<field-id>          # that thought's AI Tinks
tinking runner trust <handle>/<field-id> --sh     # and its /sh commands
tinking runner trust --all --for 8h               # every thought of yours, for 8 hours
```

The yes lives only on that computer, in `runner.json`; nothing at tinking.app can give it or widen it. Until it is given, the Tink shows **WAITING FOR YES ON** and the computer's name.

From a phone: while a computer is connected, tap the **Runs on** line in a thought's menu and choose **Ask my computer**. That asks your computer to trust the thought; you answer on the computer. Without a computer connected the line says "Needs your computer". A trusted thought's line says it runs without asking.

To take a lost computer off, press **Remove** beside it under **Settings** → **AI and computers** → **Computers**.

Through the runner, an AI Tink runs on Claude Code only. `/chat`, `/codex`, `/agy`, an AI Tink with a `session=` option, and `/data file:` run in the app on your computer, not through the runner yet. For a machine with no screen, see [Run a server](server.md); every rule is in [Accounts and the service](cloud.md#run-your-thoughts-on-your-computer).

## 3. Everything on your computer

Tinking is open source and runs on your computer with Node.js 20 or newer. Your thoughts are files in `~/.tinking`, and there `/sh` and AI Tinks run, with no account. To put Tinking into your AI program (the same lines are under **Connect AI** → **On this computer**):

```sh
npx -y https://tinking.app/tinking.tgz install claude-code
npx -y https://tinking.app/tinking.tgz install codex
npx -y https://tinking.app/tinking.tgz install antigravity
```

Restart the program, then say: open Tinking. To open the whole app in your browser instead:

```sh
npx -y https://tinking.app/tinking.tgz web
```

It opens at `http://127.0.0.1:7420`. [Claude Code, Codex and Antigravity](ai.md) and the [CLI](cli.md) have the details.

## Where to next

What it reads, and what it is never shown: [What an AI sees](ai.md#what-it-reads). How to ask it something on the thought: [/ai and /chat](ai.md).
