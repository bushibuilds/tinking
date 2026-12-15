---
title: Accounts & Cloud Reference
summary: Technical reference for accounts at tinking.app, cloud Fields, Collections, Spatial Git provenance, storage limits, the local Runner protocol, and privacy boundaries.
order: 53
section: Openness & Reference
---

# Accounts & Cloud Reference

`tinking.app` hosts cloud Fields (`https://tinking.app/@<handle>/<field>`), [The Collective](collective.md) (`https://tinking.app/collective`, with `/universe` redirecting automatically), `/@<handle>` profiles and **Collections**, **Spatial Git** provenance, and the cloud MCP endpoint (`https://tinking.app/mcp`). Everything in the Tinking engine also runs without an account: in the browser at [tinking.app/app](https://tinking.app/app/) and locally on disk via `tinking web` and `tinking mcp`.

## Accounts & log-in

You sign up at `tinking.app/signup` and log in at `tinking.app/signin` using your handle (`@name`) or e-mail address and password (while open sign-up is gated during invite beta, `tinking allow` manages the invitation allow-list):

<!-- cli: allow -->

Sessions last 30 days on that device ("Forgot password?" sends a 15-minute reset link). From a terminal, `tinking login` saves your session token in `cloud.json` inside your `~/.tinking` data folder, readable only by you (`--key` is for the service owner):

<!-- cli: login -->

## A Field in the cloud

A cloud Field opens at `https://tinking.app/@<handle>/<field>` on a dotless, frameless canvas supporting stylable/resizable text, solid hex colours, and uploaded background images ([Frameless Fields, Typography & Backdrops](concepts.md)). Every edit saves live across open tabs; if your connection drops briefly, the page buffers edits and sends them on reconnect.

- **Visibility & Live Collaborations:** Every new Tink, Field, and Collection starts **Only me** (`private` — answering strangers identically to a missing Field). **Share** beside the Field's name switches it to **Invite** (secret view link, or live edit link for up to 20 signed-in members) or **Public** (floating its frameless **Anchor Tink** onto [The Collective](collective.md), with your choice of **Approve all collaborations** or **Must approve first** — see [Inside a World: Collaborations, Upvotes & Adopt](participate.md)). None of this requires a paid plan.
- **What runs where:** Pure steps (notes, checklists, `/portal`, `/data`, `/table`, `/compute`, `?`, `/ask`) run directly in the browser and in the cloud. Tinks that need a real computer (`/ai`, `/claude`, `/sh`) run on your own computer via the Runner below (`/chat`, `/codex`, `/agy`, and `/data file:` currently run in `tinking web`).

## Your browser's Fields (automatic move on log-in)

At `tinking.app/app/` (or when capturing fleeting Tinks while signed out), Fields are kept in that browser. The first time you log in, Tinking asks once: *"Move the N Fields in this browser into your account? They stay private."* Choosing **Move them** turns each one into a private cloud Field with all its Tinks, typography styles, backdrops, Boxes, wires, and files intact (keeping a redirect pointer from its old browser address). Choosing **Not these** (useful on a shared computer) leaves them in the browser, with **Move to my account** available individually in the Field menu.

## Run cloud Fields on your computer

Your own computer, signed in with `tinking login`, can execute the `/ai`, `/claude`, and `/sh` Tinks of your cloud Fields. Flip on **Run my cloud Fields on this computer** in `tinking web`, or run:

<!-- cli: runner -->

Your computer connects **out** to `tinking.app` over HTTPS and WebSocket; nothing connects in. When you press **Run** or save a runnable Tink on a cloud Field, the computer fetches the Field and verifies three local rules before running anything:

1. The Field belongs to **your own account** (never a Field where you are only a member or guest collaborator).
2. You wrote the Tink yourself, or you pressed **Adopt** on its exact current text.
3. This computer has your explicit `yes` for this exact Tink text, options, and input — or local Field trust ([below](#run-without-asking)).

Without Field trust, the Tink shows `WAITING FOR YES ON <computer>`. Inspect waiting runs on the local `tinking web` page or via `tinking runner pending` (which reveals hidden control characters, exact `/sh` commands and wired inputs, or AI model and effort), then answer `tinking runner yes <id>`, `yes <id> --always` (paced to once every 2 seconds and 120 runs/hour while text and input stay identical), or `no <id>`. Approvals stay strictly in `runner.json` on that computer.

Each run executes in an isolated empty folder under `runner/<field>/` (at most 4 concurrent runs). `/sh` receives only `PATH`, `HOME` (the run folder), `LANG`, `TERM`, and `FIELD_INPUT`. An AI Tink run via a one-off `yes` runs Claude Code with non-owner text fenced as data and external web tools withheld; its reply lands on the Field as proposed Tinks waiting for your **Adopt**. Remove any computer anytime under **Settings → Computers** on `tinking.app/@<handle>`.

### Run without asking

You can grant hands-free execution on a specific computer (stored only in local `runner.json`; `tinking.app` can never grant or widen it):

```sh
tinking runner trust <handle>/<field-id>          # that Field's AI Tinks
tinking runner trust <handle>/<field-id> --sh     # and its /sh commands
tinking runner trust --all --for 8h               # every Field of yours, for 8 hours
```

Before enabling trust, the CLI warns that anyone accessing your `tinking.app` account could run AI Tinks (and commands, with `--sh`) on that machine without a per-Tink prompt, and waits for you to type `yes`. Pacing caps remain enforced (once per 2s / 120 per hour per Tink; 600 runs per hour per computer). Use `tinking runner trust` to list active grants, `tinking runner trust --off` to revoke, and `tinking runner log` to audit past runs. From a phone, **Ask my computer to trust this Field** in the Tink menu queues a request (up to 10/day) that can only be approved on the computer itself. For headless servers, see [Self-Hosted Server Runner](server.md).

## Quotas & safety limits

| Resource | Limit |
| --- | --- |
| Tinks, Fields & Collections on a Free account | **Unlimited** |
| Total files across your cloud Fields, Free | **1 GB** (`10 MB` per file) |
| Total files across your cloud Fields, [Tinking Plus](plus.md) (`$8/mo` or `$80/yr`) | **50 GB** (`25 MB` per file) |
| Size of one cloud Field | `2,000` Tinks, `2 MB` JSON |
| Text of one Tink | `60,000` characters |
| New Fields created per day (anti-abuse brake) | `100` per account (`50`/day per `/mcp` token) |
| Cloud `/mcp` connections (`/@handle#ai`) | `20` per account; `120` calls/min, `5,000` changes/day each |
| Runner requests & connected computers | `60`/min per Field, `600`/hr per account; `10` computers (`4` concurrent runs each) |

## Static CLI publishing & plans

`tinking publish <field>` uploads a read-only snapshot from disk (currently restricted to the service owner key; regular accounts publish live Fields directly via **Share → Public**). `tinking plan` manages [Tinking Plus](plus.md) subscriptions:

<!-- cli: publish -->

<!-- cli: unpublish -->

<!-- cli: plan -->

## What is private

| Data | Who can see it |
| --- | --- |
| Fields on disk (`~/.tinking`) and signed-out browser Fields (`/app/`) | Only you on that device |
| A cloud Tink, Field, or Collection set to **Only me** (`private`) | Only you (excluded from `/collective`, search, `/popular`, and public `/@handle`, answering others as `404`) |
| A cloud Field set to **Invite** | Only you, invited editors (up to 20), and holders of the active secret view link |
| A cloud Field set to **Public** | Anyone at `/@<handle>/<field>`; its frameless Anchor Tink appears in `/collective` and on `/@<handle>` |
| Your password | Nobody — only a hash is stored |
| Your CLI session (`cloud.json`), `/mcp` tokens (`tk_…`), and Runner grants (`runner.json`) | Tokens are hashed at rest on the server; `cloud.json` and `runner.json` stay on your computer |
