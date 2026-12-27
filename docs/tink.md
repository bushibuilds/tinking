---
title: Tink
summary: A card of plain text.
order: 1
section: Primitives
---

# Tink

A card of plain text.

```field four-tinks
# Four Tinks
--- note (w 190, at 0 0)
A
--- list (w 190, at 1 0)
- [x] one
- [ ] two
--- table (w 190, at 2 0)
/data
| x | n |
| --- | --- |
| a | 4 |
| b | 5 |
--- sum (sage, w 190, at 3 0)
/compute calc 2 + 2
```

## Rules

- A Tink holds words, or a [picture, video, sound or file](picture.md) with words or without.
- A Tink is plain text, and its first line decides what it is; a note that holds a `compute` fence is a `/compute`. With nothing special there it is a note. A `/` word or a `?` at the start makes it one of the [kinds](kinds.md); any other `/word` stays a note and never runs.
- A note draws a few things itself: `- [ ]` and `- [x]` are boxes to tick, `$...$` is math, a web address on a line of its own is a preview.
- A Tink lives in one [thought](thought.md). Its [re-tinks](retink.md) live in others and remember where they came from.
- Every Tink has an author: its owner, another person, or an agent. What someone else wrote waits for a person to adopt it before it can run ([Trust](trust.md)).
- Pasted onto a thought, in this order: cells from a spreadsheet become a `/data` Tink; files become Tinks; on tinking.app a link to a Tink becomes a [re-tink](retink.md); a web address becomes a link Tink; other words become a Tink, which scrolls when longer than 640 characters or 12 lines.
- Saving a Tink with nothing in it asks to delete it: **Delete card** or **Keep editing**.
- **Esc** closes the editor and keeps the draft; opening the Tink again says "Draft restored" with **Discard**.
- Dragging a single Tink onto an existing wire highlights the wire and splices the Tink in between (`A -> B` becomes `A -> Tink -> B`), keeping the wire's kind and label. Dragging a Tink onto one of another Tink's four side circles snaps it beside that side and wires them together in one motion ([Wire](wires.md#snap-wiring-and-splicing)).
- A locked Tink stays where it is and cannot be resized, and no agent moves or changes it.
- Double-click an edge's handle to reset that size.
- Undo and Redo step back and forward through the thought's changes. At tinking.app an AI connection's Undo, and a member's, take back only their own last change.

## With

- [Thought](thought.md): where Tinks live.
- [Wire](wires.md): one Tink's output into another.
- [Style](style.md): how it looks.
- [Deeper](deeper.md): a thought inside it.
- [Kinds](kinds.md): what a first line can make it.

## Keys

| Do | Computer | Phone |
| --- | --- | --- |
| New Tink | Double-click empty space, **N**, or right-click → **New Tink here** | Double-tap empty space, **Create**, or press and hold empty space → **New Tink here** |
| Edit | Double-click it, or select and **Enter** | Double-tap it, or **Edit** in the dock |
| Save | **⌘ Enter** (Ctrl Enter) | **Save** |
| Close, keep the draft | **Esc** | |
| Move | Drag it | Press and hold, then drag |
| Snap and wire | Drag onto one of another Tink's four side circles | the same |
| Splice into a wire | Drag a single Tink onto a wire | the same |
| Select several | **Shift** click, or **Shift** drag | Press and hold one, then tap the others |
| Its menu | Right-click, **Shift F10**, or **⋯** in its bar | **⋯** on the Tink, or **More** in the dock |
| Duplicate | **⌘ D** (Ctrl D) | its menu → **Duplicate** |
| Present chain | Select a wired Tink, **Shift P**, or its menu → **Present chain** | its menu → **Present chain** |
| Save as Blueprint | Select Tinks, **⋯** → **Save as Blueprint…** | **More** → **Save as Blueprint…** |
| Copy its link | **⌘ C** (Ctrl C) | its menu → **Copy link** |
| Lock | **L** | its menu → **More** → **Lock** |
| Delete | **Delete** | **Delete** in the dock |
| Undo, redo | **⌘ Z**, **⌘ Shift Z** (Ctrl Z, Ctrl Y) | **Undo** in the dock; **More** → **Redo** |
| New chat | **C** | **Create** → **Chat** |
| Every key | **?** | |
