---
title: Thought
summary: A canvas of Tinks.
order: 2
section: Primitives
---

# Thought

A canvas of Tinks.

```field abc
# A, B, C
face
--- a (strong, size 24, w 140, at 0 0)
A
--- b (w 140, at 1 0, nudge 40 30)
B
--- c (w 140, at 0 1, nudge 70 10)
C
---
a -> b
b -> c
box Two: b, c
draw red: arrow from c to a, thin
```

## Rules

- A thought holds Tinks, [boxes](box.md), [wires](wires.md) and drawings on one canvas with no edges. In code, addresses and the [MCP tools](mcp.md) it is called a field.
- Its first Tink is its [anchor](anchor.md), and the anchor is its name: there is none to type.
- A new thought is private. **Settings** → **New thoughts** can start them public ([Share](share.md)).
- One person owns it. Others see it or add to it as its owner allows ([Share](share.md)).
- On tinking.app a private thought looks to anyone else exactly like an address with nothing at it.
- Its menu is its face in the top bar. On tinking.app, **Story** replays how it grew, in chapters: one person's or one AI's changes less than 10 minutes apart.
- **Search** in the top bar looks through this thought and your others. Empty, it lists the Tinks changed latest; typing, matches **In this thought**, then **Other thoughts**.
- A thought opened from a link or a file at `tinking.app/app/` says "This came from a link." with **Keep it**: its notes and page steps become yours; commands and AI Tinks keep their own Adopt ([Trust](trust.md#thoughts-from-someone-else)).
- Your thoughts are on your [Desk](cloud.md#desk).

## With

- [Anchor](anchor.md): its face.
- [Deeper](deeper.md): a thought inside a Tink.
- [Style](style.md#background): its background.
- [Share](share.md): who sees it.

## Keys

| Do | Computer | Phone |
| --- | --- | --- |
| Look around | Drag empty space, or **Space** and drag | Drag with one finger |
| Zoom | **⌘ +**, **⌘ −**, **⌘ 0**, or pinch | Pinch |
| Fit everything in view | **F** | **More** → **Fit everything** |
| Tidy spacing | **Shift T**, or **More** → **Tidy** | **More** → **Tidy** |
| Lay everything out again | **Shift Alt T** | |
| Present Deck or Brief | **Shift P**, or **More** → **Present** | **More** → **Present** |
| Blueprints and recipes | **Shift B**, or **More** → **Blueprints** | **More** → **Blueprints** |
| Search | **⌘ K** or **/** | **Search** in the dock |
| Its menu | its face in the top bar | the same |
