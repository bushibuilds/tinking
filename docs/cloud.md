---
title: Account
summary: An account at tinking.app: its addresses, sign-in, privacy, files, Desk, profile, notifications and limits.
order: 25
section: Reference
aliases: accounts-and-signing-in=signing-in, what-is-private=private, the-desk=desk, your-profile=profile
---

# Account

An account at tinking.app: its addresses, sign-in, privacy, files, Desk, profile, notifications and limits.

The app and its MCP server also run with no account, on your computer ([Computer and AI](intelligence.md#everything-on-your-computer)).

## Addresses

| Address | What |
| --- | --- |
| `/` | the Collective; `?mode=following`, `?mode=collections`, `?q=` |
| `/desk` | your Desk; `?f=shared`, `public`, `private`, `?q=`, `?view=map` |
| `/notifications`, `/settings`, `/plans` | the bell, Settings, plans |
| `/@name` | a profile; `/followers`, `/following`, `/collections/<id>` |
| `/@name/<thought>` | a thought; `/@name/<thought>/<Tink>` one Tink |
| `/app/` | the app in this browser, with no account needed |
| `/mcp` | the MCP server for an AI connection |
| `/signin`, `/signup`, `/signin/forgot` | signing in and up |
| `/terms`, `/privacy`, `/guidelines` | the rules |

## Signing in

- **Create account**: a name, an e-mail address and a password. The name is your address, `@name`: 2 to 31 letters, digits and dashes, starting with a letter or digit; it never changes. The password is 8 to 200 characters, not your name or address, and not one known from leaks. Tinking is for people 13 or older. New accounts are not opened from Mississippi or Georgia, whose laws ask for age checks; accounts made elsewhere sign in there as usual. When 20 accounts have been made across Tinking in the last hour, the next sign-up is asked to try again in an hour.
- Signing in takes the name or the e-mail address. A session lasts 30 days. **Forgot password?** sends a link that works once, for 15 minutes.
- 10 wrong passwords for an account from one network address in 10 minutes shut that address out of it for a while.
- A new password, and **Sign out everywhere**, end every session, every AI connection, every computer's token and every device's notifications.

### Before the address is confirmed

Until you press the link in the mail, an account can try Tinking and no more: files of 5 MB, 25 MB in all, 5 new thoughts a day, nothing public or shared, no AI connection or computer, no Tinks in other people's thoughts. An account not confirmed in 30 days is deleted with what it made, and its name is free again at once. A reminder comes by mail after about 3 days and a warning 7 days before, unless that address can no longer be reached. The deletion never comes sooner than 7 days after the warning was tried, so it can be later; up to about 44 days when the warning could not be delivered.

## Private

- A private thought answers anyone else exactly as an address with nothing at it: the page, its files and its live connection alike.
- A share link is kept only as a hash. Making a thought private ends its links.
- A file of a thought is served to anyone but its owner and members only while a Tink they may see uses it. Pictures, sound, video and PDF open in the browser; every other file downloads.
- Passwords are kept only as a hash.

## Desk

- Your thoughts and the ones shared with you, the last one touched first. **All**, **Shared**, **Public**, **Private** (with Link only). **Shared** has **With you** (invitations first) and **By you**; a tile says who is in it now.
- **Last touched** opens that thought at the Tink you were on. Hold the Desk button to open your last thought.
- **Search your Tinks** searches your own; the map shows your thoughts as a canvas, with lines where you re-tinked one into another.
- A shared thought's **⋯** has **Leave**.

## Profile

- Photo (PNG, JPEG, WebP or GIF, up to 2 MB), a name (50 characters), a bio (160) and a website. Counts of **Thoughts**, **Followers**, **Following**. Tabs: **Public**, **Private** (you only), **Collections**, **Re-tinks**, **Upvoted**.
- Others see **Follow** and **Share**.

## Collections

- Tinks you gather from public thoughts, without moving them. Profile → **Collections** → **New collection**: a title, a line, **Private: only you** or **Public: on your profile**, **Make it**.
- Add with [Re-tink](retink.md) → **Into a collection**. On its page: **Edit title and description**, **Remove from collection**, **Delete collection…** ("The collection goes. The Tinks in it stay where they are.").
- A private collection answers like a missing one; a private Tink in a public one stays hidden.

## Notifications

- **Waiting for you** first: an invitation (**Join**, **No thanks**), an invitation your AI connection asks to send (**Allow**, **No**), Tinks waiting for your Adopt, an AI's question, confirming your address. Then **New**, **Earlier**, **Older**.
- You are told of upvotes, comments and replies, follows, re-tinks into public places, your Tinks added to someone's collection (to a private one only as "Saved to a collection by 3 people"), people joining or adding Tinks, a new AI connection, a changed password. A private keep is never named: you hear "Kept by 3 people" from three up. Upvotes, keeps, saves to a private collection, a new AI connection and a changed password are listed quietly: they never raise the count or come to a device.
- **⋯** → **Turn off for this thought**. **Settings** → **Notifications**: the bell counts **Everything**, **What waits for me** or **Nothing**; with **Nothing**, nothing is sent to your devices either.
- **Tell me on this phone** (or computer) turns on notifications on the device; on an iPhone or iPad add Tinking to the Home Screen first. At most one every 5 minutes, and one an hour about the same thought; none from 22:00 to 07:00 where you are: the night comes as one in the morning. 10 devices. Signing out ends it on that device.
- The weekly letter: **Never**, or **A short letter once a week**: on Friday where you are (or the next two days), never at night, to a confirmed address, only when someone did something with your work or something waits on you. Its own link stops it without signing in.

## Settings

| Group | Holds |
| --- | --- |
| Profile | photo, name, bio |
| AI and computers | [AI connections and computers](intelligence.md) |
| Notifications | the bell, this device, the letter |
| Thoughts | **New thoughts** (Private or Public, Others can add Tinks), **Blocked people**, **Your taste** |
| Plan | your plan and your room |
| Fidgets | **Fidget position** (Right, Left, Off), **Toy in a thought** (Spinner, Butterfly) |
| Account | e-mail and password, **Download everything**, **Sign out**, **Sign out everywhere** |
|  | **Delete the account…** |

- **Download everything**: one JSON file of your account, every thought in full, your published links, your files' addresses, your profile, comments, follows, upvotes, collections, settings and taste.
- **Delete the account…** asks your name and your password. Every thought, file, collection, session, connection and computer goes at once; Tinks you added to others' thoughts stay. Nobody can take the name for 90 days. It waits while a paid plan still charges.

## Free and Plus

Paying is not open, and no plan has a price yet. A free account has unlimited Tinks and thoughts, and 1 GB of files, 10 MB each. Plus, when it opens, has 50 GB, 25 MB each. Paying buys no place on the Collective.

<!-- cli: plan -->

## Limits

| What | Limit |
| --- | --- |
| new thoughts | 100 a day (5 before the address is confirmed) |
| one thought | 2,000 Tinks; a Tink's words 60,000 characters |
| a thought's files | 200 and 150 MB of its owner's; each collaborator 20 and 25 MB of their own room |
| people who edit one thought | 20 |
| invitations | 30 a day, 5 in an account's first week |
| re-tinks | 60 an hour, 300 a day |
| AI connections | 20; each 120 calls a minute, 5,000 changes a day |
| computers | 10 |
| devices for notifications | 10 |
