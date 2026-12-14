---
title: Forking & /@handle Collages
summary: Fork a single Anchor Tink or make an entire Field yours in one click, and curate your own unadorned Anchor-Tink collage at tinking.app/@handle.
order: 22
section: The Time Universe & Tinkers
---

# Forking & `/@handle` Collages

When you teleport from [The Time Universe](universe.md) into another Tinker's Field, you are never stuck staring through museum glass. Every public thought on Tinking can become building material for your own private desk — and every world you publish adds a new tile to your personal collage at `https://tinking.app/@<your-handle>`.

## Three ways to build on another Tinker's world

All three are **100% free forever** (`$0`):

| Move | What lands in your space | Best when… |
| --- | --- | --- |
| **1. Fork Anchor Tink** *(inside **Make it yours**)* | Copies **just that world's Anchor Tink** into a new private Field in your account | One sharp premise, table, or `/compute` formula sparks a fresh direction of your own |
| **2. Link an inner doorway (`/portal`)** | Places a `/portal <field>` doorway card inside your Field that jumps to a companion room | Splitting a larger investigation across linked rooms under your handle *(cross-handle `/portal @handle/<field>` coming next)* |
| **3. Fork Entire Field** (**Make it yours**) | Copies **the entire 2D Field** — every Tink, Box, wire, attachment, backdrop, and visible result — into your own private account (or into `/app/` when signed out, or via `tinking open <link>`) | You want to rearrange, rewire, and play with an entire working model, study wall, or zine |

Try changing `15` in `recipe` below to `22` — anyone making this coffee Field theirs can tweak the numbers right away and hop into `roast-log` via its inner `/portal` room:

```field
--- anchor (butter)
Morning V60 ratio: 15 g coffee to ~250 g water. Make this Field yours and dial in your grinder.
--- recipe (sky)
/data
| beans | ratio |
| --- | --- |
| 15 | 16.6 |
--- pour (sage)
/compute map grams = round(beans * ratio) | template Pour {{grams}} g of 94C water
--- logbook (paper)
/portal roast-log
---
recipe -> pour
pour -> logbook
```

### Private first, paused until you Adopt, credited in the universe

1. **Private by default:** Every forked Tink or Field starts set to **Only me** (`private`). Break it apart, test wild hunches, or keep it private forever — nothing floats into the Time Universe unless you choose to publish.
2. **Paused & safe:** Imported and forked Fields start with automatic runs paused (**Pause automatic runs** in **More, `⋯`**), and every runnable Tink waits as a Proposal (*"This came from someone else. It will not run until you adopt it."*) until you inspect and **Adopt** or edit it ([Trust & Security Model](trust.md)).
3. **Quiet provenance:** Forked worlds record their parent Field — drawing a delicate thread between your Anchor Tink and theirs in the Time Universe without putting clutter on either card face.

## Your `/@handle` Profile is your personal Time Universe

Your `@handle` (`2` to `31` lowercase letters, digits, and dashes, chosen once at `/signin/name`) is your permanent home at `https://tinking.app/@<handle>`:

- **Your personal Anchor-Tink collage:** Visiting `https://tinking.app/@<handle>` displays a clean Tinker header (display name, `@handle`, `160`-character bio, link, and **Follow**) above **your personal collage of public Anchor Tinks** — unadorned by vanity counters and varied in medium and wash. Clicking any Anchor Tink in your collage teleports the visitor straight into that Field (`/@<handle>/<field>?from=universe`).
- **Your private workshop stays hidden:** Fields set to **Only me** (`private`) or **Invite** never appear on your public `/@<handle>` collage or in the Time Universe. Signed in on your own `/@<handle>` page, you can edit your profile and switch cleanly to managing your private Fields, connected **Computers** (Runners), and **AI connections** (`/@<handle>#ai`).

## You own everything you make

- **One-click archive download:** Press **Download everything** (`/api/account/download`) on your `/@<handle>` page anytime for one portable archive holding every Field as plain-text `.field.json` plus your file list.
- **Clean account deletion:** Deleting your account erases every Field, file, and session immediately and holds `@<handle>` for 90 days against impersonation.
- **Permanence & storage capacity (`Tinking Plus`):** Unlimited Tinks, unlimited Fields, private rooms, and full Time Universe participation are free forever (`$0`, with `1 GB` of file storage). **Tinking Plus** (`$8/month` or `$80/year`) expands storage to `50 GB` (`25 MB` per file) and supports upcoming archival history and custom domains — see [Tinking Plus & Permanence](plus.md).
