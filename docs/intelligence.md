---
title: Connect a computer and an AI
summary: Let Claude Code, Codex or another AI work on your thoughts, and let your own computer run the /ai and /sh Tinks of your thoughts at tinking.app.
order: 30
section: With your AI
---

# Connect a computer and an AI

Tinking sells no AI. You bring the AI you already use, and it works on your thoughts as a guest: whatever it writes that could run waits for your **Adopt** ([Trust](trust.md)). There are three ways to connect, and **Connect AI** in the menu (or **Settings** → **AI and computers**) has the lines for each.

| You want | Use |
| --- | --- |
| Your AI to read and write your thoughts at tinking.app, from anywhere | [An AI connection](#an-ai-connection) |
| Tinking and your AI on your computer, no account needed | [Tinking on your computer](#tinking-on-your-computer) |
| The `/ai` and `/sh` Tinks of your thoughts at tinking.app to run | [Connect a computer](#connect-a-computer) |

The tools your AI is given call a thought a **field**: `field_read`, `field_put_card`, and so on. The [MCP reference](mcp.md) lists them.

## An AI connection

An AI connection gives one AI program a token for your thoughts at tinking.app, over MCP at `https://tinking.app/mcp`.

1. Open **Connect AI**. Under **From anywhere**, name the connection (for example "Claude Code on laptop").
2. Under **It reaches**, choose **All my Tinks** or one thought.
3. Press **New connection**. "Copy the token now. It is shown only this once."

The page then gives the line for your program, with the token in it:

```sh
# Claude Code
claude mcp add --transport http tinking https://tinking.app/mcp --header "Authorization: Bearer tk_…"

# Codex
export TINKING_TOKEN=tk_…
codex mcp add tinking --url https://tinking.app/mcp --bearer-token-env-var TINKING_TOKEN
```

Any other MCP client that can send a header connects to the same address with `Authorization: Bearer tk_…`.

Then ask it something like "List my Tinking thoughts" or "Read my trip thought and add two ideas beside the anchor." Your open thought shows its Tinks as they arrive. Each connection appears under **Connect AI** with when it was last used, and **Revoke** ends it at once. You can have 20; each can make 120 calls a minute and 5,000 changes a day.

At tinking.app itself nothing runs but notes, tables, `/compute`, `?` and `/ask`. Tinks that need a computer wait for one.

## Tinking on your computer

Tinking is open source and runs on your computer with Node.js 20 or newer. Your thoughts are files in `~/.tinking`, and there `/sh` and AI Tinks run. To put Tinking into your AI program (the lines are also under **Connect AI** → **On this computer**):

```sh
npx -y https://tinking.app/tinking.tgz install claude-code
npx -y https://tinking.app/tinking.tgz install codex
npx -y https://tinking.app/tinking.tgz install antigravity
```

Restart the program, then say: open Tinking. To open the full app in your browser instead:

```sh
npx -y https://tinking.app/tinking.tgz web
```

It opens at `http://127.0.0.1:7420`. [Claude Code, Codex and Antigravity](harnesses.md) and the [CLI](cli.md) have the details.

## Connect a computer

The `/ai`, `/claude` and `/sh` Tinks of your thoughts at tinking.app run on a computer of yours, where your AI program is signed in. Install Tinking, sign in, and turn the runner on:

```sh
npm install -g https://tinking.app/tinking.tgz
```

<!-- cli: login -->

<!-- cli: runner -->

In the app on your computer (`tinking web`) the same switch is **Run my cloud Tinks on this computer**.

Your computer connects out to tinking.app; nothing connects in, and no key of your AI program leaves it. The thought's menu then says **Runs on** and the computer's name, and **Computers** in the menu shows it with a green dot while it is online.

Before it runs anything, your computer checks three things itself:

1. The thought is your own (not one you only edit with someone).
2. You wrote the Tink, or adopted its exact words.
3. You said yes to it on this computer: one at a time with `tinking runner pending` and `tinking runner yes <id>`, or for a whole thought with `tinking runner trust`.

```sh
tinking runner trust <handle>/<field-id>          # that thought's AI Tinks
tinking runner trust <handle>/<field-id> --sh     # and its /sh commands
tinking runner trust --all --for 8h               # every thought of yours, for 8 hours
```

The yes is kept only on that computer, in `runner.json`; nothing at tinking.app can give or widen it. From a phone, tap the **Runs on** line in a thought's menu to **Ask my computer** to trust that thought; you answer on the computer. Remove a lost computer under **Settings** → **AI and computers**.

`/chat`, `/codex`, `/agy` and `/data file:` Tinks run in the app on your computer only, not through the runner yet. For a machine with no screen, see [Run a server](server.md); the full rules are in [Accounts and the service](cloud.md#run-your-thoughts-on-your-computer).

Try a box: an AI Tink in it reads only the other Tinks in that box (the chip says **Sees this box (2 Tinks)**; see [What an AI sees](ai-sees.md)):

```field
--- anchor
Why do moths spiral into porch lights instead of flying past?
--- clue
The night sky is brightest overhead; keeping its back to a close bulb bends a straight flight into a roll.
--- ask-robot (w 320)
/ai Check this hunch. What did high-speed motion capture find about the dorsal-light reflex?
---
box Moth study: anchor, clue, ask-robot
```
