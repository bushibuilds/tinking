---
title: Wires and boxes
summary: Wires pass things between Tinks, and seven kinds decide what passes and when the Tink at the end runs. Boxes keep a group together.
order: 21
section: Make
kind: story
becomes: the one who connects things
says: I see how it fits.
face: mixtape-wall
short: Seven kinds of wire, and boxes.
---

# Wires and boxes

A wall of cards is a pinboard. Draw a line from one to another and it starts doing the counting for you.

A wire joins one Tink (or a box) to another. Its kind decides what goes along it and when the Tink at the end runs: `flow` passes output, `context` gives background to an AI, `yes` and `no` leave a `?`, `dep` waits for a checklist, `loop` repeats, `watch` re-runs on change. A wire you draw is a `flow` wire unless you pick another kind. A wire's label shows only when you select it.

A box is a thin frame round a group of Tinks, with a title on top. Moving the box moves the Tinks in it, and an AI Tink in a box reads the other Tinks in that box ([What an AI sees](ai-sees.md)).

```field mixtape-wall
# A mixtape for the long way home
backdrop forest
--- anchor (marker, size 32, ink white, w 330, at 0 0, phone size 28)
a mixtape for the long way home
--- side-a (at 0 1)
/data
| track | mins |
| --- | --- |
| Rain on the 14 | 4 |
| Corner Shop Waltz | 3 |
| Lights Out, Lisbon | 5 |
--- side-b (at 1 1)
/data
| track | mins |
| --- | --- |
| The Long Way Home | 6 |
| Tuesday Again | 4 |
--- total-a (sage, at 0 2)
/compute sum mins | template Side A: {{value}} minutes
--- total-b (sage, at 1 2)
/compute sum mins | template Side B: {{value}} minutes
---
box Side A: side-a, total-a
box Side B: side-b, total-b
side-a -> total-a
side-b -> total-b
```

Change a track's minutes and its side adds itself up again. Move a box and its Tinks go with it.

> Draw a line and it starts doing the counting.

## The seven kinds

