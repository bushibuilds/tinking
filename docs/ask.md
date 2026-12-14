---
title: /ask
summary: A Tink that asks a person a question and waits. Pick an option or type an answer; the answer flows on.
order: 44
section: Deep Fields & Computation
---

# /ask

An `/ask` Tink puts a question to you on the Field and waits for the answer. List choices under the question as `1.`, `2.`, `3.` and the Tink shows them as buttons; list none and it shows a box to type in. Your answer becomes the Tink's output and flows along its wires like any other.

```field
--- plan
/ask Which plan should the team start on?
1. Solo
2. Team
3. Studio
--- reply (sage)
/compute template Chosen plan: {{value}}
---
plan -> reply
```

Press an option: `reply` fills in with it. Press another and it changes.

<!-- command: ask -->

## Choices

A line that starts with a number, then `.` or `)`, then a space, is a choice: `1. Yes` or `1) Yes`. Put each choice on its own line under the question. Choices written on the question's own line are read as part of the question.

The answer that flows on is the choice's words, without its number: pressing `2. Team` sends `Team`.

## Typed answers

With no numbered lines, the Tink shows a box that says "Type your answer…". Type, then press Enter (or ↵). The answer shows on the Tink, and the box then offers "Change your answer…".

```field
--- name
/ask What should we call the launch Field?
--- title (sage)
/compute template Field name: {{value}}
---
name -> title
```

An empty answer is refused.

## What flows on

The answer is a line of text. The Tinks after the `/ask` get it the way they get any text:

| The next Tink | Gets |
| --- | --- |
| `/compute` | The text as its input: `{{value}}` in a template, `value` in `calc` |
| `?` | The text as `value` and `text`, so `? value = Team` tests the choice ([conditions](conditions.md)) |
| `/ai` and the other AI commands | The text in the prompt, as input |
| A note | Nothing: a note shows its own words |

Answering again sends the new answer on, and everything after the `/ask` updates.

## Waiting

Until you answer, the Tink's state is `waiting_ask`: it shows ASK and the line "Waiting for your answer on this Tink." It has no output.

When you press Run for the whole Field, the Run stops at an `/ask` with no answer: the Tinks after it do not run. The Run's report lists it as a pending ask. When you answer, the Run carries on from the `/ask`, through the Tinks after it.

An answer stays. A later Run uses the answer you gave and does not ask again.

## Asks from an AI

An AI working on the Field through the MCP server asks you with the `field_ask` tool: it gives a question and at least one choice, and Tinking places an `/ask` Tink with those choices. When it names a Tink to ask about, the `/ask` goes beside that Tink with a wire from it. The agent guide tells AIs to ask this way and stop, not to guess the answer.

You answer an AI's `/ask` the same way as your own. An `/ask` runs nothing by itself, so it needs no Adopt before you answer it. An `/ask` in a Field someone else gave you is not offered to an AI as a decision to make until you adopt it.
