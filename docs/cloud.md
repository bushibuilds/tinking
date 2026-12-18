---
title: Account
summary: Addresses, signing in, the Desk, notifications, Free and Plus, and the limits.
order: 25
section: Reference
---

# Account

Addresses, signing in, the Desk, notifications, Free and Plus, and the limits.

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

Anyone can sign up at `/signup` with a name, an e-mail address and a password ([Your first Tink](tink.md)). You are signed in at once, and a mail asks you to confirm the address. Until you do:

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

Phone and computer notifications are turned on from the Notifications page, on the device itself, and turned off in **Settings** → **Notifications** → **On your phones and computers**. A person can have them on up to 10 devices, and gets at most one every five minutes. In the same place, **E-mail** offers "Never" (the start) or "A short letter once a week". [Your Desk](cloud.md) has what the bell counts.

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
| Files, [Plus](cloud.md#free-and-plus) | 50 GB in all, 25 MB each |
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

`tinking publish <field>` puts a read-only copy of a thought from your computer up at a link. It needs the service's owner key for now; with an account, make a thought public from **Who can see this** ([Leave the door open](share.md)). `tinking plan` is on [Free and Plus](cloud.md#free-and-plus).

<!-- cli: publish -->

<!-- cli: unpublish -->

## Desk

The bar at the bottom of every page has three places: **Desk** on the left, **Tink** in the middle, **Notifications** on the right.

The [Desk](https://tinking.app/desk) holds your thoughts, and the ones others share with you, the last one you touched first.

- **Last touched**, at the top, opens that thought at the Tink you were on.
- **All · Shared · Public · Private** filter the list. **Private** includes **Link only** thoughts.
- **Shared** has two lists: **With you** (thoughts others invited you to; new invitations at the top) and **By you** (yours that others edit). A tile says who is in it now ("@name is here now"). To leave someone else's thought, use its **⋯** and **Leave**.
- **Search your Tinks** finds words in your own thoughts.
- The map button shows your thoughts as a canvas, with lines where you re-tinked one into another.

The Desk button shows the face of the last Tink you touched. **Press and hold** it to jump straight back into that thought. Pressed again on the Desk, it goes back where you were.

Inside a thought, **Search** (⌘ K) looks through "this thought and your others": empty, it lists the Tinks changed **Latest**; typing, it shows matches **In this thought**, then in **Other thoughts**, each as it looks. Nothing found offers **Make a Tink of** what you typed.

## Your profile

Your profile is at `tinking.app/@name`. It shows your photo, name, a short bio and a website, with counts of **Thoughts**, **Followers** and **Following**, and your upvotes and re-tinks. Its tabs are **Public**, **Private** (only you see it), **Collections**, **Re-tinks** and **Upvoted**, each with a count. Its search, **Search @name's Tinks**, finds that person's Tinks and collections.

**Edit profile** changes your photo (PNG, JPEG, WebP or GIF, up to 2 MB), name (up to 50 characters), bio (up to 160) and website. Your address, `@name`, cannot change.

Others see **Follow** and **Share** on your profile.

## Collections

A collection gathers Tinks you love, from anyone's public thoughts, without moving them. Collections are changing as people use them; this is how they work today.

- Make one from your profile's **Collections** tab: **New collection**, a **Title**, a line about it, and **Private: only you** or **Public: on your profile**. Then **Make it**.
- Add a Tink with [Re-tink](retink.md) → **Into a collection**, or tick a collection in the **New Tink** sheet.
- On a collection's own page you can make it public or private, **Edit title and description**, **Remove from collection** on a Tink, or **Delete collection…** ("The collection goes. The Tinks in it stay where they are.").

Public collections show on the Collective's **Collections** tab and your profile. A private Tink in a public collection stays hidden.

## Notifications

The bell's page has **Waiting for you** first: what needs you, such as an invitation to edit (**Join**, **No thanks**), an AI's question, Tinks waiting for your **Adopt**, or confirming your e-mail address. Then **New**, **Earlier** and **Older**.

You are told when someone:

- upvotes your Tink, comments, or replies;
- re-tinks your Tink into a public thought, or adds it to a public collection;
- follows you;
- joins your thought by its link, or adds a Tink to it (with **Others can add Tinks** on).

Private keeps and private collection adds are never named; you see them only once three or more people did it ("Kept by 3 people"). You also hear when your Tink goes on to more places, when a thought is opened many times, and about your account (a new AI connection, a changed password, your plan).

The **⋯** on a notification can **Turn off for this thought**. **Settings** → **Notifications** → **The bell counts** chooses **Everything**, **What waits for me** or **Nothing**.

### On your phone

Tap **Tell me on this phone** (or **computer**, or **iPad**) at the top of the Notifications page, then allow notifications when your browser asks. Nothing is asked before you tap. A notification says what the bell says; tap it to open the Tink. Several close together come as one ("3 new in Tinking"), at most one every few minutes, and none for what you have already seen.

On an iPhone or iPad, add Tinking to your Home Screen first (**Share**, then **Add to Home Screen**), open it from there, and tap the row.

**Settings** → **Notifications** shows whether this device is on, with **Turn off**. Signing out, **Sign out everywhere** and deleting your account turn it off too.

### The weekly letter

**Settings** → **Notifications** → **E-mail**: **Never** (the default) or **A short letter once a week**. It comes on Fridays, only once your e-mail address is confirmed and only when something happened: a few lines about your Tinks, with links, and up to three public thoughts to wander into. No pictures, no tracking. Every letter has a link to stop it, which works without signing in. Once your Notifications page holds ten or more, it asks once: "Want a short letter once a week with these?", with **Yes, weekly** and **No thanks**.

## The menu

Your picture at the top left (**Menu** when signed out) opens the menu, on every page and inside thoughts:

- **Collective**, then **Desk**, **Notifications**, **Collections** and your three latest thoughts.
- **Following** and **Explore collections**.
- **Connect AI**, then **Computers**: each of your computers, with a dot that is green when it is online ([Connect a computer and an AI](intelligence.md)).
- On a free account where paying is open, a **Tinking Plus** card with how much of your 1 GB is used, and **See Plus**.
- **Roll the dice**, when Fidgets are **Off**.
- **Settings**, and the theme: **Dark**, **Light** or **System**.
- **Docs**, **Open source**, **Terms**, **Privacy**, **Guidelines** and **Sign out**.

## Settings

- **Photo, name, bio**.
- **AI and computers**: your AI connections and computers.
- **Notifications**: what the bell counts, the weekly letter, this phone or computer, and the thoughts you turned off.
- **New thoughts**: start them **Private** or **Public**, and with **Others can add Tinks**.
- **Blocked people**, with **Unblock**, and **Your taste** ([More like this, Less like this](collective.md#your-taste)).
- **Plan**: your plan and how much of your storage is used ([Free and Plus](cloud.md#free-and-plus)).
- **Fidgets**: where the dice and the toy sit, or **Off**.
- **E-mail and password**, **Download everything** (all of your account in one file), **Sign out**, **Sign out everywhere**.
- **Delete the account…**: every Tink, file and session goes at once and cannot come back. Nobody else can take your name for 90 days.

Forgot your password? **Forgot password?** on the sign-in page sends a link that works once, for 15 minutes.

## Free and Plus

### Free

A free account has:

- unlimited Tinks and thoughts, private by default;
- sharing, live editing with others, invitations and publishing to the Collective;
- re-tinks, collections, Story, notifications and your profile;
- connections for your AI ([Connect a computer and an AI](intelligence.md));
- 1 GB of files (photos, voice notes, videos, backgrounds), up to 10 MB each.

Any thought holds up to 200 files and 150 MB, on either plan. Someone adding Tinks to your thought uses your room: up to 20 files and 25 MB in that thought, and pictures only in their account's first three days.

AI Tinks run on your own computer, with the AI program you already use.

### Tinking Plus

Plus gives you 50 GB of files, up to 25 MB each. The rest of what you pay keeps Tinking going. [tinking.app/plans](https://tinking.app/plans) shows what it costs. Paying buys no place on the Collective.

Where paying is open, a free account sees **See Plus** on the menu's Plus card, and **Tinking Plus** under **Settings** → **Plan**. **Plan** shows how much of your room is used, and at 80% **Notifications** tells you, with **See Plus**. If a Plus plan ends, every Tink stays; new files need room within 1 GB again.

From a terminal:

<!-- cli: plan -->

`tinking plan` shows your plan; `tinking plan monthly` or `tinking plan yearly` opens the checkout page, and `tinking plan manage` the page to change or cancel it. `--print` prints the address instead of opening it.

## Limits on every account

| What | Limit |
| --- | --- |
| New thoughts | 100 a day |
| Re-tinks | 60 an hour, 300 a day |
| Invitations | 30 a day (5 a day in an account's first week) |
| Files in one thought | 200, and 150 MB |
| People who can edit one thought | 20 |
| AI connections | 20, each 120 calls a minute and 5,000 changes a day |
| Computers | 10 |

They stop runaway scripts and spam, and are the same on Free and Plus. [Accounts and the service](cloud.md) has the rest.
