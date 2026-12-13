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
| Private, invite and public Fields, people who can edit, Popular | |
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

Nothing that needs a computer runs at tinking.app. Tables, `/compute` and `?` work out there; `/ai`, `/claude` and `/sh` run on your own computer, if you turn that on (below); `/chat`, `/codex` and `/agy` Tinks run only in the local app for now. Until then such a Tink says NEEDS YOUR COMPUTER.

A new cloud Field is private: only you can open it. Share, beside its name, makes it Invite (anyone holding a link you make) or Public (anyone, and it may appear in Popular), and adds people who can edit. None of it needs a plan.

## Free and plans

Free: everything, up to 100 Tinks. Plan: unlimited Tinks and bigger uploads.

A free account holds 100 Tinks counted across all the cloud Fields it owns, whoever wrote them: you, a person you invited to edit, an AI. Boxes and wires do not count. At 100, a new Tink is refused with one line, and everything else keeps working; deleting Tinks makes room:

> A free account holds 100 Tinks. A plan removes the limit.

When a plan ends nothing is hidden or locked: your Fields keep who can open them, and above 100 Tinks no Tink can be added until some are deleted or a plan returns.

## Your browser's Fields

The browser app at tinking.app/app/ keeps Fields in that browser only; signed out, its Field menu says "Saved in this browser only. Sign in to keep it everywhere." Signed in, it asks once: "Move the N Fields in this browser into your account? They stay private." With "Move them", each one becomes a private cloud Field with the same Tinks, boxes, wires and files, and the browser keeps only a pointer to it, so its old address opens the cloud Field; from then on New Field there makes a cloud Field. A Field that would pass the 100 Tinks stays in the browser, marked "In this browser only: your account is full", and is never dropped. "Not these" leaves them in the browser (for a shared computer); each then has "Move to my account" in its Field menu.

## Run cloud Fields on your computer

Your own computer, with Tinking on it and signed in (`tinking login`), can run the Tinks of your cloud Fields that need a computer. Turn on "Run my cloud Fields on this computer" on the local page (`tinking web`), or type:

<!-- cli: runner -->

The computer connects out to tinking.app; nothing connects in. The Field's page then says "Runs on <computer>" beside its name, or "Needs your computer" when none is connected. When you press Run on a cloud Field, or save a Tink that runs, the service only notes that you asked for that Tink. The computer reads the Field itself and decides:

1. It is a Field of your own account (never one you are a member of).
2. The Tink is yours: you wrote it, or you adopted it as it stands now. Something an AI or a member wrote never runs before you adopt it.
3. This computer has your yes for exactly this Tink as written: its text, its options and what an AI Tink sees; or you told this computer to run this Field's Tinks without asking ([below](#run-without-asking)).

The yes is asked on the computer, never on the web page. Until you answer, the Tink says WAITING FOR YES ON <computer>, and the computer's page lists it under "Waiting for your yes": the Field, who the Field says wrote the Tink (the service's word, not proof), its whole text with any hidden character shown, and: for `/sh`, the exact command and the input it reads from a wire; for an AI Tink, the program, model and effort it runs with (the Field's defaults included). Answer Yes once, Always for this Tink as written, or No (or `tinking runner yes <id>` in a terminal). Every yes is for that one Tink exactly as it is: a changed text, a changed input to a `/sh`, or a changed model needs a new one. An always-yes runs a Tink at most once every 2 seconds and 120 times an hour. The list of yeses is in `runner.json` in your data folder, readable only by you, and is never sent anywhere.

Each run starts in a new empty folder under `runner/<field>/` in your data folder, at most four at once. A `/sh` command gets only `PATH`, `HOME` (the run's folder), `LANG`, `TERM` and `FIELD_INPUT` as its environment. An AI Tink run by a yes runs with Claude Code on a copy of the Field on which everything but that Tink counts as someone else's words: the AI gets it as data, and gets no tool that could send it out (WebFetch, WebSearch). A Tink with a `session` option runs only in the local app. While it runs the Tink says TINKING....; then its output shows on every page with the Field open. An AI's answer arrives as new Tinks, marked as the AI program's, waiting for your Adopt like anything an AI writes. If the computer stops answering for a minute in the middle of a run, the Tink says so in one line and nothing runs twice.

Your page at tinking.app/@<handle> lists your computers under "Computers"; Remove ends one at once. A new password and "Sign out everywhere" end them all; turn the runner on again on each computer.

### Run without asking

You can let a computer run a Field's Tinks without a yes for each one. Trust is given on the computer and kept there, in `runner.json`; nothing the website or the service sends can give it, widen it or make it last longer. On the computer's page (`tinking web`), open the runner and choose "Trust a Field…", or type:

```sh
tinking runner trust <handle>/<field id>          # that Field's AI Tinks
tinking runner trust <handle>/<field id> --sh     # and its /sh commands
tinking runner trust --all --for 8h               # every Field of yours, for 8 hours
```

Before it changes anything it says, and asks you to type yes:

> Anyone who gets into your tinking.app account will be able to run AI Tinks on this computer without asking.

(with `--sh`: "AI Tinks and commands"). Trusted, an AI Tink you wrote or adopted runs when you press Run or save it, straight to TINKING... with no waiting, and as it would in the local app: with its usual tools, reading the Field with its real authors (what a member or an AI wrote still arrives as untrusted notes, with WebFetch and WebSearch withheld then). Without `--sh` a `/sh` still waits for its own yes; with it, a `/sh` runs with whatever input is wired into it, in its own folder with the same small environment. Everything else is checked as before: your own Field, a Tink you wrote or adopted as it stands, no `session` option, Claude Code only. A trusted run counts toward the same pace as an always-yes (once every 2 seconds and 120 an hour for one Tink) and at most 600 runs an hour on the computer.

The Field's page then says "AI Tinks run without asking on <computer>" or "Runs without asking on <computer>", and your page lists it under Computers: the computer tells the service what it trusts only so that pages can show it. `tinking runner trust` lists what is trusted and until when, `tinking runner trust --off` takes it back, and `tinking runner log` lists what ran, when, and whether by a yes or by trust.

From the website (on your phone, say), the Tinking menu on your own Field has "Ask my computer to trust this Field". That only sends a request, one at a time and ten a day: it appears on the computer in `tinking runner pending` and on its page as "Trust asked for: <Field>. From the website, by the Field's owner session.", and only there is it answered, with `tinking runner trust <field> [--sh] [--for 8h]` or `tinking runner no <id>`. What may run and for how long are chosen on the computer.

Not in this version: files a run writes stay on the computer; `/chat`, `/codex` and `/agy` Tinks; Fields you are a member of; a runner hosted by the service. To run it on a machine that stays on, see [Run Tinking on a server](server.md).

## Limits

| Limit | Value |
| --- | --- |
| Tinks across your cloud Fields, free | 100 |
| Files across your cloud Fields, free | 100 MB |
| One file, free | 5 MB |
| One cloud Field | 2,000 Tinks, 2 MB |
| One Tink | 60,000 characters |
| One file, with a plan | 25 MB |
| Runs asked for | 60 a minute on a Field, 600 an hour for an account |
| Computers running your Fields | 10 per account; 4 runs at once on each |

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
| Your yes list for the runner | You: `runner.json` on that computer, never sent |

For a cloud Field, the service stores the Field itself, its files, its undo steps and its latest changes.
