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
--- collective (peach, size 16, w 140, at 0 0, phone 0 0, phone w 104, link collective)
Collective
--- share (peach, size 16, w 140, at 1 0, phone 1 0, phone w 104, link share)
Share
--- computer (lavender, size 16, w 140, at 3 0, phone 2 0, phone w 104, link intelligence)
Computer and AI
--- anchor (sky, serif, size 24, w 140, at 0 1, phone 0 1, phone w 104, link anchor)
Anchor
--- thought (sky, size 16, w 140, at 1 1, phone 1 1, phone w 104, link thought)
Thought
--- picture (size 16, w 150, at 2 1, phone 2 1, phone w 104, link picture, file grid.svg)
Picture
--- style (sky, neon, ink #ff5fa2, size 18, w 140, at 0 2, phone 0 2, phone w 104, link style)
Style
--- tink (butter, strong, size 22, w 140, at 1 2, phone 1 2, phone w 104, link tink)
Tink
--- kinds (sage, size 16, w 140, at 2 2, phone 2 2, phone w 104, link kinds)
Kinds
--- trust (sage, size 16, w 140, at 3 2, phone 2 3, phone w 104, link trust)
Trust
--- box (sky, size 16, w 140, at 0 3, phone 0 3, phone w 104, link box)
Box
--- wire (sky, size 16, w 140, at 1 3, phone 1 3, phone w 104, link wires)
Wire
--- deeper (sky, size 16, w 140, at 2 3, phone 0 4, phone w 104, link deeper)
Deeper
--- retink (sky, size 16, w 140, at 3 3, phone 1 4, phone w 104, link retink)
Re-tink
---
share -> collective "makes public on"
share -> thought "decides who sees"
computer -> thought "reads and writes"
computer -> kinds "runs /ai and /sh"
anchor -> thought "is the face of"
thought -> tink "holds"
thought -> picture "holds"
style -> tink "changes the look of"
kinds -> tink "are Tinks that work"
trust -> kinds "says whose run"
box -> tink "frames"
wire -> tink "carries between"
deeper -> tink "puts a thought in"
retink -> tink "copies into another"
draw amber: loop around tink
```

```mermaid
flowchart TD
  collective["Collective"]
  share["Share"]
  computer["Computer and AI"]
  anchor["Anchor"]
  thought["Thought"]
  picture["Picture"]
  style["Style"]
  tink["Tink"]
  kinds["Kinds"]
  trust["Trust"]
  box["Box"]
  wire["Wire"]
  deeper["Deeper"]
  retink["Re-tink"]
  share -->|makes public on| collective
  share -->|decides who sees| thought
  computer -->|reads and writes| thought
  computer -->|runs /ai and /sh| kinds
  anchor -->|is the face of| thought
  thought -->|holds| tink
  thought -->|holds| picture
  style -->|changes the look of| tink
  kinds -->|are Tinks that work| tink
  trust -->|says whose run| kinds
  box -->|frames| tink
  wire -->|carries between| tink
  deeper -->|puts a thought in| tink
  retink -->|copies into another| tink
  click collective "https://tinking.app/docs/collective/"
  click share "https://tinking.app/docs/share/"
  click computer "https://tinking.app/docs/intelligence/"
  click anchor "https://tinking.app/docs/anchor/"
  click thought "https://tinking.app/docs/thought/"
  click picture "https://tinking.app/docs/picture/"
  click style "https://tinking.app/docs/style/"
  click tink "https://tinking.app/docs/tink/"
  click kinds "https://tinking.app/docs/kinds/"
  click trust "https://tinking.app/docs/trust/"
  click box "https://tinking.app/docs/box/"
  click wire "https://tinking.app/docs/wires/"
  click deeper "https://tinking.app/docs/deeper/"
  click retink "https://tinking.app/docs/retink/"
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
