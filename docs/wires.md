---
title: Wire
summary: Carries what one Tink makes to another.
order: 4
section: Primitives
also: live, static, splice, snap, chain
---

# Wire

Carries what one Tink makes to another.

```field a-to-b
# A to B
--- a (w 200, at 0 0)
/data
| x | n |
| --- | --- |
| a | 1 |
| b | 2 |
| c | 3 |
--- b (sage, w 200, at 1 0)
/compute sum n
--- c (w 200, at 1 1)
? value > 10
--- big (butter, w 200, at 2 1)
More than ten.
---
a -> b
b -> c
c -yes-> big
```

## Rules

- A wire goes from a Tink, or from a box, to a Tink. It never ends at a box.
- Its kind decides what goes along it and when the Tink at the end runs. There are seven: `flow`, `context`, `yes`, `no`, `dep`, `loop`, `watch`.
- A new wire is `flow`. From a box it is `context`. From a `?` Tink the first is `yes`, the second `no`, and any after that `yes`.
- A wire from a Tink back to itself must be `loop`.
- A wire you draw carries at once. A wire an agent drew carries nothing until a person adopts it ([Trust](trust.md#arming)). A `context` wire carries whoever drew it.
- Two or more wires that carry input into one Tink give it a list: one item for each. A source with no output adds nothing.
- An edit runs every step after it again at once (`/data`, `/compute`, `?`, notes). An `/ai`, `/chat` or `/sh` Tink after it is a static reference by default (marked STALE at zero cost until you click **Run**), and runs automatically on upstream updates only through a `watch` wire or when [**⚡ Live**](#live-and-static-wires) is turned on for that wire.
- A wire leaves and enters on the sides of its Tinks that face each other: left and right when they are further apart across than up and down, else top and bottom. A wire from a Tink to itself goes from its right side round to its right side. Sides change how a wire is drawn, never what it does.
- A wire's label shows when the wire is selected, or always with **Show all labels**.

### The seven kinds

| Kind | Carries | The Tink at the end runs |
| --- | --- | --- |
| [flow](#flow) | the source's output, as input | when the source changes (a step); an AI Tink is marked STALE |
| [context](#context) | the source's words, as background for an AI | never because of the wire |
| [yes](#yes-and-no) | a `?` Tink's input, when its answer is yes | as flow, only on yes |
| [no](#yes-and-no) | a `?` Tink's input, when its answer is no | as flow, only on no |
| [dep](#dep) | nothing | once the source has no open checkbox, has run if it runs, and is answered if it is an `/ask` |
| [loop](#loop) | the source's output, back to an earlier Tink | again, in a Run, until its rule stops it |
| [watch](#watch) | the source's output, as input | whenever the source changes, AI Tinks too |

### flow

Passes the source's output to the target as its input. Two flows into one Tink make a list.

```field two-in
# Two in, one out
--- odd (w 150, at 0 0)
/data
| x | n |
| --- | --- |
| a | 1 |
| b | 3 |
| c | 5 |
--- even (w 150, at 0 1)
/data
| x | n |
| --- | --- |
| d | 2 |
| e | 4 |
--- both (sage, w 150, at 1 0)
/compute count
---
odd -> both
even -> both
```

### context

Gives an AI Tink the source's words to read, and starts nothing.

- From a box it gives every Tink in the box, top to bottom, then left to right.
- From a `/chat` Tink it also gives the chat's latest answer.
- When an `/ai` or `/chat` Tink reads its wired scope (`[wired]` or an incoming `context` wire), it follows the connected chain of wires out from each `context` source across hops (handling loops without repeating a Tink), and stops at any other `/ai` or `/chat` Tink past the first hop so sibling prompts sharing a source Tink stay separate. The **Wired (N)** pill shows the live count of connected Tinks (and pictures) before running ([/ai](ai.md#what-it-reads)).
- Each Tink given this way is cut to 800 characters. Everything else one AI Tink reads is cut so that it, its own words and its input stay within 32,000. The input itself is never cut.
- Into a `/compute` or `?` it carries nothing.
- An AI Tink that has run is marked STALE when a context source changes.

```field context
# Background
--- rule (w 220, at 0 0)
Answer in exactly three words.
--- q (lavender, w 220, at 1 0)
/ai What is the colour of the number 7?
---
rule -context-> q
```

### yes and no

Leave a `?` Tink. The one that matches its answer carries the `?` Tink's input on; the Tinks on the other are skipped. A plain `flow` out of a `?` with no `yes` wire counts as `yes`. See [?](conditions.md).

### dep

The target waits while the source has an unticked checkbox (`- [ ]`), while a source that runs has not run yet, and while the source is an `/ask` with no answer or a `?` fed by one. It passes nothing. While it waits the Tink says "Waiting: a Tink wired into it by dep is not done."

```field dep
# Both boxes first
--- gate (w 200, at 0 0)
- [x] A
- [ ] B
--- answer (sage, w 160, at 1 0)
/compute calc 6 * 7
---
gate -dep-> answer
```

### loop

Goes back from a later Tink to an earlier one, so the Tinks between run again. Its label is its rule:

| Label | Means |
| --- | --- |
| `max:3` | at most 3 passes; with no `max`, 3; the least is 1, the most 8 |
| `until: unchanged` | stop when the source's output is the same as on the pass before |
| `until: [x]` | stop when every checkbox in the source is ticked, or its output contains `[x]` |
| `until: <condition>` | stop when the condition is true of the source's output ([expressions](conditions.md#the-expression-language)) |
| `max:3 until: contains('OK')` | whichever comes first |

- A loop goes round only in a Run, and when an AI Tink in it finishes. An edit never sends it round.
- Each pass feeds the source's output into the target, after whatever flows into the target.

```field loop
# Until OK
--- write (lavender, w 230, at 0 0)
/ai Write a four-word line about the number 7
--- judge (lavender, w 230, at 1 0)
/ai Reply OK if the line has exactly four words, else say what is wrong.
---
write -> judge
judge -loop-> write "max:3 until: contains('OK')"
```

### watch

Runs the target whenever the source changes, and passes its output as input. Into a step it is `flow`. Into an AI Tink it is the wire that makes the AI run with no Run pressed.

- For AI Tinks: one change starts at most 4 watched runs across the thought, and one runs from a watch at most twice in 30 seconds. Past either, it is marked STALE and says to click Run. Steps are not limited.
- In a Run a `watch` wire carries nothing: give a Tink the input it always needs with `flow`.

```field watch
# Watched
--- n (w 150, at 0 0)
/data
| x | n |
| --- | --- |
| a | 2 |
| b | 3 |
--- total (sage, w 150, at 1 0)
/compute sum n
---
n -watch-> total
```

### From a box

A wire can start at a box. Only `context` carries anything out of it: the words of every Tink inside. Any other kind but `loop` runs its Tink again when a Tink in the box changes. A wire from a box cannot be reversed. While a box is collapsed, wires inside it stay tucked away and any wire between a Tink inside the box and the rest of the thought routes to the collapsed box's edge ([Box](box.md)).

### Live and static wires

Clicking a selected wire (or right-clicking a wire) opens its pill, where **⚡ Live** can be turned on or off.

- **Static reference (default):** A wire into an `/ai`, `/chat` or `/sh` Tink does not start a run when an upstream Tink changes. If the target has already run, it is marked STALE at zero cost until you click **Run**.
- **Live (`⚡`):** Turning **Live** on makes an armed wire reactive. Whenever its upstream Tink (or a Tink inside its upstream box) updates, an adopted target Tink runs automatically. Cycles between two live-wired Tinks stop after one hop so they never loop on their own.

### Snap-wiring and splicing

- **Snap-wire on drop:** Dragging a single Tink onto one of another Tink's four side handles highlights that port, snaps the Tink beside that side without overlap, and wires them together in one motion. Dropping on the right or bottom handle wires out into the dropped Tink; dropping on the left or top handle wires the dropped Tink in.
- **Drag onto a wire to splice:** Dragging a single Tink onto an existing wire highlights the wire and splices the Tink in between (`A -> B` becomes `A -> Tink -> B`), keeping the wire's kind and label.

## With

- [Box](box.md): a wire from a box reads every Tink in it.
- [/data](data.md) and [/compute](compute.md): rows in, a number out.
- [?](conditions.md): `yes` and `no`.
- [/ask](ask.md): an answer sent down a wire.
- [/ai](ai.md): `context`, `watch`, `loop`.
- [Trust](trust.md#arming): wires an agent drew.

## Keys

| Do | Computer | Phone |
| --- | --- | --- |
| Draw a wire | Drag from a Tink's side circle to another Tink | Select a Tink, drag the handle at its side to another |
| Snap and wire | Drag a Tink onto one of another Tink's four side circles | the same |
| Splice into a wire | Drag a single Tink onto an existing wire | the same |
| Wire the selected Tink | **Wire** in its bar, or **W**; then press the other Tink | **Wire** in the dock; then tap the other Tink |
| A new Tink at the end | Drag from a side circle to empty space | |
| A wire from a box | Drag from a box's side circle, or drop a wire on a box | Wire a Tink, then tap a box |
| Select a wire | Click it | Tap it |
| Wire settings | Click the selected wire again, or right-click a wire | Tap the selected wire again, or **Kind** in the dock |
| Change its kind | A kind in Wire settings (it saves at once) | the same |
| Live auto-run | **⚡ Live** in Wire settings | the same |
| Label or rule | **Label or rule**, then Enter or **Apply** | the same |
| Every label at once | **Show all labels** in Wire settings (this thought, this browser) | the same |
| Reverse | **R**, or **⇄ Reverse** | **Reverse** in the dock |
| Delete | **Delete** | **Delete** in the dock |
| Stop wiring | **Esc**, or **W** again | **Cancel** |
