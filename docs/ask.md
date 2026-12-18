---
title: /ask
summary: A question for a person; the answer goes on down its wires.
order: 15
section: Kinds
aliases: put-the-question-down=rules
---

# /ask

A question for a person; the answer goes on down its wires.

```field ask
# Odd or even
--- q (w 220, at 0 0)
/ask Odd or even?
1. odd
2. even
--- out (sage, w 160, at 1 0)
/compute calc upper(value)
---
q -> out
```

## Rules

<!-- command: ask -->

- `/ask` and the question; the lines under it are part of it. A line like `1. odd` or `2) even` is a choice, drawn as a button. With no choices it has a box: "Type your answer…".
- It waits, marked ASK: "Waiting for your answer on this Tink." The answer, trimmed, is its output and goes on down its wires; an empty one is refused.
- On a computer, answering carries a Run on. A later Run keeps the answer, and so does editing the question.
- It cannot run, so it never waits for Adopt. Only a person answers: an AI cannot.
- At tinking.app only the owner answers, once: "That Tink is not a question waiting for an answer."
- Until it is answered, the Tinks after it on its wires do not run in a Run; an edit leaves them as they were. A `dep` wire from it holds the Tink after it until it is answered, in a Run and on an edit; so does a `dep` wire from a `?` it feeds.
- An AI asks with `field_ask` (a question and choices): a butter `/ask` Tink, wired from the Tink it names. The terminal lists waiting ones under `Pending asks`.

## With

- [Wire](wires.md): where the answer goes.
- [?](conditions.md): a decision with no person.
- [/ai](ai.md): an AI that asks.

## Keys

| Do | Computer | Phone |
| --- | --- | --- |
| Make one | Type `/ask` at the start of a Tink, or `/` and choose it | **Create** → **⋯** → **Ask me**: the question, **Add a choice** |
| Answer | Press a choice, or type and **Enter** | Tap a choice, or type and **↵** |
