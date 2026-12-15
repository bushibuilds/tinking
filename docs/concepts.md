---
title: Frameless Tinks, Typography & Backdrops
summary: Every Tink is a Tink (the anchor, Go deeper, Open), frameless Tinks, stylable and resizable text, solid and uploaded-image backgrounds, label-on-select wires, bordered Boxes you can style, and slash commands.
order: 11
section: Start
---

# Frameless Tinks, Typography & Backdrops

In [The Collective](collective.md), thoughts float without card borders or visual clutter. When you tap an anchor Tink and teleport inside, **the thought behind it follows that exact same frameless logic**: no dot-grids, no tinted card rectangles, and no tinted Box fills unless you ask for one — just your typography, images, sketches, and live connections over a clean solid colour or an uploaded background image.

## Tinks and depth

Every Tink is a Tink, however deep it sits.

- **The anchor:** the first Tink made in a thought is its anchor: it sets the stage, and its first line is the heading in the top bar. To choose another, select a Tink and pick **Make this the anchor** in its menu (Undo puts the old one back). If the anchor is deleted, the oldest Tink left takes its place. On the canvas, the anchor shows a quiet **Anchor** label only when you point at it or select it.
- **Go deeper:** pick **Go deeper** in any Tink's menu. A new thought opens behind it, its anchor a copy of that Tink (words, style and files, with where it came from). The Tink you started from becomes a **deep Tink**: two thin outlines stacked behind it and, in a corner, how many Tinks are behind it.
- **Open:** press that count, or **Open** in the deep Tink's menu, to go in. The browser's back button, or **←** next to the heading, comes back.

For developers: a thought is stored as a Field (`.field.json`, `/@handle/field` links, the `field_*` MCP tools). The chosen anchor is the document's `anchorTinkId` (`field_read` names the anchor, `field_batch` and `field_put_card` take `anchor`), and a deep Tink keeps what it opens in `meta.deep`, the same id a `[[field:…]]` portal names.

## Solid colour & uploaded-image backgrounds (zero dots)

Every thought starts on a pure, dotless solid surface: the ground, `#f6f5f0` in Light and `#000000` in Dark, the same colour as the Collective and every other page. Open **More (`⋯`) → Background** (or call `field_backdrop` over `/mcp`) to customize the atmosphere of your world:

- **Solid colours:** Pick from curated solid presets or any custom `#rrggbb` hex colour. Default Tink ink adjusts automatically (`#111111` on light grounds, `#f5f5f3` on dark grounds) so unstyled words always stay legible.
- **Uploaded background images:** Press **Upload image** to set any photograph, paper texture, painting, or diagram from your device as the thought's background, stored right with it — with automatic text legibility contrast and one-tap **Clear image** whenever you want to return to a solid colour. The picture is fixed to the screen: panning and zooming never move or scale it. Show it four ways: **Fill** (the default, covering the screen), **Fit** (whole, on its own colour), **Framed** (whole, inside a 24px margin with a thin frame) or **Tiled** (repeated at its natural size). In the document these are `fit: "cover"`, `"contain"`, `"framed"` and `"tiled"`. While a device asks for less motion, an animated GIF background shows as its own average colour.

## Frameless Tinks & stylable, resizable text

Tinks have **no card frames, borders, or background washes**. A subtle hairline outline and resize/wire handles appear only when you hover, select, or actively edit a Tink.

A Tink's look lives in one place, **Style**: the same sheet opens from the editor (next to Cancel and Save), from a selected Tink (Style in its dock) and from the Tink's `⋯` menu. Every change shows at once. On a phone it is a bottom sheet; on a desk a small popover by the button.

- **Colour:** paper, sky, butter, sage, peach or lavender.
- **Font:** Classic, Typewriter, Strong, Serif, Neon or Marker, each name drawn in its own look.
- **Behind:** None, Solid, Soft or Outline.
- **Ink:** seven colours or any `#rrggbb` (overriding the automatic light/dark contrast ink).
- **Size (`10px` to `96px`):** A− and A+; the number takes it back to the usual size.
- **Align:** Left, Centre or Right.
- A button Tink has Font, Text, Shape, Size, Fill and its Link instead.

The editor's text box always shows plain words; the style is on the Tink.

Pictures and uploaded visual assets sit completely frameless, and pressing `D` (or **Create → Sketch**) lets you draw freehand ink strokes directly across the canvas.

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

Connections draw clean curves between Tinks while **hiding wire labels by default** so a thought never looks like an engineering flowchart. Click or tap any wire to select it and reveal its label, kind, and settings.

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

## Bordered Boxes (a frame you style)

Inside a thought, a **Box** (`Create → Box`) groups related Tinks inside a thin 1 px border in the Box's colour (the ink, faint, for an uncoloured Box), with rounded corners, no fill and its title on top. Boxes let you move a cluster together, give an `/ai` Tink inside the Box automatic reading scope over its neighbours, or wire an entire group into an AI prompt at once ([What Your AI Sees](ai-sees.md)).

Select a Box: beside its colours, **Style** opens four choices for that Box alone.

| Choice | Words | Default |
| --- | --- | --- |
| Line | Solid, Dashed, Dotted, None | Solid |
| Weight | Thin, Medium, Thick (1, 2, 3 px) | Thin |
| Corners | Rounded, Square | Rounded |
| Fill | Off, Soft (a faint wash of its colour) | Off |

The style is saved with the thought (as the box's `border`), goes back and forward with Undo and Redo, travels in a downloaded `.field.json` and a published thought, and an AI can set it: `field_put_box` and `field_batch` take `border: {"line": "dashed", "weight": "medium", "corners": "square", "fill": "soft"}`. Only the keys named change; an unknown value is ignored; `"border": null` puts the default back.

## Provenance, collaborators & `Adopt`

Every Tink remembers who wrote it and where it came from ([Spatial Git, Collections & `/@handle` Profiles](forking-and-profiles.md)). Collaborator Tinks contributed by other Tinkers appear with a subtle translucent tint and `@handle` provenance tag, and anything runnable from another hand or AI waits safely as a **Proposal** until you press **Adopt** ([Inside a World: Collaborations, Upvotes & Adopt](participate.md) and [Trust & Security Model](trust.md)).
