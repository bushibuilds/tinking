---
title: Technical reference
summary: Look up canvas controls, sharing, commands and integrations.
order: 9
section: Reference
also: present, deck, brief, blueprint, blueprints, recipes
---

# Technical reference

Start here if you're looking for a particular control, command, configuration option or implementation detail. You don't need to learn these to use Tinking.

If you're new, [start Tinking](start.md). See the [map of the parts](/docs/reference/map/) for a spatial overview.

## The canvas

- [Tink](tink.md): creation, editing, snap-wiring, splicing, keys, drafts, and undo.
- [Picture and files](picture.md): media, uploads, formats, privacy and limits.
- [Thought](thought.md): the canvas, navigation, search and story. In technical contexts a thought is called a field.
- [Anchor](anchor.md): the Tink that introduces a thought.
- [Wire](wires.md): connection types, Live vs. static wires, snap-wiring, splicing, labels, inputs and execution.
- [Box](box.md): groups, collapsing, focus, boundary wire routing, sketching a box, styling and context.
- [Style](style.md): text, background, media and sketch.
- [Deeper](deeper.md): nested thoughts.

## The network

- [Collective](collective.md): discovery, taste, related thoughts and paths.
- [Re-tink](retink.md): copying, attribution and permissions.
- [Share](share.md): visibility, links, editors, contributions and blocking.
- [Account](cloud.md): Desk, collections, profiles, notifications, settings, security, limits and plans.

## A thinking environment that can run things

- [Kinds](kinds.md): what a Tink's first line can do, including drawings and integrations.
- [Data](data.md): data formats and parsing.
- [Compute](compute.md): pipeline steps and expressions.
- [Conditions](conditions.md): decisions, operators and branching.
- [Every](every.md): timed triggers and cron schedules.
- [Ask](ask.md): questions for a person.
- [AI](ai.md): models, transitive wired chains, context, outputs, options and execution.
- [Shell](sh.md): command execution, inputs, outputs, limits and safety.
- [Trust](trust.md): authorship, adoption, wire arming and execution boundaries.

## Connect and extend Tinking

- [Computer and AI](intelligence.md): cloud AI connections, runners and local use.
- [MCP](mcp.md): tools and example responses generated from the server.
- [CLI](cli.md): commands and flags generated from the CLI help.
- [Run a server](server.md): runner setup, approvals and hosting.
- [Source code](https://github.com/bushibuilds/tinking): the open-source project.
- [Machine-readable docs](/docs/llms.txt): discoverable text for AI tools.

## Present mode

Open **Present Mode** with **Shift P**, **More → Present**, **Present** on a selected box, or **Present chain** in a wired Tink's **⋯** menu.

- **Scopes:** Presenting with a box selected walks the Tinks in that box along internal wires and reading order; presenting with a wired Tink selected follows its connected wire chain; presenting with nothing selected walks the whole thought box by box, then unboxed Tinks. Scope pills in the top bar switch between **This Box** (or **This Chain**) and **Whole Thought**.
- **Deck view:** Steps slide by slide (**←**, **→**, **Space**, **Home**, **End**, or swipe left and right on a phone) with full card bodies, tables, pictures and outputs. Incoming and outgoing wire chips at the foot of each slide follow branches interactively, and **Show on Canvas** closes Present Mode and focuses that Tink on the canvas.
- **Brief view:** Renders the same scope (**B** toggles between Deck and Brief) as a clean, continuous linear document without canvas chrome or wires, with box headings and inline wire connectors. **Copy Markdown** copies the whole brief to the clipboard as structured Markdown in one click; **Esc** closes Present Mode.

## Blueprints and starter recipes

Open the Blueprints drawer with **Shift B** or **More → Blueprints**.

- **Save a Blueprint:** Choose **Blueprint** on a selected box, **Save as Blueprint…** in a multi-Tink selection's **⋯** menu, or **+ Save current selection** in the Blueprints drawer. Saved Blueprints capture relative coordinates, boxes, card text, colours, border styles and internal wires, sanitized of AI `session=` IDs, local `cwd=` paths, asset tokens, adoption hashes and command outputs so every stamped copy starts clean.
- **Starter Recipes and library:** Drop saved Blueprints or built-in **Starter Recipes** (Decision Scorecard, Scheduled Pulse Monitor, Story and Conversion Funnel, Three-Angle Critique) onto an open spot in any thought; each drop mints fresh box, Tink and wire IDs so multiple copies never collide.
- **Portable `.blueprint.json` files:** Export any Blueprint as a `.blueprint.json` file, import one in the drawer, or drag and drop a `.blueprint.json` file directly onto a canvas at your cursor.

## Map of the parts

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
