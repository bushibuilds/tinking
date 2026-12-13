---
title: Run Tinking on a server
summary: Keep a machine that stays on running your cloud Fields' /ai and /sh Tinks, with no screen, and keep it in a box.
order: 61
section: Cloud and files
---

# Run Tinking on a server

The runner ([Run cloud Fields on your computer](cloud.md#run-cloud-fields-on-your-computer)) works on any machine that stays on: a cloud server, a Mac mini in a cupboard, a Raspberry Pi. It connects out to tinking.app over HTTPS and a WebSocket. It opens no port and needs no public address, so it works behind a home router or a firewall that lets nothing in.

It needs no screen and no browser. Everything below is done in a terminal, over SSH if the machine is elsewhere.

## Set it up

1. Install Node.js 20 or later, then Tinking:

   ```sh
   npm install -g https://tinking.app/tinking.tgz
   ```

2. Install the AI program your Tinks use (Claude Code, Codex or Antigravity), and sign it in with your own subscription or key, as its own instructions say. Tinking runs it as it is: nothing of the program's sign-in goes to tinking.app. A Field with only `/sh` Tinks needs no AI program.

3. Sign in to your account:

   ```sh
   tinking login
   ```

4. Turn the runner on:

   ```sh
   tinking runner on
   ```

   It says "Connected to tinking.app as <handle>." and keeps running in that terminal until Ctrl-C. The switch stays on after Ctrl-C; `tinking runner off` turns it off and ends the machine's runner token. Your page at tinking.app/@<handle> lists the machine under Computers, by its host name.

`tinking runner status` tells you whether it is on, and whether a process is running it now.

## Say yes without a screen

Every Tink waits for your yes on the machine that runs it. Over SSH:

```sh
tinking runner pending
```

lists what waits, one entry each: an id, the Field, who wrote the Tink, its whole text and, for `/sh`, the exact command that would run. Then:

```sh
tinking runner yes <id>
tinking runner yes <id> --always
tinking runner no <id>
```

`yes` runs it once. `--always` says yes to that Tink for as long as its text stays exactly as it is now; any change needs a new yes. For an AI Tink, `--field` says yes to every AI Tink of that Field. `/sh` always asks for each command. `no` refuses it, and the Tink says so on the page.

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

A container, running as the image's non-root `node` user in an empty folder, with no folder of the host mounted. A named volume keeps the sign-in and the yes list between restarts:

```dockerfile
FROM node:22-slim
RUN npm install -g https://tinking.app/tinking.tgz
USER node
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
- A strong password on your Tinking account: whoever has it can write Tinks on your Fields (they still wait for your yes on the machine).
- If the machine is lost or you stop trusting it, remove it under Computers on your page at tinking.app: its token ends at once. A new password and "Sign out everywhere" end every machine's token.

`/sh` always asks for each command, and a Tink whose text changes asks again. Read the command before you say yes.

## What it does not do

- Files a run writes stay on the machine, in the run's folder; they are not added to the Field.
- A `/chat` conversation is not carried between machines.
- Fields you are a member of do not run; only your own account's.
- The service does not host a runner for you.
