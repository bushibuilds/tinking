---
title: Frameless Fields, Typography & Backdrops
summary: Frameless Tinks, stylable and resizable text, solid and uploaded-image Field backgrounds, label-on-select wires, transparent Boxes, and slash commands.
order: 11
section: Start
---

# Frameless Fields, Typography & Backdrops

In [The Collective](collective.md), thoughts float without card borders or visual clutter. When you tap an Anchor Tink and teleport inside, **Fields follow that exact same frameless logic**: no dot-grids, no tinted card rectangles, and no tinted Box fills — just your typography, images, sketches, and live connections over a clean solid colour or an uploaded background image.

## Solid colour & uploaded-image backgrounds (zero dots)

Every Field starts on a pure, dotless solid surface (`#ffffff` in Light mode, `#000000` / `#111111` in Dark mode). Open **More (`⋯`) → Background** (or call `field_backdrop` over `/mcp`) to customize the atmosphere of your world:

- **Solid colours:** Pick from curated solid presets or any custom `#rrggbb` hex colour. Default Tink ink adjusts automatically (`#111111` on light grounds, `#f5f5f3` on dark grounds) so unstyled words always stay legible.
- **Uploaded background images:** Press **Upload image** to set any photograph, paper texture, painting, or diagram from your device as a full-bleed (`cover` or `contain`) Field background stored right with the Field — with automatic text legibility contrast and one-tap **Clear image** whenever you want to return to a solid colour.

## Frameless Tinks & stylable, resizable text

Tinks have **no card frames, borders, or background washes**. A subtle hairline outline and resize/wire handles appear only when you hover, select, or actively edit a Tink.

Select any Tink to style and scale its typography directly from the contextual dock:

- **Resizable type (`10px` to `96px`):** Scale a single seven-word thesis up into a giant poster headline, or tuck a quiet footnote in small type beside an image.
- **Typefaces:** Switch per-Tink between **`Sans`**, **`Serif`**, and **`Mono`**.
- **Weight, emphasis & alignment:** Toggle **Bold**, *Italic*, and `Left`, `Center`, or `Right` alignment.
- **Custom ink colour:** Pick any `#rrggbb` text colour (overriding the Field's automatic light/dark contrast ink).

Pictures and uploaded visual assets sit completely frameless on the Field, and pressing `D` (or **Create → Sketch**) lets you draw freehand ink strokes directly across the canvas.

## Commands on the first line

Underneath its frameless surface, every Tink is still plain text. Putting a known `/` command or `?` on line 1 wakes it up:

| First line | What the Tink does | Page |
| --- | --- | --- |
| no command | A note: stylable text, checklists `- [ ]`, links, pictures, `$...$` math | [Rich Tinks & `/portal` Connections](rich.md) |
| `/data`, `/table` | Holds a table other Tinks can use | [`/data` and `/table`](data.md) |
| `/compute` | Filters, sorts and adds up a table | [`/compute`](compute.md) |
| `?` | A yes or no that picks a path | [`?` (conditions)](conditions.md) |
| `/ask` | Asks a person, and waits for the answer | [`/ask`](ask.md) |
| `/ai`, `/chat` | Asks an AI | [`/ai` and `/chat`](ai.md) |
| `/claude`, `/codex`, `/agy` | Asks that AI tool | [Claude Code, Codex and Antigravity](harnesses.md) |
| `/sh` | Runs a command on your computer | [`/sh`](sh.md) |

Any other `/word` (aside from the fourteen visual shortcuts on [Rich Tinks & `/portal` Connections](rich.md)) stays a plain note and never runs. Options go in brackets on the first line, such as `/ai [role=reviewer] Check this plan`.

## Output & Wires (labels shown on select)

A Tink that runs keeps what it made — its output — and passes it along outgoing **wires** (`flow`, `yes`, `no`, `context`, `dep`, `loop`, `watch` — see [Boxes & Typed Wires](wires.md)).

Connections draw clean curves between Tinks while **hiding wire labels by default** so the Field never looks like an engineering flowchart. Click or tap any wire to select it and reveal its label, kind, and settings.

Here a note's checklist feeds a `?`. Tick the last box and the `yes` wire lights up:

```field
--- launch
Launch checklist
- [x] tests pass
- [x] page written
- [ ] Collective seeded
--- ready
? not contains("[ ]")
--- go
Open the doors.
--- wait
Not yet.
---
launch -> ready
ready -yes-> go
ready -no-> wait
```

## Transparent Boxes (logical grouping without box backgrounds)

Inside a Field, a **Box** (`Create → Box`) groups related Tinks invisibly — **with no tinted Box background fill or drop shadow**, showing a quiet outline only when hovered or selected. Boxes let you move a cluster together, give an `/ai` Tink inside the Box automatic reading scope over its neighbours, or wire an entire group into an AI prompt at once ([What Your AI Sees](ai-sees.md)).

## Provenance, collaborators & `Adopt`

Every Tink remembers who wrote it and where it came from ([Spatial Git, Collections & `/@handle` Profiles](forking-and-profiles.md)). Collaborator Tinks contributed by other Tinkers appear with a subtle translucent tint and `@handle` provenance tag, and anything runnable from another hand or AI waits safely as a **Proposal** until you press **Adopt** ([Inside a World: Collaborations, Upvotes & Adopt](participate.md) and [Trust & Security Model](trust.md)).
