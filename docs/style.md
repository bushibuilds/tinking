---
title: Style
summary: How a Tink looks. The words stay plain.
order: 6
section: Primitives
aliases: six-voices=font, something-behind-the-words=behind, draw-on-it=sketch, a-background-of-its-own=background
---

# Style

How a Tink looks. The words stay plain.

```field seven
# Seven
backdrop black
--- neon (neon, size 96, ink #ff5fa2, centre, w 200, at 0 0, phone 0 0, phone w 150, phone size 72)
7
--- serif (serif, size 32, ink white, w 200, at 1 0, phone 1 0, phone w 150)
seven
--- strong (strong, size 28, behind solid, ink yellow, w 200, at 2 0, phone 0 1, phone w 150)
sieben
--- type (typewriter, size 18, ink white, w 200, at 0 1, phone 1 1, phone w 150)
sept
--- marker (marker, size 28, ink #7dd3fc, w 200, at 1 1, phone 0 2, phone w 150)
siete
--- classic (classic, size 20, behind outline, ink white, w 200, at 2 1, phone 1 2, phone w 150)
sette
---
draw amber: loop around neon
```

## Rules

- Style changes how a Tink looks, never its words. The editor always shows the plain words.
- A Tink's Style has six rows:

| Row | Choices |
| --- | --- |
| **Colour** | paper, sky, butter, sage, peach, lavender |
| **Font** | Classic, Typewriter, Strong, Serif, Neon, Marker |
| **Behind** | None, Solid, Soft, Outline |
| **Ink** | Ink, White, Yellow, Red, Blue, Green, Purple, or any colour |
| **Size** | **A−**, the size, **A+** |
| **Align** | Left, Centre, Right |

- Each change shows as it is pressed.
- Pressing a pressed Font, Behind or Ink takes it off. Colour and Align stay as they are: Left is the default.
- **A+** goes up in twos to 24, then in fours to 96. **A−** comes back down to 10. The number between them takes the size off, back to the usual size.
- Fonts are the device's own, so a Tink in Serif or Marker looks a little different on each device.
- A picture on its own, and a terminal, have Colour only.

### Font

- Strong sets the words in capitals.
- Neon glows in the colour of its ink.

### Behind

- **Solid** gives each line a pill in the ink's colour, and turns the words light or dark so they read on it.
- **Soft** is the same pill, see-through.
- **Outline** draws round the letters, in the ink's colour.

```field behind
# Behind
backdrop graphite
--- solid (behind solid, ink #ff5fa2, size 20, w 200, at 0 0)
Solid
--- soft (behind soft, ink #7dd3fc, size 20, w 200, at 1 0)
Soft
--- outline (behind outline, ink white, size 28, w 200, at 2 0)
Outline
```

### Background

A thought's own ground, set by its owner (only the owner sees it) from the thought's menu (its face in the top bar) → **Background**.

- **Default**, then White, Bone, Fog, Sky, Sage, Butter, Rose, Clay, Blueprint, Forest, Graphite, Black, and any solid colour.
- **Upload image…** puts a picture behind the whole thought, shown **Fill**, **Fit**, **Framed** or **Tiled**. **Clear image** takes it away. An animated picture stays still while the device asks for less motion.
- On a dark background, words with no ink of their own turn light.

### Pictures

- A picture dropped, pasted, or pasted as an address becomes a Tink.
- A picture on its own is drawn without a frame. With a line of words as well, it is a Tink with a caption.
- **⋯** → **More** → **Picture only** takes the frame off; **Show Tink** puts it back.
- At tinking.app, **⋯** → **More** → **Describe the picture** keeps a line for people who cannot see it, up to 300 characters.

### Sketch

Drawing on the thought itself, over and around Tinks.

- Six pens: ink, blue, red, green, amber, purple. Ink is light on a dark theme or background, dark on a light one.
- Three sizes: **S**, **M** (the first), **L**.
- **Select** picks up a drawing, or a box dragged round several, to recolour, copy or delete it. **Erase** takes strokes away. **↶ Undo**, **Clear** and **Done**.
- Sketching a closed loop or rectangle round Tinks shows a **Turn into Box** chip that replaces the contour with a [box](box.md) in the pen's closest colour holding those Tinks.

### Where the look goes

The anchor's look is the thought's face: its card on the Collective, its tile on a profile, and the picture a link to it makes in a chat.

## With

- [Anchor](anchor.md): its style is the thought's face.
- [Box](box.md): a box has its own Style: line, weight, corners, fill.
- [Kinds](kinds.md#button): a `/button` has Font, Text, Shape, Size and Fill.
- [Share](share.md): what a link looks like when pasted.

## Keys

| Do | Computer | Phone |
| --- | --- | --- |
| Style the selected Tink | **Style** in its bar, or **S**, or right-click → **Style** | **Style** in the dock |
| Style several | Select them, **Colour** in the dock | Select them, **Colour** in the dock |
| Close Style | **Esc**, or **Style** again | **✕** |
| Background | the thought's menu → **Background** | the same |
| Sketch | **D**, or **Create** → **Sketch** | **Create** → **Sketch** |
| Leave Sketch | **Esc**, or **Done** | **Done** |
| Picture only | **⋯** → **More** → **Picture only** | the same |
