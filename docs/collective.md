---
title: The Collective
summary: A dotless open void of frameless Anchor Tinks — shuffle with Doom Dice, glide with thumb-fidget physics, reflect in You, and tap any thought to teleport into its Field.
order: 20
section: The Collective & Tinkers
---

# The Collective

Most social platforms dress every idea in the same uniform: a boxed card, an avatar circle, a timestamp, and a row of anxious numbers begging to be tapped. Before you have even read the thought, the numbers tell you what to think of it.

Tinking replaces the timeline with **[the Collective](https://tinking.app/collective)**: an open, dotless 2D void (`#000000` black or `#ffffff` white) where pure, frameless **Anchor Tinks** from **Tinkers** (`/@handle`) form a living artistic collage across time — **with zero card frames, zero boxes, and zero social-media counters on the outer canvas**.

## Top navigation: `All Time · Following · Now · You` + Search

At the top of [tinking.app/collective](https://tinking.app/collective):

- **`All Time`:** Curiosity-weighted collage across the entire network, radiating outward from fresh active thoughts near `(0, 0)` into deeper time.
- **`Following`:** Only public Anchor Tinks from **Tinkers** you follow.
- **`Now`:** Pure temporal arrival order — the newest thoughts at the heart of the canvas.
- **`You`:** Your personal reflection and capture space right inside the Collective. Filter across **All Your Tinks**, **Private**, **Public**, **Voice & Video**, and your **[Collections](forking-and-profiles.md)** — so sitting down in the evening to revisit a fleeting voice memo or hunch from earlier in the day and opening it as a full Field takes one tap.
- **Search (top right):** Instant live search across **`@tinkers`**, **Tinks**, and **Collections**, jumping directly to any Tinker's profile, Collection, or Field.

## Bottom dock: `Profile · Tink · Dice` (`Doom Dice`)

The Collective's bottom dock holds three focused actions (`Theme` and `Docs` live quietly inside `Profile → Settings` so the canvas stays uncluttered):

1. **`Profile` (left):** Opens your recognizable account and profile at `/@<handle>` (`Tinks`, `Collections`, `Spatial Git`, `Upvoted`, `Private`, and `Settings`).
2. **`Tink` (centre hero):** Opens **Fleeting-Moment Anchor Tink Capture** immediately ([Your First Tink & Fleeting Capture](start.md)) — built to catch a thought in bed, with your kids, or parked in the car via text, webpage link, one-tap **Voice Note**, **Selfie / Camera Video**, or **Photo / File**, always **Private by default** unless you switch it to **Public**.
3. **`Dice` (right — Doom Dice):** Lazy, zero-scroll serendipity. Tapping **Dice** tumbles the die (`doomDice`) and deals a fresh spatial slice of the Collective straight onto your screen — all the pleasure of discovering one more strange thought, without an endless vertical conveyor belt.

## Full-contrast collage, thumb-fidget physics & 1-click teleportation

- **Frameless, full-contrast Anchor Tinks:** Every Anchor Tink floats directly on the dotless canvas with **no card background, no border frame, and no hover colour-fade or dimming**. Naked display typography, bright archival photography, hand-drawn ink sketches, equations, voice waveforms, and compact `/compute` tables share the space at full crisp contrast.
- **Thumb-fidget panning:** Dragging across `/collective` on a phone never accidentally clicks or focuses the Tink your thumb landed on. Panning glides with inertial momentum while nearby Tinks gently deflect a few pixels with tactile spring physics and settle back into place — firing a teleport **only** on an intentional stationary tap (`< 5px`).
- **Tap any Tink to teleport into its Field:** Clicking or tapping an Anchor Tink warps you straight into that Tinker's full Field (`/@<handle>/<field>?from=collective`), centered on that Anchor Tink among all its connected notes, wires, and sources. One tap on **`← Collective`** brings you right back out.

All social actions — seeing `@handle`, **Follow**, **Upvotes (`▲`)**, **Comments**, **Live Collaborations**, and **Spatial Git Forking** — live quietly inside the visited Field's chrome ([Inside a World: Collaborations, Upvotes & Adopt](participate.md)).

## Curiosity gravity (without vanity scoreboards)

Stripping public counters off `/collective` defeats herd-mentality clout chasing. Behind the scenes, Tinking's non-advertising placement engine arranges *All Time* around genuine curiosity:

1. **Teleports & stay depth:** Did Tinkers who tapped the Anchor Tink stay to explore the Tinks and wires inside its Field?
2. **Spatial Git forks (`Make it yours` & single-Tink forks):** Did this thought inspire another Tinker to fork it into a Field of their own?
3. **Approved & live collaborations:** Did visitors build new Tinks onto that Field alongside its author?
4. **Inside-Field upvotes & calm ratio:** Upvotes and comments left *after* stepping inside the world, tempered by an anti-rage-bait calm ratio so heated argument threads without real Field exploration never crowd `(0, 0)` — and **Tinking Plus** (`$8/mo` or `$80/yr`) carries **zero placement boost**.

Play with the gravity intuition below — even if `loud-bait` collects raw reactions, `moth-sketch` sits closer to the heart of the Collective because Tinkers actually teleport in and fork it:

```field
--- tinks
/data
| anchor | teleports | forks | collabs | upvotes |
| --- | --- | --- | --- | --- |
| loud-bait | 3 | 0 | 0 | 55 |
| moth-sketch | 24 | 5 | 3 | 9 |
--- gravity
/compute
map pull = upvotes + (teleports * 4) + (forks * 12) + (collabs * 15)
sort -pull
template {{anchor}} -> collective pull {{pull}}
---
tinks -> gravity
```
