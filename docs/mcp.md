---
title: MCP tools
summary: The MCP server's tools and instructions, word for word from the server, each with a real call and reply.
order: 51
section: Reference
kind: reference
---

# MCP tools

Tinking speaks MCP in two places:

- **On your computer**, `tinking mcp` (put into your AI program with `tinking install`) works on the thoughts in `~/.tinking`. This page documents this server.
- **At tinking.app**, `https://tinking.app/mcp` works on your thoughts there, with a `Bearer tk_…` token from **Connect AI** ([Connect a computer and an AI](intelligence.md)). It has the same tools for reading and writing a thought (`field_list`, `field_open`, `field_read`, `field_search`, `field_put_card`, `field_put_box`, `field_wire`, `field_batch`, `field_ask`, `field_add_link`, `field_tidy`, `field_backdrop`, `field_undo`, `field_redo`), and some of its own: `field_create`, `field_invite`, `field_invitation`, `field_story`, `field_story_state`, `collective_search`, `collective_profile`, `collective_near`, `collective_taste` and `notifications_list`. It has none of the tools that run Tinks or touch files on a computer. Each tool describes itself to your AI when it connects.

The tools call a thought a **field**: the `field` argument is a thought's id. Everything an agent writes is marked as the agent's, and nothing that can run does so until a person adopts it ([Trust](trust.md)).

The tool entries below are generated from the server's own tool list, and every reply on this page is the real reply of a server started by the docs build on an empty data folder. The calls run in order, so later calls see what earlier ones made. Where a reply names the data folder, it is written as `~/.tinking`.

## How to work well on a thought

- Read first: `field_list`, `field_search`, `field_read`. Then write with `field_batch`: cards, boxes and wires in one call.
- Keep Tinks short, one idea each. A person reads the thought first.
- What you write is a proposal. Say what you made and ask the person to adopt it; do not try to make it run.
- Read the Layout at the end of `field_read` and place new Tinks beside what they are about (`nearCardId`, `placement`), never on top of another.

The server sends its full instructions to every agent when it connects:

<!-- mcp-instructions -->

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
field_search {"query":"pens"}
```

<!-- tool: field_agents -->

```mcp
field_agents
```

## Writing

<!-- tool: field_put_card -->

```mcp
field_put_card {"field":"main","id":"stock","text":"/data\n| item | qty |\n| --- | --- |\n| pens | 3 |\n| paper | 12 |","x":40,"y":40}
```

<!-- tool: field_put_box -->

```mcp
field_put_box {"field":"main","id":"supplies","title":"Supplies","x":0,"y":0,"w":360,"h":260,"color":"sage","border":{"line":"dashed","weight":"medium"}}
```

<!-- tool: field_wire -->

```mcp
field_put_card {"field":"main","id":"low","text":"/compute filter qty < 5 | count","nearCardId":"stock","placement":"right"}
field_wire {"field":"main","fromId":"stock","toId":"low","kind":"flow"}
```

<!-- tool: field_batch -->

```mcp
field_batch {"field":"main","cards":[{"id":"reorder","text":"? value > 0"},{"id":"order","text":"Order more before Friday."}],"wires":[{"fromId":"low","toId":"reorder","kind":"flow"},{"fromId":"reorder","toId":"order","kind":"yes"}]}
```

<!-- tool: field_ask -->

```mcp
field_ask {"field":"main","question":"Which supplier?","options":["The usual one","The cheaper one"],"nearCardId":"order"}
```

<!-- tool: field_add_link -->

The server fetches only public addresses. A local address is refused:

```mcp
field_add_link {"field":"main","url":"http://127.0.0.1/notes"}
```

<!-- tool: field_attach_file -->

Only files inside the folder the server works in can be attached:

```mcp
field_attach_file {"field":"main","filePath":"/etc/hosts"}
```

## Running

Every Tink above was written by an agent, so it is a proposal. A run reports them as blocked until a person adopts them in the app:

<!-- tool: field_run -->

```mcp
field_run {"field":"main"}
```

<!-- tool: field_claim_step -->

An agent claims a ready `/ai` Tink before it works on it, so two connected tools never do the same step. A proposal cannot be claimed:

```mcp
field_put_card {"field":"main","id":"summary","text":"/ai Summarise what we need to order"}
field_claim_step {"field":"main","cardId":"summary"}
```

<!-- tool: field_complete_step -->

```mcp
field_complete_step {"field":"main","cardId":"summary","output":"Pens are low: order before Friday."}
```

## Arranging and history

<!-- tool: field_tidy -->

```mcp
field_tidy {"field":"main"}
```

<!-- tool: field_backdrop -->

```mcp
field_backdrop {"field":"main","backdrop":"sage"}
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
field_duplicate {"field":"main","to":"supplies copy"}
```

<!-- tool: field_open -->

`field_open` shows the thought to the person, in a tool that can show an MCP App; in others it answers in text:

```mcp
field_open {"field":"main"}
```

## Tools only the page uses

The server also has `app_sync`, `app_adopt_and_arm`, `app_run_ui`, `app_upload_asset`, `app_get_asset` and `app_unfurl`. They are the Tinking page's own hands (adopting, arming, running from a button). They are listed only to a client that shows the page, and an AI that calls one gets this answer: "This tool is for the Tinking page, not for an AI. Ask the person to do it in Tinking."
