---
title: Share
summary: Who sees a thought, and who adds to it.
order: 9
section: Primitives
---

# Share

Who sees a thought, and who adds to it.

```field who-sees
# Who sees it
--- who (w 330, at 0 0)
/data
| choice | sees it |
| --- | --- |
| Private | its owner, and people invited to edit |
| Link only | people given a link |
| Public | anyone; it can show on the Collective |
--- public (sage, w 220, at 1 0)
/compute filter choice = Public | template {{sees it}}
---
who -> public
```

## Rules

- Until an account's e-mail address is confirmed, its thoughts stay private and it makes no links.
- Every thought starts private, unless **Settings** → **New thoughts** says public. The chip in the top bar says who sees it now: **Private**, **Link only**, **Public** or **Unlisted**. To someone else who edits it, it says whose thought it is.
- A private thought looks to anyone else exactly like an address with nothing at it.
- **Link only** makes a link that can view or can edit. **New link** replaces it; **Stop it** ends it. A link is kept only as a hash. Making the thought private ends every link: a link handed out before never opens it again.
- Making a thought public, or private again, asks first. A public thought kept off the Collective is **Unlisted**: its address opens it, the Collective does not show it.
- **Invite by name** sends an invitation; it waits under **Waiting for you** in their notifications, with **Join**, **No thanks** and **Report**. It lapses after 30 days; **Take back** cancels it. After **No thanks** that thought cannot invite them again for 30 days, and nobody is told.
- A thought has room for 20 people who edit. Inviting needs a confirmed e-mail address: 30 invitations a day, 5 a day in an account's first week.
- **People who can edit** lists them, with **Remove**. A person removed stays out, even with an edit link, until the owner invites them by name again. A member cannot change who sees the thought; their Undo takes back only their own changes.
- An invitation an AI connection makes waits for the owner's **Allow** ([Computer and AI](intelligence.md#from-anywhere)).
- People who edit together see each other's changes as they are made.
- On a public thought, **Others can add Tinks** lets anyone signed in with a confirmed address add Tinks and change only their own; a Tink added on another's lands beside it. The owner can **Remove**, **Remove all by @name here** or **Block @name**. Each person can add 30 Tinks, boxes or wires in 10 minutes in one thought, and 200 a day (20 a day in an account's first three days); a thought that gets 500 in a day stops taking them for a day.
- What someone else adds that could run waits for the owner's Adopt ([Trust](trust.md)).
- Blocking someone, from their profile or one of their Tinks' menus, works both ways at once: it ends their membership of your thoughts and yours of theirs, takes their Tinks out of the thought you block them from, and refuses joining, invitations, comments, follows, upvotes and re-tinks between you. Their Tinks leave your Collective, search and Following. **Settings** → **Blocked people** has **Unblock**.
- A visitor to a public thought can upvote it or a Tink, comment, re-tink, and copy its address. Nothing a visitor does changes the thought, unless **Others can add Tinks** is on.
- A public thought's link, pasted into a chat, shows its anchor as it looks, with whose it is and how many Tinks it has; a link to one Tink shows that Tink. A private or Link only thought shows only the Tinking mark.

## With

- [Anchor](anchor.md): what a link shows.
- [Collective](collective.md): where public thoughts go.
- [Re-tink](retink.md): what a visitor can take.
- [Trust](trust.md): what others' Tinks may run.

## Keys

| Do | Computer | Phone |
| --- | --- | --- |
| Who can see this | the chip in the top bar | the same |
| Copy the thought's address | the link icon beside the chip (with a Tink selected, that Tink's link; on a Link only thought, the link made there) | the same |
| Copy one Tink's link | **⌘ C** with it selected | its menu → **Copy link** |
