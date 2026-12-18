---
title: /ask
summary: A question for a person; the answer goes on down its wires.
order: 15
section: Kinds
---

# /ask

A question for a person; the answer goes on down its wires.

```field ask
# Odd or even
--- q (w 220, at 0 0)
/ask Odd or even?
- odd
- even
--- out (sage, w 160, at 1 0)
/compute calc upper(value)
---
q -> out
```

## Rules

### Put the question down

Write `/ask`, then the question. Under it, list choices as `1.`, `2.`, `3.`, and the Tink shows them as buttons. Leave them out, and it shows a box to type in. Your answer becomes the Tink's output and flows along its wires like anything else.

<!-- command: ask -->

### Choices

A line that starts with a number, then `.` or `)`, then a space, is a choice: `1. Yes` or `1) Yes`. Each choice goes on its own line under the question; choices written on the question's line are read as part of the question.

The buttons show the number you wrote (`1. The power ballad`), and the one you chose stays lit. What flows on is the choice's words without the number: pressing `2. The duet nobody knows the second verse of` sends `The duet nobody knows the second verse of`. The app says `Answered: <your answer>`.

### Typed answers

With no numbered lines, the Tink shows a box that says "Type your answer…". Type, and press **Enter** or **↵**. The answer sits above the box, and the box then says "Change your answer…".

The answer is trimmed of spaces at either end. An empty box sends nothing; the engine refuses an empty answer ("An answer cannot be empty.").

### What flows on

The answer is a line of text. The Tinks after the `/ask` get it the way they get any text:

| The next Tink | Gets |
| --- | --- |
| `/compute` | the text as its input: `{{value}}` in a template, `value` in `calc` |
| `?` | the text as `value` and `text`, so `? value = Team` tests the choice ([Conditions](conditions.md)) |
| `/ai` and the other AI commands | the text in the prompt, as input |
| a note | nothing: a note shows its own words |

Answer again and the new answer goes on, and everything after the `/ask` follows it.

### Waiting

Until you answer, the Tink shows **ASK** and has no output. Tap the stamp and it says "Waiting for your answer on this Tink."

As you edit, the Tinks after an unanswered `/ask` still work, on nothing: a template fills in with an empty gap. That is why the karaoke night puts a `? len(value) > 0` in front of its announcement, so nothing is said before someone has chosen.

When you press Run for the whole thought, the Run stops at an `/ask` with no answer. The Tinks after it stay as they were, and the Run's report lists the question as a pending ask (`Pending asks (1):` in the terminal, ``## Pending User Decisions (`/ask`)`` for an AI). Once you answer, the Tinks after the `/ask` run on it.

An answer stays. A later Run uses it and does not ask again, and editing the question does not clear it.

### Asks from an AI

An AI working on the thought through the MCP server asks you with the `field_ask` tool: a question and at least one choice. Tinking places an `/ask` Tink with those choices as buttons. When the AI names a Tink the question is about, the `/ask` goes beside it, with a `flow` wire labelled `ask` from it. The guide every AI is given says: "When you need a decision, use `field_ask` and stop; do not guess the answer."

The choices of an AI's `/ask` are kept with the Tink, not in its words, so changing the text does not change the buttons.

You answer an AI's `/ask` the way you answer your own. An `/ask` runs nothing, so it needs no **Adopt** before you answer it, and only a person can answer it: no AI tool does. An `/ask` in a thought someone else gave you is not offered to an AI as a decision to make until you adopt it.

## With

- [Wire](wires.md): where the answer goes.
- [?](conditions.md): a decision with no person.
- [/ai](ai.md): an AI that asks.

## Keys

| Do | Computer | Phone |
| --- | --- | --- |
| Make one | Type `/ask` at the start of a Tink, or `/` and choose it | **Create** → **⋯**, then the kind |
