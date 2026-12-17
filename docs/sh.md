---
title: /sh
summary: /sh runs a shell command on your computer when you save it, and passes what it prints to the next Tink.
order: 26
section: Tinks that work
---

# /sh

A `/sh` Tink runs a shell command on your computer. Type the command after `/sh`; when you save the Tink, Tinking runs it and shows what it printed. What it printed flows on over its wires, and whatever is wired into it arrives on its standard input.

```field
--- draft
Thanks for coming to the workshop. The slides and the recording
are in the shared folder. See you next month.
--- words (peach)
/sh wc -w
---
draft -> words
```

The `/sh` Tink is yours, so it is ready to run. It runs on your computer, never in this page or in the browser app.

<!-- command: sh -->

## What you type

Everything after `/sh` on the first line is the command. Lines under it are part of the same command, so a short script works:

```text
/sh cd docs
ls *.md | wc -l
```

`/term` is the same command: `/term git status` and `/sh git status` do the same thing.

## How it runs

| | |
| --- | --- |
| Program | `/bin/sh -c "<command>"` |
| Folder | the folder Tinking was started in (for `tinking web`, the folder you ran it from) |
| Environment | Tinking's own environment, plus `FIELD_INPUT` |
| Input | what is wired in, on standard input and in `FIELD_INPUT` |
| Time limit | 15 seconds; then the command is stopped |
| Output limit | 1 MB on standard output, and 1 MB on standard error; past that the command is stopped |

There is no terminal. Standard input is closed once the input is written, so a command that asks you a question reads nothing.

## When it runs

A `/sh` Tink you wrote runs:

- when you save a change to its text (a new Tink counts);
- when you press Run (Run now, Run again);
- when something wired into it changes, unless the command and its input are both the same as on its last run;
- when you Adopt it, if an agent wrote it.

Moving it or changing its colour does not run it. While a thought's runs are paused, a saved `/sh` Tink shows READY (or STALE) and runs only when you press Run.

A `/sh` Tink an agent wrote is a proposal. It shows PROPOSAL and never runs until you Adopt it; if the agent changes it after that, it waits for you again. [Trust](trust.md) explains the rule.

```field
--- deploy (by claude)
/sh git push origin main
```

## Input

What flows in over `flow`, `yes`, `no` and `watch` wires is the input. Text arrives as it is; a table or any other value arrives as JSON. With more than one wire in, the input is a JSON list of their outputs. With nothing wired in, the input is empty.

The same input is on standard input and in the `FIELD_INPUT` environment variable, so a command can read it either way:

```field
--- name
Ada
--- shout (peach)
/sh printf 'Hello, %s!' "$FIELD_INPUT" | tr a-z A-Z
---
name -> shout
```

## Output

The Tink's output is what the command printed on standard output, with spaces and blank lines trimmed from both ends. When standard output is empty, it is what it printed on standard error. The output is text: the Tink after it gets the words, not a table.

The Tink shows the command, standard output, standard error, and a badge with the exit code.

## Errors and exit codes

An exit code of 0 is RAN. Any other exit code is ERROR: the Tink shows the code, and the error line is the command's standard error, or `Command exited with code 3` when it printed none. A command stopped by the time limit or the output limit reports exit code 1.

The output of a failed command is still kept on the Tink, but the Tinks wired after it do not run on it.

## Running a command from the Tink

Double-click a `/sh` Tink, or select it and press Enter, to open it in Terminal Focus Mode. Type a command in the line at the bottom and press Enter: the Tink becomes `/sh <your command>` and runs. Press Esc twice to leave.

## Where it does not run

`/sh` needs Tinking running on your computer — either in `tinking web` or connected to your thoughts on tinking.app with `tinking runner` ([Connect a computer and an AI](intelligence.md)).

- In the signed-out browser app at `tinking.app/app/`, a `/sh` Tink shows NEEDS INSTALL. Pressing Run, or Enter in Terminal Focus Mode, opens the install dialog.
- In these docs, the example above is drawn as it is, and the page says it runs on your computer.

## What an AI makes of it

A command's output is not something you wrote. An `/ai` Tink that reads it gets it as data, marked as coming from a command, and a Claude Code run that reads it loses the tools that could send it anywhere. See [Trust](trust.md) and [/ai and /chat](ai.md).
