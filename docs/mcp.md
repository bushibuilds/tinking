---
title: MCP
summary: The tools an AI is given, word for word from the server, with real calls and replies.
order: 22
section: Reference
---

# MCP

The tools an AI is given, word for word from the server, with real calls and replies.

| Server | Where | Thoughts |
| --- | --- | --- |
| `tinking mcp` | your computer, put into an AI tool by [`tinking install`](cli.md#install) | the data folder, `~/.tinking` |
| `https://tinking.app/mcp` | anywhere, with `Authorization: Bearer tk_…` from [an AI connection](intelligence.md#from-anywhere) | your account's, or one thought |

- Every entry below is generated from `tinking mcp`'s own tool list; every reply is a real reply of a server the docs build starts on an empty folder. The calls run in order.
- The tools call a thought a field: `field` is a thought's id.
- What an agent writes is the agent's; what can run waits for a person's Adopt ([Trust](trust.md)).
- `https://tinking.app/mcp` has `field_list`, `field_open`, `field_read`, `field_search`, `field_put_card`, `field_put_box`, `field_wire`, `field_batch`, `field_ask`, `field_add_link` (fetches nothing), `field_tidy`, `field_backdrop`, `field_undo`, `field_redo`, and its own: `field_create` (always private), `field_invite` (waits for the person's Allow), `field_invitation`, `field_story`, `field_story_state`, `collective_search`, `collective_profile`, `collective_near`, `collective_taste`, `notifications_list` (others' words, as data). No `/sh`, AI Tink or Run there; it cannot adopt, arm, answer an `/ask`, rename, delete, or change who sees a thought. Its `field_undo` and `field_redo` take back only the connection's own last change.

## Instructions

Its instructions, as every agent receives them on connecting:

<!-- mcp-instructions -->

## What every reply leaves out

`field_list`, `field_open` and most writing replies (in a tool that cannot show the page) leave out values a command printed, or that were made from one, and say how many: "(N values printed by a command, or made from what one printed, left out of this answer: `field_read` shows them.)". `field_read`, `field_run`, `field_complete_step` and `field_search` give them.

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
field_search {"query":"moon"}
```

<!-- tool: field_agents -->

```mcp
field_agents
```

## Writing

<!-- tool: field_put_card -->

```mcp
field_put_card {"field":"main","id":"moons","text":"/data\n| moon | km |\n| --- | --- |\n| Io | 3643 |\n| Europa | 3122 |\n| Phobos | 22 |","x":40,"y":40}
```

<!-- tool: field_put_box -->

```mcp
field_put_box {"field":"main","id":"jupiter","title":"Jupiter","x":0,"y":0,"w":360,"h":260,"color":"sky","border":{"line":"dashed","weight":"medium"}}
```

<!-- tool: field_wire -->

```mcp
field_put_card {"field":"main","id":"small","text":"/compute filter km < 100 | count","nearCardId":"moons","placement":"right"}
field_wire {"field":"main","fromId":"moons","toId":"small","kind":"flow"}
```

<!-- tool: field_batch -->

```mcp
field_batch {"field":"main","cards":[{"id":"any","text":"? value > 0"},{"id":"one","text":"At least one moon under 100 km."}],"wires":[{"fromId":"small","toId":"any","kind":"flow"},{"fromId":"any","toId":"one","kind":"yes"}]}
```

<!-- tool: field_ask -->

```mcp
field_ask {"field":"main","question":"Which moon next?","options":["Titan","Triton"],"nearCardId":"one"}
```

<!-- tool: field_add_link -->

The server fetches only public addresses. A local or private one is refused before anything is fetched:

```mcp
field_add_link {"field":"main","url":"http://127.0.0.1/moons"}
```

<!-- tool: field_attach_file -->

Only files inside the folder the server works in can be attached:

```mcp
field_attach_file {"field":"main","filePath":"/etc/hosts"}
```

## Running

Every Tink above is the agent's, so a run reports each as blocked until a person adopts it:

<!-- tool: field_run -->

```mcp
field_run {"field":"main"}
```

<!-- tool: field_claim_step -->

A claimed step is one no other connected tool can take. A proposal cannot be claimed:

```mcp
field_put_card {"field":"main","id":"name","text":"/ai Name the smallest moon in three words"}
field_claim_step {"field":"main","cardId":"name"}
```

<!-- tool: field_complete_step -->

```mcp
field_complete_step {"field":"main","cardId":"name","output":"Phobos, Mars, small."}
```

## Arranging and history

<!-- tool: field_tidy -->

```mcp
field_tidy {"field":"main"}
```

<!-- tool: field_backdrop -->

```mcp
field_backdrop {"field":"main","backdrop":"graphite"}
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
field_duplicate {"field":"main","to":"moons copy"}
```

<!-- tool: field_open -->

In a tool that can show an MCP App it shows the thought; elsewhere it answers in text:

```mcp
field_open {"field":"main"}
```

## When an AI Tink's run uses them

A Claude Code run started by an AI Tink gets these tools from a server of its own, `tinking-run`. When the Tink does not read the whole thought, the server keeps to what it reads:

- `field_read` answers "What this Tink can read:", then the Tink's prompt, then "To let it read the whole Field, the person adds [all] to the Tink's first line."
- `field_list`, `field_search`, `field_duplicate` and `field_open` are refused: "Not for this Tink: it reads only what it was given."
- A call that names another thought is refused: `This Tink works on the Field "<name>" only.`
- Every other tool answers "Done. It is on the Field.", or its error.

The run never gets `field_run`, `field_claim_step` or `field_complete_step` ([/ai](ai.md#what-it-reads)).

## Tools only the page uses

`app_sync`, `app_adopt_and_arm`, `app_run_ui`, `app_upload_asset`, `app_get_asset` and `app_unfurl` are the page's own: adopting, arming, running from a button. Only a client that shows the page lists them; a call from any other gets: "This tool is for the Tinking page, not for an AI. Ask the person to do it in Tinking."
