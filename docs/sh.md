---
title: /sh
summary: A command on your own computer; what it prints goes on.
order: 17
section: Kinds
---

# /sh

A command on your own computer; what it prints goes on.

```field sh
# Count
--- n (w 200, at 0 0)
/data
| x | n |
| --- | --- |
| a | 1 |
| b | 2 |
| c | 3 |
--- wc (w 260, at 1 0)
/sh jq length
---
n -> wc
```

## Rules

### Write the command

Everything after `/sh` on the first line is the command. Lines under it belong to the same command, so a short script works:

```text
/sh cd recipes
ls *.md | wc -l
```

When you save the Tink, Tinking runs the command and shows what it printed. What it printed flows on along its wires; whatever is wired into it arrives on its standard input.

<!-- command: sh -->

`/term` is the same command: `/term git status` and `/sh git status` do the same thing.

### What it reads

What flows in over `flow`, `yes`, `no` and `watch` wires is the input. Text arrives as it is; a table or any other value arrives as JSON. With more than one wire in, the input is a JSON list of their outputs. With nothing wired in, it is empty.

The same input is on standard input and in the `FIELD_INPUT` environment variable, so a command can read it either way:

`chalk` reads the note on standard input and writes it up the way a specials board would. `/sh printf 'Last orders, %s.' "$FIELD_INPUT"` would read it from the variable instead.

### What it passes on

The output is what the command printed on standard output, with spaces and blank lines trimmed from both ends. When standard output is empty, it is what it printed on standard error. The output is text: the next Tink gets words, not a table, even if the words look like JSON.

The Tink shows the command, its standard output and standard error, and a badge with the exit code.

### Errors and exit codes

An exit code of 0 is **RAN**. Any other is **ERROR**: the Tink shows the code, and its error line is the command's standard error, or `Command exited with code 3` when it printed none. A command stopped by the time limit or the output limit reports exit code 1.

A failed command's output is still kept on the Tink, but the Tinks wired after it do not run on it.

### How it runs

On your computer, in `tinking web` or the MCP server:

| | |
| --- | --- |
| Program | `/bin/sh -c "<command>"` |
| Folder | the folder Tinking was started in (for `tinking web`, the folder you ran it from) |
| Environment | Tinking's own environment, plus `FIELD_INPUT` |
| Input | what is wired in, on standard input and in `FIELD_INPUT` |
| Time limit | 15 seconds; then the command is stopped |
| Output limit | 1 MB on standard output and 1 MB on standard error; past that the command is stopped |

Through `tinking runner`, for a thought at tinking.app, it runs differently:

| | |
| --- | --- |
| Folder | a new, empty folder for each run, under `runner/<thought>/` in your data folder |
| Environment | only `PATH`, `HOME` (that folder), `LANG`, `TERM=dumb` and `FIELD_INPUT` |
| Output sent back | at most 60,000 characters |

There is no terminal either way. Standard input is closed once the input is written, so a command that asks you a question hears nothing back.

### When it runs

A `/sh` Tink you wrote runs:

- when you save a change to its text (a new Tink counts);
- when you draw a wire to it or from it;
- when you press Run (**Run now**, **Run again**);
- when something wired into it changes, unless the command and its input are both the same as on its last good run;
- when you **Adopt** it, if an agent wrote it.

Moving it or changing its colour does not run it. A running `/sh` cannot be stopped from the page: it ends by itself, or at the 15 seconds. While a thought's automatic runs are paused, a saved `/sh` Tink shows **READY** (or **STALE**) and runs only when you press Run.

A `/sh` an agent wrote is a proposal. It shows **PROPOSAL** and never runs until you adopt it; if the agent changes it after that, it waits for you again. [Trust](trust.md) has the whole rule.

Read every command before you adopt it. It runs as you, with everything you can reach.

### Running a command from the Tink

Double-click a `/sh` Tink, or select it and press **Enter**, to open it in Terminal Focus Mode. Type a command in the line at the bottom and press **Enter**: the Tink becomes `/sh <your command>` and runs. Press **Esc** twice to leave.

### Where it does not run

`/sh` needs Tinking on your computer: `tinking web`, or your thoughts at tinking.app connected with `tinking runner` ([Connect a computer and an AI](intelligence.md)).

- In the browser app at `tinking.app/app/`, and on these pages, a `/sh` Tink shows **Connect AI**: "This Tink runs on your computer. Connect AI to run it." Pressing Run, or **Enter** in Terminal Focus Mode, opens the dialog that shows how.
- On a thought at tinking.app it shows **NEEDS YOUR COMPUTER** until a computer of yours is connected, then **WAITING FOR YES ON** and that computer's name until you say yes there.

### What an AI makes of it

A command's output is not something you wrote. An `/ai` Tink that reads it gets it as data, marked as coming from a command, and a Claude Code run that reads it loses the tools that could send it anywhere. [Trust](trust.md#untrusted-notes) and [What an AI sees](ai.md#what-it-reads) have the details.

## With

- [Trust](trust.md): what may run.
- [Connect a computer](intelligence.md#connect-a-computer): where it runs.
- [Wire](wires.md): its input.

## Keys

| Do | Computer | Phone |
| --- | --- | --- |
| Make one | Type `/sh` at the start of a Tink, or `/` and choose it | **Create** → **⋯**, then the kind |
