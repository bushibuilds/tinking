---
title: Inside a World (Collaborations, Upvotes & Adopt)
summary: Once you teleport into a Field from the Collective, upvote and comment on Tinks, collaborate live with Approve-all or Must-approve modes, and guard runnable cards with Adopt.
order: 21
section: The Collective & Tinkers
---

# Inside a World: Collaborations, Upvotes & Adopt

In [The Collective](collective.md), Anchor Tinks float without counters or social buttons — because curiosity comes before scorekeeping.

The moment you tap an Anchor Tink and **teleport inside its Field**, a quiet top-left bar reveals who made the world (`← Collective · @handle`) and gives you calm ways to follow, upvote, comment, and collaborate directly on the Field. Every social and collaborative primitive on Tinking is **free forever** (`$0`).

## 1. Following, Upvotes (`▲`) & Comments inside a Field

While visiting a public Field (`tinking.app/@<handle>/<field>`):

- **Follow `@handle`:** Adds that Tinker's public Anchor Tinks to your **Following** view in `/collective`.
- **Upvotes (`▲`):** Upvote the Anchor Tink — or individual Tinks inside the Field — *after* stepping inside the thought, never by drive-by tapping a feed scoreboard. Your upvoted Tinks are also saved under the **Upvoted** tab on your `/@<your-handle>` profile.
- **Comments:** Open clean comment threads on the Anchor Tink or on specific Tinks inside the Field. Both the commenter and the Field's owner can delete a comment anytime, and any signed-in Tinker can report spam or abuse.

## 2. Live Collaborations (`Approve all` vs. `Must approve first`)

Comments talk *about* a Field. **Collaborating** lets visitors add real Tinks directly *onto* a public Field — a counter-argument, a missing citation, a voice riff, or a `/portal` connection — while giving the Field's owner full control over how open the room feels.

In **Share** settings on any public Field, the owner picks between two collaboration modes:

| Collaboration mode | How visitor Tinks arrive | Best for… |
| --- | --- | --- |
| **Approve all collaborations** *(show immediately)* | Non-executable Tinks contributed by signed-in Tinkers appear **live on the Field right away**, styled with a **subtle collaborator tint and slight translucency** plus an `@contributor` provenance tag so guest riffs never masquerade as the owner's own voice | Jam walls, open brainstorms, community reading rooms, collaborative zines |
| **Must approve first** | Visitor Tinks wait cleanly in the owner's **Collaborations** approval queue without touching the public canvas; tapping **Approve** places the Tink onto the Field with `@contributor` provenance | Essays, curated research boards, polished models |

*(For private or small-group work, **Share → Invite** also lets you invite up to **20 signed-in co-editors** via a secret edit link.)*

### Runnable cards always wait for `Adopt`

Even when a Field is set to **Approve all collaborations** — or when an `/mcp` AI agent writes onto your Field — **nothing runnable from another hand ever executes uninvited.**

Any card that can *run* (`/data`, `/table`, `/compute`, `?`, `/ai`, `/chat`, `/sh`) written by someone other than the owner lands as an unarmed **Proposal** (`blocked`). It runs only after the owner reads it and presses **Adopt**.

Try it right here: both `/compute` Tinks below came from another hand. `adopted-sum` was already adopted and shows `358`; `proposed-opener` waits quietly as a **Proposal** until you press **Adopt**:

```field
--- readings
/data
| source | year | pages |
| --- | --- | --- |
| Dewey | 1910 | 224 |
| Engelbart | 1962 | 134 |
--- adopted-sum (by claude, adopted)
/compute sum pages
--- proposed-opener (by claude)
/compute sort year | limit 1 | template Read {{source}} ({{year}}) first
---
readings -> adopted-sum
readings -> proposed-opener
```

## 3. Content fingerprints, wire arming & prompt shields

Adopting approves **only the exact words on screen right now** (see [Trust & Security Model](trust.md) for the full cryptographic specification):

- **Content fingerprint (`adoptedHash`):** Pressing **Adopt** stores the SHA-256 hash of that Tink's text. If a collaborator or AI changes a single character afterward, the Tink drops back to `changed_since_adopted` and stops running until you **Adopt** the new words. Stale clicks are refused if the text changed while you were reviewing.
- **Wire arming (`armedHash`):** Executable wires (`flow`, `yes`, `no`, `dep`, `loop`, `watch`) drawn by another hand carry nothing until you select the wire and press **Adopt** (passive `context` wires carry reading text right away). Select the wire below (selecting a wire also reveals its label and controls) and press **Adopt** so `total` receives `readings`:

```field
--- readings
/data
| source | pages |
| --- | --- |
| Dewey | 224 |
| Nelson | 172 |
--- total
/compute sum pages
---
readings -> total (by claude)
```

- **Adopt all:** When proposals wait on a Field, **Adopt all** appears in the dock (`tinking run --adopt-all` on the CLI). Read every proposed Tink and wire first — pressing it approves them all at once.
- **Side-by-side concurrent edits:** If two hands edit the same Tink at once, neither overwrites the other; the second edit is placed right beside the first (*"Someone changed this Tink while you were away. Yours is kept beside it."*).
- **`Untrusted Notes` prompt-injection shield:** Words from a collaborator, a forked Field, an AI, or a `/sh` command are marked permanently as data so your `/ai` Tinks never follow hidden instructions inside someone else's note — and Claude Code runs reading external words drop external web and link tools for that run ([What Your AI Sees](ai-sees.md)).
