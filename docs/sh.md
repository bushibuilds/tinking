---
title: /sh
summary: A command on your own computer; what it prints goes on down its wires.
order: 17
section: Kinds
---

# /sh

A command on your own computer; what it prints goes on down its wires.

```field sh
# Count
--- n (w 200, at 0 0)
/data
| x | n |
| --- | --- |
| a | 1 |
| b | 2 |
| c | 3 |
--- count (w 240, at 1 0)
/sh jq length
---
n -> count
```

## Rules

<!-- command: sh -->

- Everything after `/sh` (also `/term`), the lines under it too, is the command. It runs in `/bin/sh -c`.
- It runs only on a computer: in `tinking web` or `tinking mcp`, in the folder they were started in, or through the [runner](intelligence.md#connect-a-computer). The service never runs one; this page cannot either.
- Input: what `flow`, `yes`, `no` and (on a change) `watch` wires bring. Nothing gives empty input, one input is passed as it is, several are a list; anything not text is sent as JSON. The same bytes go to standard input and to `FIELD_INPUT`.
- Output: what it printed on standard output, trimmed, or else standard error, as text.
- Exit 0 is RAN. Anything else is ERROR with the standard error, or `Command exited with code N`. A run longer than 15 seconds, or printing more than 1 MB, stops with code 1. The Tinks after a failed one are skipped.
- It runs when it is saved with new words, when a wire into it is drawn or removed, when what flows in changes (unless the command and input are what last ran), on **Run**, on Adopt, and on an `/ask` answer. Moving it or restyling it does not. While automatic runs are paused it waits: READY if it never ran, else STALE.
- Someone else's `/sh` waits for Adopt ([Trust](trust.md)).
- Through the runner: a fresh folder for each run, an environment of only `PATH`, `HOME` (that folder), `LANG`, `TERM=dumb` and `FIELD_INPUT`, and at most 60,000 characters sent back. At tinking.app the cloud asks your computer when you save new words or press Run, not when its input changes; an ask nobody takes is dropped after an hour.
- What it prints reaches an AI Tink wired after it as input, and makes Claude Code lose its link and file tools for that run.

## With

- [Wire](wires.md): its input, and where its output goes.
- [/data](data.md): rows in, as JSON.
- [Trust](trust.md): what may run.
- [Computer and AI](intelligence.md#connect-a-computer): where it runs for a thought at tinking.app.

## Keys

| Do | Computer | Phone |
| --- | --- | --- |
| Make one | Type `/sh` at the start of a Tink, or `/` and choose it | **Create** → **⋯**, then the kind |
| Type into it | Select it, **Enter** (Terminal Focus Mode); **↵** runs; **Esc** twice, or **⌘ .**, leaves | |
| Run it | **Run** on the Tink | the same |
