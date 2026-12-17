---
title: MCP tools
summary: The MCP server's tools and instructions, word for word from the server, each with a real call and its real reply.
order: 51
section: Reference
kind: reference
short: Every tool an AI is given, with real replies.
---

# MCP tools

An AI works on your thoughts through these tools, and only these. Each entry below is generated from the server's own tool list, and every reply on this page is the real reply of a server the docs build starts on an empty data folder. The calls run in order, so later calls see what earlier ones made: a bake sale, set up by an agent, waiting for a person.

Tinking speaks MCP in two places:

- **On your computer**, `tinking mcp` (put into your AI program with `tinking install`) works on the thoughts in `~/.tinking`. This page documents this server.
- **At tinking.app**, `https://tinking.app/mcp` works on your thoughts there, with a `Bearer tk_…` token from **Connect AI** ([Connect a computer and an AI](intelligence.md#1-let-your-ai-in-from-anywhere)). It has the same tools for reading and writing a thought (`field_list`, `field_open`, `field_read`, `field_search`, `field_put_card`, `field_put_box`, `field_wire`, `field_batch`, `field_ask`, `field_add_link`, `field_tidy`, `field_backdrop`, `field_undo`, `field_redo`), and some of its own: `field_create`, `field_invite`, `field_invitation`, `field_story`, `field_story_state`, `collective_search`, `collective_profile`, `collective_near`, `collective_taste` and `notifications_list`. It has none of the tools that run Tinks or touch files on a computer. Each tool describes itself to your AI when it connects.

The tools call a thought a **field**: the `field` argument is a thought's id. Everything an agent writes is marked as the agent's, and nothing that can run does so until a person adopts it ([Trust](trust.md)). Where a reply names the data folder, it is written as `~/.tinking`.

## How to work well on a thought

- Read first: `field_list`, `field_search`, `field_read`. Then write with `field_batch`: Tinks, boxes and wires in one call.
- Keep Tinks short, one idea each. A person reads the thought first.
- What you write is a proposal. Say what you made and ask the person to adopt it; do not try to make it run.
- Read the Layout at the end of `field_read` and place new Tinks beside what they are about (`nearCardId`, `placement`), never on top of another.
- When you need a decision, ask with `field_ask` and stop.

The server sends its full instructions to every agent when it connects:

<!-- mcp-instructions -->

## What every reply leaves out

A reply other than `field_read` leaves out values a command printed, or that were made from what one printed, and says how many: "(N values printed by a command, or made from what one printed, left out of this answer: `field_read` shows them.)".

A Tink that is locked cannot be changed or deleted through these tools; `locked: false` in the same call unlocks it, and the tool's own text says to do that only when the person asks.

## Reading

<!-- tool: field_list -->

```mcp
field_list
```

<!-- tool: field_read -->

```mcp
field_read {"field":"main"}
```

<!-- tool: field_search -->

```mcp
field_search {"query":"lemon"}
```

<!-- tool: field_agents -->

```mcp
field_agents
```

## Writing

<!-- tool: field_put_card -->

```mcp
field_put_card {"field":"main","id":"cakes","text":"/data\n| cake | left |\n| --- | --- |\n| lemon drizzle | 2 |\n| ginger loaf | 9 |\n| brownies | 4 |","x":40,"y":40}
```

<!-- tool: field_put_box -->

```mcp
field_put_box {"field":"main","id":"stall","title":"The stall","x":0,"y":0,"w":360,"h":260,"color":"butter","border":{"line":"dashed","weight":"medium"}}
```

<!-- tool: field_wire -->

```mcp
field_put_card {"field":"main","id":"low","text":"/compute filter left < 5 | count","nearCardId":"cakes","placement":"right"}
field_wire {"field":"main","fromId":"cakes","toId":"low","kind":"flow"}
```

<!-- tool: field_batch -->

```mcp
field_batch {"field":"main","cards":[{"id":"bake","text":"? value > 0"},{"id":"oven","text":"Bake more before Saturday."}],"wires":[{"fromId":"low","toId":"bake","kind":"flow"},{"fromId":"bake","toId":"oven","kind":"yes"}]}
```

<!-- tool: field_ask -->

```mcp
field_ask {"field":"main","question":"What goes in the oven first?","options":["Lemon drizzle","Brownies"],"nearCardId":"oven"}
```

<!-- tool: field_add_link -->

On your computer the server fetches only public addresses; a local one is refused with `Blocked private/local hostname (SSRF): 127.0.0.1`. The server the docs build starts has no network at all, so its real reply below says that instead:

```mcp
field_add_link {"field":"main","url":"http://127.0.0.1/recipes"}
```

<!-- tool: field_attach_file -->

Only files inside the folder the server works in can be attached:

```mcp
field_attach_file {"field":"main","filePath":"/etc/hosts"}
```

## Running

Every Tink above was written by an agent, so each is a proposal. A run reports them as blocked until a person adopts them in the app:

<!-- tool: field_run -->

```mcp
field_run {"field":"main"}
```

<!-- tool: field_claim_step -->

An agent claims a ready `/ai` Tink before it works on it, so two connected tools never take the same step. A proposal cannot be claimed:

```mcp
field_put_card {"field":"main","id":"sign","text":"/ai Write the sign for the stall, in six words"}
field_claim_step {"field":"main","cardId":"sign"}
```

<!-- tool: field_complete_step -->

```mcp
field_complete_step {"field":"main","cardId":"sign","output":"Cake. Mostly ginger. Pay what feels right."}
```

## Arranging and history

<!-- tool: field_tidy -->

```mcp
field_tidy {"field":"main"}
```

<!-- tool: field_backdrop -->

```mcp
field_backdrop {"field":"main","backdrop":"butter"}
```

<!-- tool: field_undo -->

```mcp
field_undo {"field":"main"}
```

<!-- tool: field_redo -->

```mcp
field_redo {"field":"main"}
```

<!-- tool: field_duplicate -->

```mcp
field_duplicate {"field":"main","to":"bake sale copy"}
```

<!-- tool: field_open -->

`field_open` shows the thought to the person, in a tool that can show an MCP App; in others it answers in text:

```mcp
field_open {"field":"main"}
```

## When an AI Tink's run uses them

A Claude Code run started by an AI Tink gets these tools from a server of its own (`tinking-run`), started for that one Tink. When the Tink does not read the whole thought, the server keeps to what it reads:

- `field_read` answers "What this Tink can read:", then the Tink's prompt, then "To let it read the whole Field, the person adds [all] to the Tink's first line."
- `field_list`, `field_search`, `field_duplicate` and `field_open` are refused: "Not for this Tink: it reads only what it was given."
- A call that names another thought is refused: `This Tink works on the Field "<name>" only.`
- Every other tool answers "Done. It is on the Field.", or its error.

The run never gets `field_run`, `field_claim_step` or `field_complete_step`. [What an AI sees](ai-sees.md#what-a-run-s-tools-can-read) has the rest.

## Tools only the page uses

The server also has `app_sync`, `app_adopt_and_arm`, `app_run_ui`, `app_upload_asset`, `app_get_asset` and `app_unfurl`. They are the Tinking page's own hands: adopting, arming, running from a button. They are listed only to a client that shows the page, marked for the page only. A client that does not show the page does not see them, and a call to one gets: "This tool is for the Tinking page, not for an AI. Ask the person to do it in Tinking."
