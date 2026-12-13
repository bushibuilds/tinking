---
title: Tinking Cloud
summary: Accounts at tinking.app and a Field that lives in the cloud. What is live today, its limits, and what is private.
order: 60
section: Cloud and files
---

# Tinking Cloud

Tinking Cloud is the service at tinking.app. With an account, a Field can live there instead of on your computer, at `https://tinking.app/@<handle>/<field>`, and you edit it in the browser from anywhere. Everything else in Tinking works without it: the app on your computer, the browser app at tinking.app/app/ and every agent need no account.

## What is live today

| Live today | Not open yet |
| --- | --- |
| Accounts, by invitation: sign-up is closed to an allow-list | Open sign-up |
| A Field in the cloud, edited in the browser | Running Tinks there (`/sh`, `/ai` and the other Tinks that need a computer) |
| A cloud Field anyone with the link can look at, if you make it public | Sharing a Field with named people to edit together |
| A published copy of a Field, at a link (the owner of the service only) | The shelf, a page that lists published Fields |
| `tinking plan`: the plans, and paying on Stripe's page | An AI connected to your cloud Fields from elsewhere |

## Accounts

Sign-up at tinking.app/signup asks for a name, an e-mail address and a password. While sign-up is closed, a mail goes only to an address on the allow-list; its link works once, for 15 minutes, and the account is made when you open it. The owner of the service keeps the list with the owner key:

<!-- cli: allow -->

You sign in at tinking.app/signin with your handle or e-mail address and your password. A sign-in lasts 30 days on that device. If you forget your password, "Forgot password?" mails you a one-time link (15 minutes) that asks for a new one.

From the terminal, `tinking login` asks for your name and password and keeps only the session, in `cloud.json` in your data folder, readable only by you. `tinking login --key` is for the owner of the service.

<!-- cli: login -->

## A Field in the cloud

A cloud Field opens at `https://tinking.app/@<handle>/<field>`, in the same app. Each change is saved as you make it, and every page with the Field open sees it. If the connection drops, the page keeps your changes and sends them when it is back.

Nothing that needs a computer runs there. Run and the other run actions answer:

> Running needs a computer, and that is not here yet.

The Field menu's "Who can open it" has two choices: "Only me", or "Anyone with the link" (others can look, not change). On the free plan, Fields are public; making one private needs a plan:

> Private Fields come with a plan: tinking.app/plans. Public is free.

## Limits

| Limit | Value |
| --- | --- |
| Cloud Fields, free plan | 25 |
| Files across your cloud Fields, free plan | 100 MB |
| One cloud Field | 2,000 Tinks, 2 MB |
| One Tink | 60,000 characters |
| One file | 25 MB |

## Publishing a copy

`tinking publish <field>` puts a read-only copy of a Field from your computer at `https://tinking.app/@<handle>/<field>`; `tinking unpublish <field>` takes it down at once. Today only the owner of the service can publish: any other account is answered "This needs the owner's key." The `--shelf` flag marks a copy for the shelf, which is not open yet.

<!-- cli: publish -->

<!-- cli: unpublish -->

## Plans

`tinking plan` lists the plans; `tinking plan monthly`, `yearly` or `lifetime` opens Stripe's payment page, and `tinking plan manage` the billing page. Paying is not open to everyone yet: it needs an account, and accounts are by invitation.

<!-- cli: plan -->

## What is private

| What | Who can see it |
| --- | --- |
| Fields on your computer (`~/.tinking`) and in the browser app | You. They go nowhere unless you publish. |
| A cloud Field set to "Only me" | You |
| A cloud Field set to "Anyone with the link" | You, to edit; anyone with the address, to look |
| A published copy | Anyone with the link. It holds Tinks, boxes, wires, files and table results; it leaves out authors, run history, costs, AI sessions and anything a `/sh` Tink printed. |
| Your password | Nobody: the service keeps only a hash |
| Your session on your computer | You: `cloud.json`, never printed |

For a cloud Field, the service stores the Field itself, its files, its undo steps and its latest changes.
