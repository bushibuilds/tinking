---
title: Tinking docs
summary: Tinking is a canvas of plain-text cards called Tinks. These are its parts, each with its rules.
order: 0
section: Start
---

# Tinking

A canvas of plain-text cards called Tinks, and the parts it is made of.

```field map
# Tinking
labels
anchor anchor
--- collective (strong, size 28, w 170, at 0 0, phone 0 0, phone w 160, link collective)
Collective
--- share (behind solid, ink white, size 20, w 110, at 1 0, phone 1 0, phone w 160, link share)
Share
--- thought (serif, size 28, w 150, at 2 0, phone 1 1, phone w 160, link thought)
Thought
--- computer (typewriter, size 18, w 170, at 5 0, phone 0 1, phone w 160, link intelligence)
Computer and AI
--- anchor (serif, size 36, w 150, at 1 1, phone 1 2, phone w 160, link anchor)
Anchor
--- tink (size 22, w 120, at 2 1, phone 0 3, phone w 160, link tink)
Tink
--- picture (size 16, w 130, at 3 1, phone 1 3, phone w 160, file grid.svg, link picture)
Picture
--- data (w 150, at 4 1, phone 0 6, phone w 160, link kinds)
/data
| x | n |
| --- | --- |
| a | 3 |
| b | 4 |
--- style (neon, ink #ff5fa2, size 28, w 120, at 1 2, phone 0 4, phone w 160, link style)
Style
--- deeper (size 20, w 120, at 2 2, phone 1 4, phone w 160, deep inside, link deeper)
Deeper
--- retink (size 20, w 200, at 3 2, phone 1 5, phone w 160, from @docs/elsewhere/retink, link retink)
Re-tink
--- compute (sage, w 150, at 4 2, phone 1 6, phone w 160, link compute)
/compute sum n
--- proposal (sage, by claude, w 150, at 5 2, phone 1 7, phone w 160, link trust)
/compute count
---
box Box: tink, picture (link box)
share -> collective "public"
thought -> share "who sees"
computer -> thought "MCP · CLI"
thought -> anchor "first Tink"
thought -> tink "holds"
tink -> style "its look"
tink -> deeper "a thought inside"
tink -> retink "a copy elsewhere"
data -> compute "Wire"
data -> proposal "Wire"
=== inside
# Deeper
--- deeper (size 20)
Deeper
--- more
and the thought inside it
=== elsewhere
# Elsewhere
--- retink (size 20)
Re-tink
```

```mermaid
flowchart LR
  collective["Collective"]
  share["Share"]
  thought["Thought"]
  computer["Computer and AI"]
  anchor["Anchor"]
  tink["Tink"]
  picture["Picture"]
  data["/data"]
  style["Style"]
  deeper["Deeper"]
  retink["Re-tink"]
  compute["/compute sum n"]
  proposal["/compute count"]
  subgraph box["Box"]
    tink
    picture
  end
  share -->|public| collective
  thought -->|who sees| share
  computer -->|MCP · CLI| thought
  thought -->|first Tink| anchor
  thought -->|holds| tink
  tink -->|its look| style
  tink -->|a thought inside| deeper
  tink -->|a copy elsewhere| retink
  data -->|Wire| compute
  data -->|Wire| proposal
  click collective "https://tinking.app/docs/collective/"
  click share "https://tinking.app/docs/share/"
  click thought "https://tinking.app/docs/thought/"
  click computer "https://tinking.app/docs/intelligence/"
  click anchor "https://tinking.app/docs/anchor/"
  click tink "https://tinking.app/docs/tink/"
  click picture "https://tinking.app/docs/picture/"
  click data "https://tinking.app/docs/kinds/"
  click style "https://tinking.app/docs/style/"
  click deeper "https://tinking.app/docs/deeper/"
  click retink "https://tinking.app/docs/retink/"
  click compute "https://tinking.app/docs/compute/"
  click proposal "https://tinking.app/docs/trust/"
  click box "https://tinking.app/docs/box/"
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
