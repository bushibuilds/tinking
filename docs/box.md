---
title: Box
summary: A frame round Tinks; they move with it.
order: 5
section: Primitives
also: collapse, expand, fold, focus, present, blueprint, sketch
---

# Box

A frame round Tinks; they move with it.

```field box
# A box
--- a (w 140, at 0 0)
/data
| x | n |
| --- | --- |
| a | 3 |
| b | 4 |
--- b (sage, w 140, at 1 0)
/compute sum n
--- c (lavender, w 200, at 2 0)
/ai Name a colour for this number
---
a -> b
box Inputs: a, b
Inputs -context-> c
```

## Rules

- A box has a title and a colour, and holds the Tinks inside its frame.
- Moving a box moves its Tinks, except locked ones. A locked box stays where it is.
- Deleting a box keeps its Tinks and deletes the wires from it.
- A wire can start at a box, never end at one. A `context` wire from a box gives an AI Tink every Tink inside, top to bottom, then left to right; any other kind but `loop` runs its Tink again when a Tink in the box changes ([Wire](wires.md#from-a-box)).
- An AI Tink inside a box reads the other Tinks in that box ([/ai](ai.md#what-it-reads)).
- **Sketch a box:** In [Sketch](style.md#sketch) mode (**D**), sketching a closed loop or rectangle round Tinks shows a one-tap **Turn into Box** chip that converts the hand-drawn contour into a box in the pen's closest colour holding those unboxed Tinks.
- **Collapse and expand (`▾` / `▸`):** Pressing **▾** in a box's header folds it into a compact summary card on the canvas showing its title, Tink count, a live status dot when any Tink inside is running, queued or in error, and a preview of what is inside. Pressing **▸** or double-clicking the collapsed card opens it back to its full size. Moving a collapsed box still moves all of its Tinks with it, and Tinks inside a collapsed box stay in scope for wires and AI prompts.
- **Boundary wire routing:** While a box is collapsed, internal wires stay tucked away, and any wire connecting a Tink inside the box to the rest of the thought routes to the collapsed box's edge.
- **Focus into box (`⤢`):** Pressing **⤢** in a box's header frames the camera directly onto that box.
- **Present a box:** Selecting a box and pressing **Present** (or **Shift P**) opens [Present mode](reference.md#present-mode) for that box: **Deck** view steps slide by slide through its Tinks along internal wires and reading order, while **Brief** view renders the box as a continuous linear document with one-click **Copy Markdown**.
- **Save as Blueprint:** Selecting a box and pressing **Blueprint** saves the box, its Tinks and its internal wires as a reusable [Blueprint](reference.md#blueprints-and-starter-recipes) (sanitized of AI session IDs, local `cwd=` paths and command outputs so every copy starts clean). Drop saved Blueprints or built-in **Starter Recipes** onto any thought from **More** → **Blueprints** (**Shift B**), or export and drag `.blueprint.json` files onto a canvas at your cursor.
- A box's **Style**, on its colour pill:

| Row | Choices | First |
| --- | --- | --- |
| Line | Solid, Dashed, Dotted, None | Solid |
| Weight | Thin, Medium, Thick (1, 2, 3 px) | Thin |
| Corners | Rounded, Square | Rounded |
| Fill | Off, Soft (a wash of its colour) | Off |

- An AI sets the same with `field_put_box` or `field_batch`: `border: {"line": "dashed", "weight": "medium", "corners": "square", "fill": "soft"}`, and `collapsed: true` or `false`. Only the keys named change; `null` puts the border defaults back.

## With

- [Wire](wires.md#from-a-box): from a box, and boundary wires when collapsed.
- [/ai](ai.md): what an AI Tink in a box reads.
- [Style](style.md): the box's own, and sketching a loop to make a box.
- [Explore the Collective](explore.md#present-a-thought): Deck and Brief views in Present mode.
- [Make a thought](make.md#reuse-patterns-with-blueprints): Blueprints and Starter Recipes.

## Keys

| Do | Computer | Phone |
| --- | --- | --- |
| New box | **B** or **Create** → **Box**, drag it out, then **Box title** and **Add box** | **Create** → **Box**; at tinking.app a Tink's menu → **More** → **Put in a box**, or several selected, **More** → **Put N Tinks in a box** |
| Sketch a box | In **Sketch** (**D**), draw a closed loop round Tinks, then press **Turn into Box** | the same |
| Collapse or expand | **▾** / **▸** in its header, or double-click a collapsed box | **▾** / **▸** in its header, or double-tap a collapsed box |
| Focus into box | **⤢** in its header | the same |
| Present box | Select it, press **Present** or **Shift P** | Select it, tap **Present** |
| Save as Blueprint | Select it, press **Blueprint** | Select it, tap **Blueprint** |
| Blueprints and recipes | **Shift B**, or **More** → **Blueprints** | **More** → **Blueprints** |
| Rename | Double-click its title, or **Rename** | Double-tap its title, or **Rename** |
| Colour, lock, delete | **Colour**, **Lock** (**L**), **Delete** in the dock | the same |
| Style | **Style** on its colour pill | the same |
