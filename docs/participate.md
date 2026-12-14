---
title: Inside a World (Notes, Contributing & Adopt)
summary: Once you teleport into a Field from the Time Universe, follow its Tinker, leave a note or like, or contribute Tinks safely through Proposal and Adopt.
order: 21
section: The Time Universe & Tinkers
---

# Inside a World: Notes, Contributing & Adopt

In [The Time Universe](universe.md), Anchor Tinks wear zero social-media buttons — because curiosity comes before scorekeeping.

The moment you click an Anchor Tink and **teleport inside its Field**, a quiet corner pill below the top bar reveals who made the world (`← Time Universe · @handle`) and offers calm ways to connect, respond, and build together. Every social action on Tinking is **free forever** (`$0`).

## 1. Quiet connection inside the Field

While visiting someone's public Field (`tinking.app/@<handle>/<field>`):

- **Follow `@handle`:** One tap adds that Tinker's public Anchor Tinks to your **Following** view in the Time Universe.
- **Like (`♥`) & Notes (Comments):** Leave an appreciation mark or open the **Notes** drawer to read and post plain-text comments on that world. You respond *after* stepping inside the thought — never by drive-by tapping a feed counter. Both the commenter and the Field's owner can remove a comment anytime.

## 2. Contributing Tinks onto a public Field (`Proposal → Adopt`)

Notes talk *about* a Field. **Contributing** (`+ Contribute`) lets you offer a real Tink *onto* the Field itself — a missing paper citation, a counter-argument in `peach`, a sharper `/compute` step, or a follow-up question — without ever defacing the author's layout or running unapproved code.

You can collaborate in two ways:

- **Public Contributions (`+ Contribute` on any public Field):** Any signed-in Tinker can propose a Tink onto a public world. Visitor suggestions wait cleanly in the owner's **Contributions** list rather than cluttering the public Field; when the owner taps **Adopt**, the Tink joins the live Field carrying `agent:<contributor>` attribution.
- **Live Co-Editing (`Share → Invite` edit link):** Invite up to **20 signed-in Tinkers** to edit a private or shared Field with you in real time.

One universal engine rule keeps every Field safe across public contributions, invited co-editors, and `/mcp` AI agents alike:

- **Every Tink and wire remembers who wrote it** (`user`, `agent:<name>`, or `imported`).
- **Nothing runnable from another hand ever runs uninvited:** Any card that can *run* (`/data`, `/table`, `/compute`, `?`, `/ai`, `/chat`, `/sh`) written by someone other than the owner lands as a **Proposal** (`blocked`). It runs only after the owner reads it and presses **Adopt**.

Try it right here: both `/compute` Tinks below came from another hand. `adopted-sum` was already adopted and shows `358`; `proposed-opener` waits quietly as a **Proposal** until you press **Adopt**:

```field
--- readings (sky)
/data
| source | year | pages |
| --- | --- | --- |
| Dewey | 1910 | 224 |
| Engelbart | 1962 | 134 |
--- adopted-sum (by claude, adopted, sage)
/compute sum pages
--- proposed-opener (by claude, lavender)
/compute sort year | limit 1 | template Read {{source}} ({{year}}) first
---
readings -> adopted-sum
readings -> proposed-opener
```

## 3. Content fingerprints, wire arming & prompt shields

Adopting approves **only the exact words on screen right now** (see [Trust & Security Model](trust.md) for the full cryptographic specification):

- **Content fingerprint (`adoptedHash`):** Pressing **Adopt** stores the SHA-256 hash of that Tink's text. If a collaborator or AI changes a single character afterward, the Tink drops back to `changed_since_adopted` and stops running until you **Adopt** the new words. Stale clicks are refused if the text changed while you were reviewing.
- **Wire arming (`armedHash`):** Executable wires (`flow`, `yes`, `no`, `dep`, `loop`, `watch`) drawn by another hand carry nothing until you select the wire and press **Adopt** (passive `context` wires carry reading text right away). Select the wire below and press **Adopt** so `total` receives `readings`:

```field
--- readings (sky)
/data
| source | pages |
| --- | --- |
| Dewey | 224 |
| Nelson | 172 |
--- total (sage)
/compute sum pages
---
readings -> total (by claude)
```

- **Adopt all:** When proposals wait on a Field, **Adopt all** appears in the dock (`tinking run --adopt-all` on the CLI). Read every proposed Tink and wire first — pressing it approves them all at once.
- **Side-by-side concurrent edits:** If two hands edit the same Tink at once, neither overwrites the other; the second edit is placed right beside the first (*"Someone changed this Tink while you were away. Yours is kept beside it."*).
- **`Untrusted Notes` prompt-injection shield:** Words from a contributor, a forked Field, an AI, or a `/sh` command are marked permanently as data so your `/ai` Tinks never follow hidden instructions inside someone else's note — and Claude Code runs reading external words drop external web and link tools for that run ([What Your AI Sees](ai-sees.md)).
