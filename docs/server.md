---
title: Run a server
summary: A machine that stays on, running the /ai and /sh Tinks of your thoughts at tinking.app.
order: 24
section: Reference
aliases: set-it-up=set-up
---

# Run a server

A machine that stays on, running the /ai and /sh Tinks of your thoughts at tinking.app.

The [runner](intelligence.md#connect-a-computer) connects out over HTTPS and a WebSocket: no open port, no public address, no screen.

## Set up

1. Node 22 or newer, then `npm install -g https://tinking.app/tinking.tgz`.
2. For `/ai`: Claude Code, installed and signed in on that machine for the same user.
3. `tinking login` (over SSH it asks; with no terminal: `tinking login --name <name>` and the password on standard input). The account's address must be confirmed.
4. `tinking runner on`. It says "Connected to tinking.app as <name>." **Ctrl-C** stops it there; `tinking runner off` turns it off and ends its token. A second `runner on` while one runs says so and exits.

## Say yes without a screen

| Command | Does |
| --- | --- |
| `tinking runner status` | on or off, which process runs it, how many wait |
| `tinking runner pending` | each waiting Tink: id, thought, words, a `/sh` input's first 2,000 characters |
| `tinking runner yes <id>` | runs it once: "Yes, once." |
| `tinking runner yes <id> --always` | and again while its words (and a `/sh`'s input) stay the same |
| `tinking runner no <id>` | "No: it will not run." |
| `tinking runner log -n 50` | what ran (kept to 600 entries) |

## Run without asking

```sh
tinking runner trust --all --sh --yes
```

- `trust <thought>` or `--all`; `--sh` covers `/sh` too (else AI Tinks only); `--for 8h` (up to 30 days); `--yes` skips "Type yes to go on"; `trust --off [<thought>]` ends it; `trust` alone lists it.
- Trust is kept on that machine only. It covers only what you wrote or adopted.
- At most 600 runs an hour without asking; one Tink as written, with the same input, at most once every 2 seconds and 120 times an hour (counted until the runner restarts).
- A run after a yes treats everything else on the thought as untrusted; a run by trust does not.

## Keep it running

These two were written for this page and not run as part of checking it.

```ini
# /etc/systemd/system/tinking-runner.service, for a user `tinking` that ran tinking login once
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

## Keep it in a box

- A Tink you say yes to runs with everything the machine's user can reach: a user of its own, not root, with no keys or tokens in its home.
- A `/sh` run gets a fresh folder and only `PATH`, `HOME`, `LANG`, `TERM=dumb` and `FIELD_INPUT`; it can still read what the user can.
- Whoever has your account's password can write Tinks on your thoughts: without trust they wait for your yes; with trust they run.
- A lost machine: `tinking runner off` on it, a new password, or **Sign out everywhere**, each ends its token.

## What it does not do

- Files a run writes stay on the machine.
- `/chat`, `/codex`, `/agy`, `session=` and `/data file:` run only in the local app.
- Thoughts you are a member of do not run there.
- The service hosts no runner.
