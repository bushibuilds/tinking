---
title: Connect a computer and an AI
summary: Bring the AI you already use. Let it read and write your thoughts, and let your own computer run the AI and /sh Tinks, on your terms.
order: 30
headline: You already have an AI you talk to. Bring it.
section: With your AI
kind: story
becomes: the one who brings their own AI
says: My AI, my rules.
face: balcony
short: Your AI, your computer, your rules.
---

# Connect a computer and an AI

It can sit at the table, read what you put down and add to it. It does not get to run anything you have not read.

```field balcony
# A north-facing balcony
backdrop sage
--- anchor (typewriter, size 36, ink #1f3d2b, w 360, at 0 0)
A north-facing balcony, and too much hope
--- fern (w 230, at 1 0, nudge 20 0)
https://tinking.app/docs/art/b-fern.svg
--- have (w 300, at 0 1)
Already out there: a fern that sulks, and a cactus thriving out of spite.
--- light (w 300, at 1 1)
Sun: two hours, late afternoon, and only in June.
--- herbs (w 320, at 0 2)
/ai Which three herbs would put up with this, and why?
---
box The balcony: have, light, herbs
```

The `/ai` sits in a box, so it reads the two Tinks beside it and nothing else: its chip says **Sees this box (2 Tinks)**. Move a Tink out of the box and the chip counts one fewer. On your computer it would answer as Tinks of its own, laid beside the question; here it shows **Connect AI**, because a web page has no AI in it.

> Your AI sits at the table; you keep the keys.

Tinking sells no AI. The AI is yours, on your subscription or your key, and it works on your thoughts as a guest: whatever it writes that could run waits for your **Adopt** ([Trust](trust.md)).

## Three ways in

| You want | Use |
| --- | --- |
| your AI to read and write your thoughts at tinking.app, from anywhere | [1. Let your AI in, from anywhere](#1-let-your-ai-in-from-anywhere) |
| the `/ai` and `/sh` Tinks of your thoughts at tinking.app to run, on a computer of yours | [2. Run AI and /sh Tinks via your own computer](#2-run-ai-and-sh-tinks-via-your-own-computer) |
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

## 2. Run AI and /sh Tinks via your own computer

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

It opens at `http://127.0.0.1:7420`. [Claude Code, Codex and Antigravity](harnesses.md) and the [CLI](cli.md) have the details.

## Where to next

What it reads, and what it is never shown: [What an AI sees](ai-sees.md). How to ask it something on the thought: [/ai and /chat](ai.md).

Next: [/ai and /chat](ai.md).
