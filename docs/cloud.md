---
title: Accounts and the service
summary: How tinking.app keeps your thoughts: addresses, signing in, what is private, what runs where, the runner's rules, and the limits.
order: 53
section: Reference
kind: reference
short: Addresses, privacy, the runner, the limits.
---

# Accounts and the service

tinking.app is the service around the open-source app: accounts, thoughts kept online and edited live, sharing, the Collective, profiles, notifications, and the MCP address for your AI. The app also runs without an account, on your computer, with `tinking web` and `tinking mcp`.

## Addresses

| Address | What |
| --- | --- |
| `/` | the Collective. `/?mode=following` and `/?mode=collections` are its other tabs; `/?q=` searches it |
| `/desk` | your Desk (`?f=shared`, `?f=public`, `?f=private`; `?view=map`; `?q=` searches it) |
| `/notifications` | the bell's page |
| `/@<name>` | a profile; `?q=` searches that person's Tinks and collections |
| `/@<name>/followers`, `/@<name>/following` | who follows them, and whom they follow |
| `/@<name>/<field>` | a thought. `<field>` is its id, such as `f-3pyez` |
| `/@<name>/collections/<slug>` | a collection |
| `/settings`, `/plans` | Settings; the plans |
| `/mcp` | the MCP server for an AI connection |
| `/app/` | thoughts kept in this browser, if it has any (docs examples opened with **Open in Tinking**, or thoughts made before accounts); else the Collective |

Older addresses lead to the new ones: `/collective` to `/`, and `/?mode=mine` to `/desk`.

## Accounts and signing in