| Kind | What it passes | When the Tink at the end runs |
| --- | --- | --- |
| [flow](#flow) | The source's output, as input | A step (`/compute`, `?`, a note) re-runs when the source changes; an AI Tink is marked Out of date |
| [context](#context) | The source's words, as background for an AI | Never because of the wire; an AI Tink that has run is marked Out of date when the source changes |
| [yes](#yes-and-no) | The `?` Tink's input, when its answer is Yes | As flow, and only on Yes |
| [no](#yes-and-no) | The `?` Tink's input, when its answer is No | As flow, and only on No |
| [dep](#dep) | Nothing | Only once every checkbox in the source is ticked |
| [loop](#loop) | The source's output, back to an earlier Tink | In a Run: again, up to `max` times or `until` a condition is met |
| [watch](#watch) | The source's output, as input | Whenever the source changes, AI Tinks too |

## Drawing a wire

- Drag from the edge of a Tink (each side has a handle that says "Drag to connect") and drop on another Tink.
- Or select a Tink, press Wire in its bar (or `W`), then press the Tink to wire it to.

The new wire is a `flow` wire. Two starts give another kind: from a box it is a `context` wire, and from a `?` Tink the first wire is `yes` and the second `no`.

Press or click a wire to select it: its label shows, and its settings open. This part is changing; here is today. The settings show which Tinks it joins (Tink → Tink) and who drew it, then **Wire type**: **flow →**, **context ⋯**, **dep ☐**, **yes ✓**, **no ✕**, **loop ↻** and **watch ⟳**, each with a line about it. **Label or rule** takes a label (for a `loop` wire, its rule, such as `max:3 until: contains("APPROVED")`). **⇄ Reverse** (`R`), **Delete**, **Adopt** when an agent drew it, and **Apply**. A wire from a Tink back to itself must be a `loop` wire.

### Wire sides

A wire leaves and enters a Tink at one of its four sides. When you drag from a side handle and drop on a side, the wire keeps those sides. Otherwise Tinking picks them from where the Tinks are: down from the bottom into the top when the target is below, up when it is above, out of the left side when it is to the left, and out of the right side into the left side the rest of the time. A `loop` wire with no sides set goes from top to top. Sides change only how the wire is drawn, never what it does.

### Who drew it

A wire you draw is armed: it carries at once. A wire an agent drew is a proposal and carries nothing until you Adopt it; see [Arming](trust.md#arming).

```field
--- crate
/data
| track | mins |
| --- | --- |
| Rain on the 14 | 4 |
| The Long Way Home | 6 |
--- cut (lavender)
/ai Which track would you cut, and why?
---
crate -> cut (by claude)
```

An agent drew this wire. Until you Adopt it, `cut` gets nothing from `crate`, on your computer or anywhere else.

## flow

A `flow` wire passes the source's output to the target as its input. The target is the one that does the work: a `/compute` filters it, a `?` tests it, an AI Tink gets it in its prompt, a `/sh` Tink gets it in `FIELD_INPUT`.

When the source changes, every step after it runs again at once: `/compute`, `?` and notes. An AI Tink after it does not run by itself: it is marked Out of date ("something it depends on changed") and runs when you run it or press Run. That keeps an edit from spending on an AI you did not ask.

When two or more wires flow into one Tink, its input is a list of their outputs, one item for each.

```field
--- side-a
/data
| track | mins |
| --- | --- |
| Rain on the 14 | 4 |
| Corner Shop Waltz | 3 |
--- side-b
/data
| track | mins |
| --- | --- |
| The Long Way Home | 6 |
--- sides (sage)
/compute count
---
side-a -> sides
side-b -> sides
```

## context

A `context` wire gives an AI Tink something to read: the source Tink's words. It passes no output and starts nothing. Wire a note, a brief or a whole box into an AI Tink this way, and the AI reads it as background to its question.

- From a box, it gives every Tink in the box, top to bottom, then left to right.
- An AI Tink with a `context` wire in reads only what is wired to it, unless its options say otherwise ([What an AI sees](ai-sees.md)).
- Each Tink given this way is cut to 800 characters, and everything one AI Tink is given together to 32,000.
- From a `/chat` Tink, it also gives the chat's latest answer.
- Into a `/compute` or `?` Tink it carries nothing: those need a `flow` wire.
- A `context` wire carries whoever drew it, with no Adopt: it gives words to read, not input.

```field
--- for
The tape is for the walk home in November.
--- rule
No song over five minutes. No exceptions, except one.
--- notes (lavender)
/ai Write the sleeve notes in three short lines
---
box Brief: for, rule
Brief -context-> notes
```

This one runs on your computer. There, `notes` reads `for` and `rule` from the box as background and writes the sleeve notes. Edit `rule` after it has run and `notes` is marked Out of date; it does not run again until you run it.

## yes and no

`yes` and `no` wires leave a `?` Tink. The one that matches its answer carries the `?` Tink's input on; the Tinks on the other are skipped. A plain `flow` wire out of a `?` that has no `yes` wire counts as a `yes` wire. The rules are in [Conditions](conditions.md#how-the-path-is-chosen).

```field
--- bag
/data
| thing | packed |
| --- | --- |
| tent | true |
| wellies | false |
--- missing
/compute filter packed = false
--- any-missing
? count > 0
--- remind (peach)
/compute template Still not packed: {{thing}}
--- go (sage)
All packed. Go.
---
bag -> missing
missing -> any-missing
any-missing -yes-> remind
any-missing -no-> go
```

Set `wellies` to `true`: the `no` wire is taken and `go` runs.

## dep

A `dep` wire makes the target wait for the source. The target does not run while the source has an unticked checkbox (`- [ ]`). When the source is a Tink that runs (`/data`, `/compute`, `?`, `/sh`, an AI Tink), the target also waits until the source has run. A `dep` wire passes nothing; while it waits, the target says "Waiting: a checklist wired into it still has open items."

```field
--- before
Before the party
- [x] invitations out
- [ ] playlist finished
--- snacks
/data
| item | qty |
| --- | --- |
| crisps | 3 |
| lemons | 9 |
--- shop (sage)
/compute filter qty < 5 | template Buy more {{item}}
---
snacks -> shop
before -dep-> shop
```

Tick "playlist finished": `shop` runs.

## loop

A `loop` wire goes back from a later Tink to an earlier one, so the Tinks between them run again. Its label is its rule:

| Label | Means |
| --- | --- |
| `max:3` | At most 3 passes in all. With no `max`, 3. The most is 8: a larger number is read as 8 |
| `until: unchanged` | Stop when the source's output is the same as on the pass before |
| `until: [x]` | Stop when every checkbox in the source is ticked, or its output contains `[x]` |
| `until: <condition>` | Stop when the condition is true of the source's output |
| `max:3 until: contains('APPROVED')` | Both: whichever comes first |

The condition uses the [expression language](conditions.md#the-expression-language), with the names a `?` would have for the source's output: `value`, `count`, `text`, and a record's fields.

A loop goes round only in a Run: when you press Run, and when an AI Tink in the loop finishes its step. Editing a Tink never sends it round. On each pass the source's output is fed into the target as input, and the target and every Tink between it and the source run again. When the target also has a `flow` wire in, its input is a list: what flows in, then what came back. An AI Tink in a loop is told which pass it is on.

```field
--- toast (lavender)
/ai Write a two-line toast for a leaving do
--- review (lavender)
/ai Review the toast. Reply APPROVED if it is ready, else list what to fix.
---
toast -> review
review -loop-> toast "max:3 until: contains('APPROVED')"
```

This one runs on your computer. There, a Run writes the toast, reviews it, and sends the review back to `toast` until the review says APPROVED or three passes are done.

## watch

A `watch` wire re-runs the target whenever the source changes, and passes the source's output as its input. Into a step it works like `flow`. Into an AI Tink it is the wire that makes the AI run on its own: when the source changes, the AI Tink is queued and runs, with no Run pressed.

```field
--- snacks
/data
| item | qty |
| --- | --- |
| crisps | 3 |
| lemons | 9 |
--- running-total (sage)
/compute sum qty
---
snacks -watch-> running-total
```

Limits keep a watch from spending without end: one change starts at most 4 watched runs across the thought, and a Tink runs from a watch at most twice in 30 seconds. Past that it is marked Out of date and says to click Run to continue. A thought whose automatic runs are paused marks it Out of date instead of running it.

A `watch` wire acts on changes. In a Run it passes nothing, so give a Tink the input it always needs with a `flow` wire.

```field
--- idea
Song idea: something about the 14 being late on purpose.
--- file (lavender)
/ai File this idea under lyric, melody or title, in one line
---
idea -watch-> file
```

This one runs on your computer. There, every edit to `idea` runs `file` again.

## Wires from a box

A wire can start at a box's title. Two kinds mean something there:

| From a box | Does |
| --- | --- |
| `context` | Gives every Tink in the box to an AI Tink as background |
| `watch` | Runs the target again when any Tink in the box changes |

A `flow`, `yes`, `no`, `dep` or `loop` wire from a box carries nothing. A wire always ends at a Tink, never at a box, and a wire from a box cannot be reversed.

```field
--- dinner
Dinner: the shakshuka.
--- film
Film: whatever wins the vote.
--- text (lavender)
/ai Write tonight's plan as one text message
---
box Tonight: dinner, film
Tonight -context-> text
Tonight -watch-> text
```

The `context` wire gives `text` the box to read; the `watch` wire runs it again when the box changes. This one runs on your computer. There, editing `dinner` or `film` runs `text` again.

## Boxes

Press **B** (or **Create** → **Box**) and drag to draw a box; name it in **Box title** and press **Add box**. Selected, a box has **Rename**, **Colour**, **Lock** and **Delete**. A locked box stays where it is.

Beside its colours, **Style** has four choices for that box alone:

| Choice | Words | Default |
| --- | --- | --- |
| Line | Solid, Dashed, Dotted, None | Solid |
| Weight | Thin, Medium, Thick (1, 2, 3 px) | Thin |
| Corners | Rounded, Square | Rounded |
| Fill | Off, Soft (a faint wash of its colour) | Off |

The style is saved with the thought (as the box's `border`), goes back and forward with Undo and Redo, and an AI can set it: `field_put_box` and `field_batch` take `border: {"line": "dashed", "weight": "medium", "corners": "square", "fill": "soft"}`. Only the keys named change; an unknown value is ignored; `"border": null` puts the default back.

Next: [/data and /table](data.md), where the numbers live.
