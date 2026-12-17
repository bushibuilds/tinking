---
title: Accounts and the service
summary: How tinking.app keeps your thoughts: addresses, sign-in, what is private, what runs where, the runner's rules, and the limits.
order: 53
section: Reference
kind: reference
---

# Accounts and the service

tinking.app is the service around the open-source app: accounts, thoughts kept online and edited live, sharing, the Collective, profiles, notifications, and the MCP address for your AI. The app itself also runs without an account, on your computer, with `tinking web` and `tinking mcp`.

## Addresses

| Address | What |
| --- | --- |
| `/` | The Collective. `/?mode=following` and `/?mode=collections` are its other tabs |
| `/desk` | Your Desk (`?f=shared`, `?f=public`, `?f=private`; `?view=map`) |
| `/notifications` | The bell's page |
| `/@<name>` | A profile |
| `/@<name>/<field>` | A thought. `<field>` is its id, such as `f-3pyez` |
| `/@<name>/collections/<slug>` | A collection |
| `/settings`, `/plans` | Settings; the plans |
| `/mcp` | The MCP server for an AI connection |
| `/app/` | Thoughts kept in this browser, if it has any (docs examples opened with **Open in Tinking**, or thoughts made before accounts); else the Collective |

Older addresses lead to the new ones: `/collective` to `/`, and `/?mode=mine` to `/desk`.

## Accounts and signing in

Anyone can sign up at `/signup` with a name, an e-mail address and a password ([Your first thought](start.md#make-an-account)). You are signed in at once, and a mail asks you to confirm the address. Until you do, you cannot pay, reset your password, invite people, or add Tinks to other people's thoughts.

Sign in at `/signin` with your name or e-mail address and password. A session lasts 30 days on that device. **Forgot password?** sends a link that works once, for 15 minutes; a new password signs you out everywhere else, AI connections too.

From a terminal, `tinking login` signs in the same way and keeps the session in `cloud.json` in your data folder (`~/.tinking`), readable only by you:

<!-- cli: login -->

## A thought at tinking.app

A thought at tinking.app saves as you work and shows everyone's changes live, in every open tab. If the connection drops for a moment, your changes wait and go when it is back.

A thought made in the browser app without an account stays in that browser. The first time you sign in there, Tinking asks once whether to move those thoughts into your account; they stay private.

## What is private

| What | Who can see it |
| --- | --- |
| A thought set to **Private** | You and the people you invited to edit. To anyone else it does not exist: the same answer as a missing address |
| A thought set to **Link only** | Also whoever has its link, to view or to edit as the link says |
| A thought set to **Public** | Anyone at its address; its anchor can show on the Collective and your profile |
| A private collection | Only you |
| Your Desk, notifications and taste | Only you |
| Who kept your Tink privately | Nobody by name; a count only from three people up |
| Your password | Nobody; only a hash is kept |
| Thoughts on your computer (`~/.tinking`) and in the browser app | Only you, on that device |
| `cloud.json` and `runner.json` | They stay on your computer; tokens are kept hashed at tinking.app |

**Settings** → **Download everything** gives you all of your account in one file. **Delete the account…** removes every Tink, file and session at once.

## What runs where

At tinking.app, notes, `/data`, `/table`, `/compute`, `?` and `/ask` run in the page and on the service. `/ai`, `/claude` and `/sh` run only on a computer of yours, through the runner; `/chat`, `/codex`, `/agy` and `/data file:` only in the app on your computer. `/sh` never runs at tinking.app. [Trust](trust.md#what-runs-where) has the whole table.

## Run your thoughts on your computer

A computer signed in with `tinking login` runs the `/ai`, `/claude` and `/sh` Tinks of your thoughts at tinking.app. Turn it on with **Run my cloud Tinks on this computer** in `tinking web`, or:

<!-- cli: runner -->

Your computer connects out to tinking.app over HTTPS and a WebSocket; nothing connects in. When you press **Run** or save a Tink that runs, the computer fetches the thought and checks three rules itself before running anything:

1. The thought belongs to your own account (not one where you are only a member or add Tinks).
2. You wrote the Tink, or you pressed **Adopt** on its exact current words.
3. This computer has your yes for these exact words, options and input, or you trusted the thought on this computer ([below](#run-without-asking)).

Until then the Tink shows `WAITING FOR YES ON <computer>`. `tinking runner pending` lists what waits, with every hidden character shown, the exact `/sh` command and its input, or the AI's program, model and effort. Answer with `tinking runner yes <id>`, `yes <id> --always` (at most once every 2 seconds and 120 times an hour, while the words and input stay the same), or `no <id>`. Your answers stay in `runner.json` on that computer.

Each run works in an empty folder of its own under `runner/<field>/`, at most 4 at a time. `/sh` gets only `PATH`, `HOME` (the run's folder), `LANG`, `TERM` and `FIELD_INPUT`. An AI Tink run after a one-off yes runs Claude Code with words you did not write fenced as data and its web tools withheld; its answer lands on the thought as Tinks waiting for your **Adopt**. **Settings** → **AI and computers** lists your computers (10 at most), with **Remove**.

### Run without asking

You can let one computer run without asking. This is kept only in its `runner.json`; tinking.app can never give or widen it:

```sh
tinking runner trust <handle>/<field-id>          # that thought's AI Tinks
tinking runner trust <handle>/<field-id> --sh     # and its /sh commands
tinking runner trust --all --for 8h               # every thought of yours, for 8 hours
```

Before it changes anything it warns that anyone who gets into your account could then run AI Tinks (and commands, with `--sh`) on that computer without a question, and waits for you to type `yes`. `tinking runner trust` lists what is trusted, `--off` takes it back, and `tinking runner log` lists what ran. From a phone, **Ask my computer** in a thought's menu sends a request (10 a day) that you can only accept on the computer. For a machine with no screen, see [Run a server](server.md).

## Limits

| What | Limit |
| --- | --- |
| Tinks and thoughts, Free and Plus | No limit on how many |
| Files, Free | 1 GB in all, 10 MB each |
| Files, [Plus](plus.md) | 50 GB in all, 25 MB each |
| One thought | 2,000 Tinks, 2 MB |
| One Tink's text | 60,000 characters |
| New thoughts | 100 a day |
| People who can edit one thought | 20 |
| AI connections | 20 an account; each 120 calls a minute and 5,000 changes a day |
| Computers | 10 an account, 4 runs at once each |

## Publishing from your computer

`tinking publish <field>` puts a read-only copy of a thought from your computer up at a link. It is for the service's owner key for now; with an account, make a thought public from **Who can see this** ([Share and work together](share.md)). `tinking plan` is on [Free and Plus](plus.md).

<!-- cli: publish -->

<!-- cli: unpublish -->
