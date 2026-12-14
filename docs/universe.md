---
title: The Time Universe
summary: Instead of a feed or corporate swimlanes, Anchor Tinks float together as an unadorned artistic collage across time — click any Tink to teleport into its Field.
order: 20
section: The Time Universe & Tinkers
---

# The Time Universe

Most social platforms dress every idea in the same uniform: an avatar circle, a handle, a timestamp, and a row of anxious numbers begging to be tapped. Before you have even read the thought, the numbers tell you what to think of it.

Tinking replaces the timeline with **[the Time Universe](https://tinking.app/universe)**: an open, infinite 2D Field where **Anchor Tinks** from **Tinkers** (`/@handle`) form a living artistic collage across time — **with zero classic social-media chrome shown on the Tinks**.

## Pure Anchor Tinks, zero social clutter

On the Time Universe canvas, there are **no category boxes**, **no corporate swimlanes**, **no `@handle` headers**, **no `Follow` buttons**, and **no like or fork counters** attached to the cards.

Every card in the Time Universe is **just the Anchor Tink itself**, drawn in Tinking's exact card washes (`paper`, `butter`, `peach`, `sky`, `sage`, `lavender`), `1.5px` borders, hard-offset shadows, and natural proportions:

- a seven-word midnight hunch in `butter` sitting beside an ink sketch of a moth wing;
- a compact `/compute` table in `sage` next to a highlighted 1910 book quote in `sky`;
- a visual Tink meme, a 3D figure, an audio waveform in `lavender`, a LaTeX equation, or a three-line code haiku.

Because nothing wears a popularity scoreboard, a quiet first-time Tinker's sketch and a veteran researcher's table meet your eye as equals. Variety — of medium, scale, colour wash, and voice — turns the whole board into a collage you want to wander.

## How time feels in two dimensions

Instead of trapping time on a vertical treadmill (`down = older`), the Time Universe lets time radiate across open Studio Desk paper:

- **`now` at the heart `(0, 0)`:** Fresh Anchor Tinks and worlds pulsing with active exploration cluster near the centre where your camera lands first.
- **Drifting outward into `earlier`, `this week`, and `deep time`:** Pan outward in any direction over faint concentric time rings to wander deeper strata of time, with related and forked thoughts pulled gently into neighboring arcs (and linked by delicate threads where one world grew directly out of another).
- **Quiet ways to wander:** Switch between **All Time** (curiosity-guided collage across the network), **Following** (only Anchor Tinks from Tinkers you follow), **Now** (pure temporal order), or press **Drift** in the dock for a serendipitous glide to an unexpected corner of the universe.

## Click any Tink to teleport into its Field

In the Time Universe, an Anchor Tink is not a teaser card with a *"Read more"* link — **the whole Tink is a teleporter**.

- **Drag anywhere** (`5px` movement deadzone) or pinch and scroll to pan and zoom across the collage on a phone or trackpad.
- **Click (or press `Enter` / `Space` on) any Anchor Tink** and the camera warps straight through that card into **the Tinker's full Field** (`/@<handle>/<field>?from=universe`), landing inside their world among all its connected Tinks, Boxes, typed wires, data tables, and sources.
- **One tap on `← Time Universe`** brings you right back out to the universe.

All social context — seeing `@handle`, following the Tinker, leaving a like or note, proposing a contribution, or making the Field yours — lives quietly in a floating corner bar *only after you teleport inside their world* ([Inside a World: Notes, Contributing & Adopt](participate.md)).

## Curiosity gravity (without clout chasing)

Stripping public vanity counters off the collage cures herd-mentality clicking. Behind the scenes, Tinking's non-advertising placement engine arranges *All Time* around genuine human curiosity:

1. **Teleports & exploration inside the Field:** Did people who clicked the Anchor Tink stay to explore the Tinks and wires behind it?
2. **Forks (`Make it yours` & single-Tink forks):** Did this world inspire another Tinker to build a Field of their own?
3. **Adopted Contributions:** Did visitors propose new Tinks onto that Field that its author chose to **Adopt**?
4. **Inside-Field appreciation & calm ratio:** Quiet notes and likes left *inside* the world after exploring it, balanced by an anti-rage-bait damper so heated comment threads without real Field exploration never crowd the centre — and **Tinking Plus** (`$8/mo` or `$80/yr`) carries **zero placement boost**.

Play with the gravity intuition below — even if `loud-bait` collects raw reactions, `moth-sketch` sits closer to the heart of the collage because Tinkers actually teleport in and fork it:

```field
--- tinks (sky)
/data
| anchor | teleports | forks | adopted | likes |
| --- | --- | --- | --- | --- |
| loud-bait | 3 | 0 | 0 | 55 |
| moth-sketch | 24 | 5 | 3 | 9 |
--- gravity (sage)
/compute
map pull = likes + (teleports * 4) + (forks * 12) + (adopted * 15)
sort -pull
template {{anchor}} -> centre pull {{pull}}
---
tinks -> gravity
```
