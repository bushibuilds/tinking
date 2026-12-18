---
title: Box
summary: A frame round Tinks; they move with it.
order: 5
section: Primitives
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
- A box's **Style**, on its colour pill:

| Row | Choices | First |
| --- | --- | --- |
| Line | Solid, Dashed, Dotted, None | Solid |
| Weight | Thin, Medium, Thick (1, 2, 3 px) | Thin |
| Corners | Rounded, Square | Rounded |
| Fill | Off, Soft (a wash of its colour) | Off |

- An AI sets the same with `field_put_box` or `field_batch`: `border: {"line": "dashed", "weight": "medium", "corners": "square", "fill": "soft"}`. Only the keys named change; `null` puts the defaults back.

## With

- [Wire](wires.md#from-a-box): from a box.
- [/ai](ai.md): what an AI Tink in a box reads.
- [Style](style.md): the box's own.

## Keys

| Do | Computer | Phone |
| --- | --- | --- |
| New box | **B** or **Create** → **Box**, drag it out, then **Box title** and **Add box** | **Create** → **Box**; at tinking.app a Tink's menu → **More** → **Put in a box**, or several selected, **More** → **Put N Tinks in a box** |
| Rename | Double-click its title, or **Rename** | Double-tap its title, or **Rename** |
| Colour, lock, delete | **Colour**, **Lock** (**L**), **Delete** in the dock | the same |
| Style | **Style** on its colour pill | the same |
