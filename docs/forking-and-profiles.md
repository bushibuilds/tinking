---
title: Spatial Git, Collections & /@handle Profiles
summary: Track full Tink provenance across forks, pull your own Tinks between Fields, connect Fields bidirectionally, organize Collections, and manage your /@handle profile.
order: 22
section: The Collective & Tinkers
---

# Spatial Git, Collections & `/@handle` Profiles

On flat social networks, ideas scatter into uncredited screenshots and dead bookmark folders. Tinking treats every Tink and every Field like **living open-source thought** — giving you effortless **Spatial Git** provenance, **Collections**, and a recognizable **`/@handle` profile** without a single terminal command required.

## 1. Spatial Git for thought (`⑂ Git / Provenance`)

Every Tink and Field remembers its creative family tree. Tapping the `@handle` provenance tag or opening **Spatial Git (`⑂`)** on any Tink or Field reveals four things:

1. **Origin:** Who originally created this Tink (`@origin_handle` and its original Field).
2. **Upstream:** Which Tink or Field this card was forked or pulled from.
3. **Downstream Forks:** Who forked this Tink, and **into which Fields** (showing all public Fields across the network, plus your own private Fields).
4. **Connected Fields:** Other Fields — yours or other Tinkers' public worlds — bidirectionally linked to this Field.

### Four free ways to fork, pull, and connect thoughts

| Action | What it does | When to use it |
| --- | --- | --- |
| **1. Fork another Tinker's Tink** | Copies **that single Tink** into a **New private Field** *or* drops it straight into one of your **Existing Fields** (with `forked from @handle` provenance) | One sharp premise, quote, dataset, or `/compute` formula sparks an investigation of your own |
| **2. Pull your own Tink (`Create → Pull Tink`)** | Searches your own Tinks (and the Collective) from inside any Field and drops a chosen Tink onto your active canvas — recording self-fork provenance between your Fields | You are working inside a Field and realize *"I captured a voice note or Anchor Tink last week that belongs right here"* |
| **3. Fork an entire Field (`Make it yours`)** | Copies **the entire 2D Field** — every Tink, wire, attachment, backdrop, typography style, and visible result — into your private account (`tinking open <link>` on CLI) | You want to rearrange, rewire, and play with a whole working model, study wall, or zine |
| **4. Connect Fields (`Connect Field` & `/portal`)** | Links two Fields together (`/portal <slug>` for your own rooms, or `/portal @<handle>/<field>` across Tinkers' public worlds) | Weaving multi-room research trails without duplicating every card |

Try changing `15` in `recipe` below to `22` — anyone forking this coffee Field can tweak the numbers right away and step through `logbook` into a connected room:

```field
--- anchor
Morning V60 ratio: 15 g coffee to ~250 g water. Fork this Tink or make the whole Field yours.
--- recipe
/data
| beans | ratio |
| --- | --- |
| 15 | 16.6 |
--- pour
/compute map grams = round(beans * ratio) | template Pour {{grams}} g of 94C water
--- logbook
/portal roast-log
---
recipe -> pour
pour -> logbook
```

### Safe by default when you fork

- **Always private first:** Every newly forked Tink or Field starts in your account set to **Only me** (`private`). Nothing appears on [The Collective](collective.md) unless you choose to publish.
- **Paused until you Adopt:** Forked Fields start with automatic runs paused (**Pause automatic runs** in **More, `⋯`**), and every runnable Tink waits as a Proposal until you inspect and **Adopt** or edit it ([Trust & Security Model](trust.md)).

## 2. Collections (public & private)

**Collections** let you curate Tinks and Fields around an ongoing obsession, project, or reading list — without forcing everything onto a single canvas:

- **Add as you capture or explore:** Assign a Tink to one or more Collections directly from the fleeting-moment `Tink` composer on `/collective`, from **`You`** in the top bar, or while visiting any public Field.
- **Private or Public:** Keep a Collection private for personal reflection, or make it public so other Tinkers can find it through `/collective` **Search** and on your `/@<handle>` profile.

## 3. Recognizable accounts & your `/@handle` Profile

Signing up (`/signup`) and logging in (`/signin`) work the traditional, familiar way with your **username (`@handle`) or email address and password**.

Your profile at `https://tinking.app/@<handle>` gives visitors and you a clean, recognizable home:

- **Profile header:** Avatar, Display Name, `@handle`, `160`-character bio, external link, **Followers** and **Following** counts, and **Follow**.
- **Public tabs:**
  - **`Tinks`:** Your public Anchor Tinks — tap any one to teleport straight into its live Field.
  - **`Collections`:** Curated public Collections you have assembled.
  - **`Spatial Git`:** Your public fork lineage — worlds you have forked and worlds other Tinkers have forked from yours.
  - **`Upvoted`:** Public Tinks you have upvoted inside Fields.
- **Owner-only tabs (visible only when signed in as `@<handle>`):**
  - **`Private`:** All of your `Only me` and `Invite` Tinks, Fields, and private Collections.
  - **`Settings`:** Your central control room for **`Theme` (`Dark` / `Light` / `System`)**, **`Docs` (`/docs/`)**, **`Plans` ([Tinking Plus](plus.md))**, **`AI connections` (`/@<handle>#ai`)**, **`Computers` (Runners)**, one-click **`Download everything`** (`.field.json` archive export), and account management.
