---
title: Create with AI and code
summary: Let AI and connected tools contribute to a thought.
order: 8
section: Start
---

# Create with AI and code

Let an AI add notes, questions and connections inside a thought you can see, edit and return to. You can put its contributions next to your own and decide which ones to follow.

## Three ways to work with an AI

| I want to… | Use… |
| --- | --- |
| Let my AI read and contribute to my cloud thoughts | An AI connection (MCP) |
| Run AI or shell Tinks inside my cloud thoughts | A connected computer (runner) |
| Keep the whole environment on my own computer | The local Tinking app and MCP |

For a cloud AI connection, confirm your email and open **Settings → AI and computers → Connect AI**. Choose whether the connection can reach all your thoughts or one thought. Follow the instructions for your AI client, and keep the connection token private.

A connected computer runs supported AI and shell Tinks using software on that computer. Tinking's cloud does not supply the AI inference or execute those shell commands. The cloud runner currently uses Claude Code for AI Tinks; the local app supports additional harnesses.

[Connect an AI or computer](intelligence.md)

## Give a Tink a job

You can start the first line of a Tink with a special command:

| Tink | What it does |
| --- | --- |
| `/ai` | Asks an AI to read or build on the thought |
| `/ask` | Asks a person a question and waits |
| `/data` | Holds data another Tink can use |
| `/compute` | Works out something from data, without AI |
| `?` followed by a space | Chooses a path based on a condition |
| `/sh` | Runs a shell command on your connected or local computer |

Wires can carry information between Tinks. For example, a /data Tink containing a list of books could feed a /compute Tink that counts them, or a context wire could give an AI background for its question.

## Stay in control

Tinks and wires remember their authors. Other people's or agents' runnable Tinks generally wait for you to adopt them. Even where safe page calculations can show a preview, they do not automatically gain permission to run your downstream work.

Review a runnable Tink and what it can access before adopting it. You are especially responsible for shell commands and external AI tools on your own computer. Viewing a public thought does not run its commands.

[Trust and execution](trust.md) · [AI Tinks](ai.md) · [MCP](mcp.md) · [All technical reference](reference.md)
