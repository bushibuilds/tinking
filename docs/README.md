---
title: Tinking docs
summary: Tinking is a canvas of plain-text cards called Tinks. These are its parts, each with its rules.
order: 0
section: Start
---

# Tinking

A canvas of plain-text cards called Tinks. Everything in it is one of these parts.

```field four-moons
# Four moons
--- anchor (strong, size 28, w 250, at 0 0)
Four moons
--- widest (sage, w 250, at 0 2)
/compute sort -km | limit 1 | template {{moon}}
--- moons (w 250, at 0 1)
/data
| moon | km |
| --- | --- |
| Io | 3643 |
| Europa | 3122 |
| Ganymede | 5268 |
| Callisto | 4821 |
--- km (sage, w 200, at 1 1)
/compute max km
--- mercury (w 200, at 2 1)
? value > 4879
--- yes (butter, w 200, at 2 0)
Wider than Mercury.
--- no (peach, w 200, at 2 2)
Not as wide as Mercury.
---
moons -> widest
moons -> km
km -> mercury
mercury -yes-> yes
mercury -no-> no
box Jupiter: moons, widest
draw amber: loop around widest
```

<!-- github -->
## Primitives

- [Tink](tink.md): a card of plain text.
- [Picture](picture.md): a Tink that is a picture, a video, a sound or a file.
- [Thought](thought.md): a canvas of Tinks.
- [Anchor](anchor.md): a thought's first Tink, and its face.
- [Wire](wires.md): carries what one Tink makes to another.
- [Box](box.md): a frame round Tinks; they move with it.
- [Style](style.md): how a Tink looks. The words stay plain.
- [Deeper](deeper.md): a Tink with a thought inside it.
- [Re-tink](retink.md): the same Tink in another thought.
- [Share](share.md): who sees a thought, and who adds to it.
- [Collective](collective.md): every public thought on one canvas.

## Kinds

[Kinds](kinds.md) · [/data](data.md) · [/compute](compute.md) · [?](conditions.md) · [/ask](ask.md) · [/ai](ai.md) · [/sh](sh.md)

## Reference

[Trust](trust.md) · [Computer and AI](intelligence.md) · [MCP](mcp.md) · [CLI](cli.md) · [Run a server](server.md) · [Account](cloud.md)

For an AI: `https://tinking.app/docs/llms.txt`, and each page as Markdown at `https://tinking.app/docs/<page>.md`. In code, addresses and the MCP tools a thought is a **field**.
<!-- /github -->
