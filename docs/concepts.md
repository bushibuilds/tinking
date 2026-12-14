---
title: Growing & Decorating a Field
summary: Field, Anchor Tink, wire, Box, washes, backdrops, the slash on the first line, and what a Tink outputs.
order: 11
section: Start
---

# Growing & Decorating a Field

In [The Time Universe](universe.md), a world's **Anchor Tink** stands on its own with no boxes or social chrome around it. When someone clicks it and teleports inside, they arrive on a **Field** — an open 2D board you can arrange, colour, and wire like your own studio desk.

## Field & backdrop

A Field is one board with a name and an address (`https://tinking.app/@<handle>/<field>`, or a `.field.json` file on disk). You can create as many Fields as you like for free, link rooms together with `/portal <field>`, and paint any Field's backdrop from **More (`⋯`)** (or via `field_backdrop` over `/mcp`) in twelve named shades (`white`, `bone`, `fog`, `sky`, `sage`, `butter`, `rose`, `clay`, `blueprint`, `forest`, `graphite`, `black`) or any `#rrggbb` colour.

## Tink & washes

Every Tink is plain text in one of six card washes: `paper`, `sky`, `butter`, `sage`, `peach`, or `lavender`. A picture Tink with no caption is drawn frameless like a sticker pinned to the desk; press `D` (or **Create → Sketch**) to draw freehand ink directly on the Field.

A Tink's first line decides whether it is a plain note or a card that runs:

| First line | What the Tink does | Page |
| --- | --- | --- |
| no command | A note: text, checklists `- [ ]`, links, pictures, `$...$` math | [Rich Tinks & `/portal` Rooms](rich.md) |
| `/data`, `/table` | Holds a table other Tinks can use | [`/data` and `/table`](data.md) |
| `/compute` | Filters, sorts and adds up a table | [`/compute`](compute.md) |
| `?` | A yes or no that picks a path | [`?` (conditions)](conditions.md) |
| `/ask` | Asks a person, and waits for the answer | [`/ask`](ask.md) |
| `/ai`, `/chat` | Asks an AI | [`/ai` and `/chat`](ai.md) |
| `/claude`, `/codex`, `/agy` | Asks that AI tool | [Claude Code, Codex and Antigravity](harnesses.md) |
| `/sh` | Runs a command on your computer | [`/sh`](sh.md) |

Any other `/word` (aside from the fourteen visual shortcuts on [Rich Tinks & `/portal` Rooms](rich.md)) is a note and never runs. Options go in brackets on the first line, such as `/ai [role=reviewer] Check this plan`.

## Output

A Tink that runs keeps what it made — its output — and shows it on the card. A table's output is its rows; a `/compute` output is a table, text, or a number; a `?` output is yes or no. A note's output is its text.

## Wire

A wire carries a Tink's output to the next Tink. Its kind says how: `flow` passes the output on, `yes` and `no` leave a `?`, `context` gives background to an AI Tink. [Boxes & Typed Wires](wires.md) covers all seven.

Here a note's checklist feeds a `?`. Tick the last box and the `yes` wire lights up:

```field
--- launch (butter)
Launch checklist
- [x] tests pass
- [x] page written
- [ ] Universe seeded
--- ready
? not contains("[ ]")
--- go (sage)
Open the doors.
--- wait (peach)
Not yet.
---
launch -> ready
ready -yes-> go
ready -no-> wait
```

## Box

Inside a Field, a Box groups three to nine related Tinks under a short title (in any of the six washes). An AI Tink inside a Box reads the other Tinks in its Box automatically, and a wire from a Box title gives everything inside it as context ([What Your AI Sees](ai-sees.md)).

## Who wrote it (`Adopt`)

Every Tink and wire remembers who wrote it: you, a collaborator, an AI agent, or a forked Field. Anything runnable from another hand waits as a **Proposal** until you press **Adopt**. See [Inside a World: Notes, Contributing & Adopt](participate.md) and [Trust & Security Model](trust.md).
