---
title: Run a server
summary: Keep a machine that stays on running the /ai and /sh Tinks of your thoughts at tinking.app, with no screen, and keep it in a box.
order: 54
section: Reference
kind: reference
short: A runner with no screen, kept in a box.
---

# Run a server

The runner ([Connect a computer and an AI](intelligence.md#connect-a-computer) and [Accounts and the service](cloud.md#run-your-thoughts-on-your-computer)) works on any machine that stays on: a cloud server, a small computer in a cupboard, a Raspberry Pi. It connects out to tinking.app over HTTPS and a WebSocket. It opens no port and needs no public address, so it works behind a home router or a firewall that lets nothing in.

It needs no screen and no browser. Everything below is done in a terminal, over SSH if the machine is elsewhere.

## Set it up

1. Install Node.js 22 or newer (the runner uses Node's own WebSocket), then Tinking:

   ```sh
   npm install -g https://tinking.app/tinking.tgz
   ```

2. If your Tinks use AI (`/ai`, `/claude`), install Claude Code and sign it in with your own subscription or key, as its own instructions say; through the runner, AI Tinks run on Claude Code only. Tinking runs it as it is: nothing of the program's sign-in goes to tinking.app. A thought with only `/sh` Tinks needs no AI program.

3. Sign in to your account:

   ```sh
   tinking login
   ```

4. Turn the runner on:

   ```sh
   tinking runner on
   ```

   It says "Connected to tinking.app as <handle>." and keeps running in that terminal until Ctrl-C or a stop signal. The switch stays on after Ctrl-C; `tinking runner off` turns it off and ends the machine's runner token. **Computers** in the menu at tinking.app lists the machine by its host name, with a green dot while it is online.

`tinking runner status` tells you whether the switch is on, whether a process runs it now, and what waits.

## Say yes without a screen

Every Tink waits for your yes on the machine that runs it. Over SSH:

```sh
tinking runner pending
```

lists what waits, one entry each: a 12-character id, the thought, who the thought says wrote the Tink, its whole text (control characters and hidden marks shown as `\x..` and `\u{..}`) and, for `/sh`, the exact command that would run and the input it reads (its first 2,000 characters); for an AI Tink, the program, model and effort. Then:

```sh
tinking runner yes <id>
tinking runner yes <id> --always
tinking runner no <id>
```

`yes` runs it once; the start of the id will do, 8 characters or more. `--always` says yes to that Tink for as long as it stays exactly as it is now: its text, and for `/sh` the input it reads, and for an AI Tink what it sees and its program, model and effort. Any change needs a new yes. An always-yes runs a Tink at most once every 2 seconds and 120 times an hour. `no` refuses it, and the Tink says so on the page.

## Run without asking

A server is often somewhere you cannot answer every Tink. You can tell it to run your Tinks without asking:

```sh
tinking runner trust --all --sh --yes
```

That means: every thought of your account, AI Tinks and `/sh` commands, until you take it back (`tinking runner trust --off`), with no question asked (`--yes`, for a script). It is what this line, which `tinking runner trust` prints when you leave out `--yes`, says:

> Anyone who gets into your tinking.app account will be able to run AI Tinks and commands on this computer without asking.

So your account's password now guards this machine too. Narrower is safer: one thought (`tinking runner trust <handle>/<field id>`), AI Tinks only (leave out `--sh`), or for a while (`--for 8h`). A Tink an AI or a member wrote still never runs before you adopt it, and a Tink changed since you adopted it does not run. Runs without asking are held to 600 an hour, and one Tink to once every 2 seconds and 120 times an hour. `tinking runner log` lists what ran and how. Trust lives only in `runner.json` on the machine: nothing at tinking.app can give or widen it. **Remove** beside the machine under **Settings** → **AI and computers** → **Computers** ends its token at once, so it runs nothing more until it is turned on again there.

Keep a trusted machine in a box (below): anything a `/sh` can reach, someone with your password can reach.

## Keep it running

These two examples were written for this page and **not run** as part of checking it. Read them before you use them.

A systemd service, for a user named `tinking` that has signed in once with `tinking login` (save as `/etc/systemd/system/tinking-runner.service`, then `systemctl enable --now tinking-runner`):

```ini
[Unit]
Description=Tinking runner
After=network-online.target
Wants=network-online.target

[Service]
User=tinking
WorkingDirectory=/home/tinking
ExecStart=/usr/bin/env tinking runner on
Restart=on-failure
RestartSec=10

[Install]
WantedBy=multi-user.target
```

A container, running as the image's non-root `node` user in an empty folder, with no folder of the host mounted. A named volume keeps the sign-in and the yes list between restarts; the image makes the volume's folder first, so it belongs to `node` and not to root:

```dockerfile
FROM node:22-slim
RUN npm install -g https://tinking.app/tinking.tgz
USER node
RUN mkdir -p /home/node/.tinking
WORKDIR /home/node/work
CMD ["tinking", "runner", "on"]
```

```sh
docker build -t tinking-runner .
docker run -it --rm -v tinking-data:/home/node/.tinking tinking-runner tinking login
docker run -d --restart unless-stopped --name tinking-runner -v tinking-data:/home/node/.tinking tinking-runner
docker exec -it tinking-runner tinking runner pending
```

An AI program in the container has to be installed in the image and signed in there too.

## Keep it in a box

A Tink you say yes to runs with everything the machine's user can reach. Give it little to reach:

- A machine or container with nothing valuable on it.
- A user of its own, not yours and not root.
- No SSH keys, cloud credentials, password stores or other accounts' tokens in that user's home.
- A strong password on your Tinking account: whoever has it can write Tinks on your thoughts. Without trust they wait for your yes on the machine; with trust they run.
- If the machine is lost, or you stop trusting it, press **Remove** beside it under **Settings** → **AI and computers** → **Computers**: its token ends at once. Changing your password ends every computer's token too.

Without trust, `/sh` asks for each command and each input, and a Tink whose text changes asks again. Read the command and its input before you say yes. A `/sh` command runs with only `PATH`, `HOME` (set to the run's own folder), `LANG`, `TERM=dumb` and `FIELD_INPUT` in its environment, never the runner's own; it can still read any file the machine's user can, so the user matters.

## What it does not do

- Files a run writes stay on the machine, in the run's folder; they are not added to the thought.
- `/chat`, `/codex`, `/agy`, AI Tinks with a `session=` option, and `/data file:` Tinks: they run only in the local app for now.
- Thoughts you are a member of do not run; only your own account's.
- The service does not host a runner for you.
