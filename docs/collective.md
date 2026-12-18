---
title: Collective
summary: Every public thought on one canvas.
order: 10
section: Primitives
---

# Collective

Every public thought on one canvas.

```field sevens
# All 36 rolls
--- rolls (w 300, at 0 0)
/data
[2,3,4,5,6,7,3,4,5,6,7,8,4,5,6,7,8,9,5,6,7,8,9,10,6,7,8,9,10,11,7,8,9,10,11,12]
--- all (sage, w 140, at 1 0)
/compute count
--- sevens (sage, w 140, at 1 1)
/compute filter value = 7 | count
--- lucky (w 140, at 2 1)
? value > 5
--- yes (butter, w 140, at 3 1)
7 is the likeliest.
---
rolls -> all
rolls -> sevens
sevens -> lucky
lucky -yes-> yes
```

## Rules

- The Collective is tinking.app's front page. Each Tink on it is the [anchor](anchor.md) of someone's public thought; a tap steps inside, **←** comes back.
- **Now** shows everyone's public thoughts, the ones with the most recent life nearest the middle: a change, or other people's upvotes, comments and re-tinks in the last two days. **Following** shows the people you follow. **Collections** shows public collections.
- **Search** finds public Tinks, and your own private ones when you are signed in, newest first, with people and collections that match. Pictures are found by their file name.
- The dice in the corner lay the same Tinks out anew and fly to one. While searching, a roll flies to a random match.
- Inside a thought the corner holds a toy, a spinner or a butterfly; a long press, or the up and down arrows, swaps them. **Settings** → **Fidgets** moves them right or left, or turns them off.
- A Tink's sheet (press and hold it; on a computer its **⋯**): **Re-tink**, **Open**, **Near this**, **Paths**, **Copy link to this Tink**, **More like this**, **Less like this** and **Follow** (signed in), and why it is where it is.
- **Near this**: up to 8 thoughts and collections linked to this one, each with its reason. **Paths**: where the Tink came from and where it went on to ([Re-tink](retink.md)).
- **More like this** and **Less like this** change only what you see. **Settings** → **Your taste** lists both.
- On a public thought a visitor can upvote it or a Tink, comment, re-tink and copy its address; its menu has **Story**, which replays how the thought grew.
- Paying buys no place on the Collective.
- Blocked people's Tinks do not show.

## With

- [Share](share.md): what makes a thought public.
- [Re-tink](retink.md): taking a Tink from it.
- [Anchor](anchor.md): what shows.

## Keys

| Do | Computer | Phone |
| --- | --- | --- |
| Step inside | Click a Tink | Tap a Tink |
| A Tink's sheet | **⋯** when pointing at it, right-click, or **Shift F10** | Press and hold it |
| Roll the dice | Throw or click them, or **Enter** | Throw or tap them |
| Swap the toy | **↑** or **↓** | Press and hold it |
