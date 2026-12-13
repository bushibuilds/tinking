---
title: Concepts
summary: Field, Tink, wire and box, the slash on the first line, and what a Tink outputs.
order: 20
section: Start
---

# Concepts

A Field is a board. Tinks are the cards on it, wires join them, and boxes group them. A slash on a Tink's first line makes it do something; without one, the Tink is a note.

## Field

A Field is one board with a name. It holds Tinks, wires, boxes and drawings, and it is saved as one file ([Cloud](cloud.md) says where else it can live). You can have as many Fields as you like; a `/portal` Tink opens another one.

## Tink

A Tink is plain text. Its first line decides what it is:

| First line | What the Tink does | Page |
| --- | --- | --- |
| no command | A note: text, checklists `- [ ]`, links, `$...$` math | [Rich Tinks](rich.md) |
| `/data`, `/table` | Holds a table other Tinks can use | [/data and /table](data.md) |
| `/compute` | Filters, sorts and adds up a table | [/compute](compute.md) |
| `?` | A yes or no that picks a path | [? (conditions)](conditions.md) |
| `/ask` | Asks you, and waits for the answer | [/ask](ask.md) |
| `/ai`, `/chat` | Asks an AI | [/ai and /chat](ai.md) |
| `/claude`, `/codex`, `/agy` | Asks that AI tool | [Claude Code, Codex and Antigravity](harnesses.md) |
| `/sh` | Runs a command on your computer | [/sh](sh.md) |

Any other `/word` is a note and never runs. Options go in brackets on the first line, such as `/ai [role=reviewer] Check this plan`.

## Output

A Tink that runs keeps what it made, its output, and shows it on the card. A table's output is its rows; a `/compute` output is a table or a number; a `?` output is yes or no. A note's output is its text.

## Wire

A wire carries a Tink's output to the next Tink. Its kind says how: `flow` passes the output on, `yes` and `no` leave a `?`, `context` gives background to an AI Tink. [Wires](wires.md) has all seven.

Here a note's checklist feeds a `?`. Tick the last box and the yes wire lights: the `?` asks whether any box is still open.

```field
--- launch (butter)
Launch checklist
- [x] tests pass
- [x] page written
- [ ] price set
--- ready
? not contains("[ ]")
--- go (sage)
Ship it.
--- wait (peach)
Not yet.
---
launch -> ready
ready -yes-> go
ready -no-> wait
```

## Box

A box groups Tinks under a title. An AI Tink inside a box reads the other Tinks in its box, and a wire from a box gives everything in it. [What an AI sees](ai-sees.md) has the rule.

## Who wrote it

Every Tink remembers who wrote it: you, an AI agent, or a file someone handed you. What an agent or a file brings is a proposal: it does not run until you press Adopt. [Trust](trust.md) is the whole model.