Anyone can sign up at `/signup` with a name, an e-mail address and a password ([Your first Tink](start.md#make-an-account)). You are signed in at once, and a mail asks you to confirm the address. Until you do:

- you cannot pay, reset your password, invite people, or add Tinks to other people's thoughts;
- your thoughts and your name show only to you on the Collective, in lists and in search;
- the weekly letter, if you asked for it, does not start.

Sign in at `/signin` with your name or e-mail address and your password. A session lasts 30 days on that device. **Forgot password?** sends a link that works once, for 15 minutes. A new password signs you out everywhere else, and ends your AI connections and your computers' runner tokens too. **Sign out everywhere** in Settings does the first of those on purpose.

From a terminal, `tinking login` signs in the same way, and keeps the session in `cloud.json` in your data folder (`~/.tinking`), readable only by you:

<!-- cli: login -->

## A thought at tinking.app

A thought at tinking.app saves as you work and shows everyone's changes live, in every open tab. If the connection drops for a moment, your changes wait and go when it is back.

A thought made in the browser app without an account stays in that browser. The first time you sign in there, Tinking asks once whether to move those thoughts into your account; they stay private.

## What is private

| What | Who can see it |
| --- | --- |
| a thought set to **Private** | you and the people you invited to edit. To anyone else it does not exist: the same answer as a missing address |
| a thought set to **Link only** | also whoever has its link, to view or to edit as the link says |
| a thought set to **Public** | anyone at its address; its anchor can show on the Collective and your profile |
| a public thought kept off the Collective | anyone at its address; **Who can see this** calls it **Unlisted** |
| a link to a thought, pasted into a chat | a preview picture only for a public thought; a private, held or deleted one gives a picture that says nothing |
| a private collection | only you |
| your Desk, notifications and taste | only you |
| who kept your Tink privately | nobody by name; a count only from three people up |
| your password | nobody; only a hash is kept |
| thoughts on your computer (`~/.tinking`) and in the browser app | only you, on that device |
| `cloud.json` and `runner.json` | they stay on your computer; tokens are kept hashed at tinking.app |

**Settings** → **Download everything** gives you one file: your e-mail address, every thought and published link, and the addresses of your files (not the files themselves). **Delete the account…** removes every Tink, file and session at once; a plan still paid for has to be cancelled first, under **Plan**; until then the account stays. Nobody else can take your name for 90 days.

## Notifications on your devices

Phone and computer notifications are turned on from the Notifications page, on the device itself, and turned off in **Settings** → **Notifications** → **On your phones and computers**. A person can have them on up to 10 devices, and gets at most one every five minutes. In the same place, **E-mail** offers "Never" (the start) or "A short letter once a week". [Your Desk](desk.md) has what the bell counts.

## What runs where

At tinking.app, notes, `/data`, `/table`, `/compute`, `?` and `/ask` run in the page and on the service. `/ai` and `/claude` (on Claude Code) and `/sh` run only on a computer of yours, through the runner; `/chat`, `/codex`, `/agy`, AI Tinks with a `session=` option and `/data file:` only in the app on your computer. `/sh` never runs at tinking.app. [Trust](trust.md#what-runs-where) has the whole table.

## Run your thoughts on your computer

A computer signed in with `tinking login` runs the `/ai`, `/claude` and `/sh` Tinks of your thoughts at tinking.app. Turn it on with **Run my cloud Tinks on this computer** in `tinking web`, or:

<!-- cli: runner -->

The runner needs Node.js 22 or newer. Your computer connects out to tinking.app over HTTPS and a WebSocket; nothing connects in. When you press **Run** or save a Tink that runs, the computer fetches the thought and checks three rules itself before it runs anything:

1. The thought belongs to your own account, not one where you are only a member or add Tinks.
2. You wrote the Tink, or pressed **Adopt** on its exact current words.
3. This computer has your yes for exactly this (the words, the options, what it reads and, for `/sh`, its input), or you trusted the thought on this computer ([below](#run-without-asking)).

Until then the Tink shows **WAITING FOR YES ON** and the computer's name. `tinking runner pending` lists what waits, with every hidden character shown, the exact `/sh` command and its input, or the AI's program, model and effort. Answer with `tinking runner yes <id>`, `yes <id> --always` (while it all stays the same), or `no <id>`. Your answers stay in `runner.json` on that computer.

Each run works in an empty folder of its own under `runner/<field>/`, at most 4 at a time, with at most 20 thoughts connected at once. `/sh` gets only `PATH`, `HOME` (the run's folder), `LANG`, `TERM=dumb` and `FIELD_INPUT`, stops after 15 seconds, and sends back at most 60,000 characters. A run after a yes, once or always, runs Claude Code with everything you did not write fenced as data and its web, link and file tools withheld; its answer lands on the thought as Tinks waiting for your **Adopt**.

**Settings** → **AI and computers** → **Computers** lists your computers (10 at most), with **Remove**. While none is there, it says how to start one: "In Tinking on your computer, type tinking runner on".

### Run without asking

You can let one computer run without asking. This is kept only in its `runner.json`; tinking.app can never give or widen it:

```sh
tinking runner trust <handle>/<field-id>          # that thought's AI Tinks
tinking runner trust <handle>/<field-id> --sh     # and its /sh commands
tinking runner trust --all --for 8h               # every thought of yours, for 8 hours
```

Before it changes anything it warns that anyone who gets into your account could then run AI Tinks (and commands, with `--sh`) on that computer without a question, and waits for you to type `yes`. `tinking runner trust` lists what is trusted, `--off` takes it back, and `tinking runner log` lists what ran. A trusted run is not fenced, and is held to 600 runs an hour, one Tink at most once every 2 seconds and 120 times an hour.

From a phone, **Ask my computer** in a thought's menu sends a request to trust that thought, which you can only accept on the computer: one open request a thought, 10 a day. For a machine with no screen, see [Run a server](server.md).

## Limits

| What | Limit |
| --- | --- |
| Tinks and thoughts, Free and Plus | no limit on how many |
| Files, Free | 1 GB in all, 10 MB each |
| Files, [Plus](plus.md) | 50 GB in all, 25 MB each |
| One thought | 2,000 Tinks, 2 MB |
| Files in one thought | 200, and 150 MB |
| Files someone adds to your thought | 20 files, 25 MB in that thought, from your room; pictures only in their account's first three days |
| One Tink's text | 60,000 characters |
| New thoughts | 100 in any 24 hours |
| People who can edit one thought | 20 |
| AI connections | 20 an account; each 120 calls a minute, 5,000 changes and 50 new thoughts a day |
| Computers | 10 an account; 4 runs at once each; 10 trust requests a day |
| Devices with notifications | 10 a person; one notification every 5 minutes at most |

## Publishing from your computer

`tinking publish <field>` puts a read-only copy of a thought from your computer up at a link. It needs the service's owner key for now; with an account, make a thought public from **Who can see this** ([Leave the door open](share.md)). `tinking plan` is on [Free and Plus](plus.md).

<!-- cli: publish -->

<!-- cli: unpublish -->
