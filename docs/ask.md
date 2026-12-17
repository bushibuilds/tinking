---
title: /ask
summary: Some decisions are yours. An /ask Tink puts the question on the thought, waits, and sends your answer on to whatever is wired to it.
order: 25
section: Make it work
kind: story
becomes: the one who asks well
says: I ask the right question.
face: karaoke
short: A question that waits for a person.
---

# /ask

Some things should not be worked out. They should be asked, once, by someone who will have to live with the answer.

```field karaoke
# Who opens karaoke night
backdrop #2b1140
--- anchor (neon, size 40, ink yellow, w 330, at 0 0)
Karaoke, Friday. Somebody has to go first.
--- mic (w 170, at 1 0, nudge 40 -10)
https://tinking.app/docs/art/b-microphone.svg
--- opener (w 330, at 0 1)
/ask Which song opens the night?
1. The power ballad
2. The duet nobody knows the second verse of
3. The one with the key change
--- answered (w 220, at 1 1, nudge 10 0)
? len(value) > 0
--- tonight (strong, size 18, ink #ff5fa2, w 330, at 0 2)
/compute template Tonight opens with {{value}}. Nobody is ready.
---
opener -> answered
answered -yes-> tonight
draw amber: spark by anchor
```

Press a song. Press another: the night changes its mind with you.

> Ask once, and let the answer travel.

## Put the question down

Write `/ask`, then the question. Under it, list choices as `1.`, `2.`, `3.`, and the Tink shows them as buttons. Leave them out, and it shows a box to type in. Your answer becomes the Tink's output and flows along its wires like anything else.

<!-- command: ask -->

## Choices

A line that starts with a number, then `.` or `)`, then a space, is a choice: `1. Yes` or `1) Yes`. Each choice goes on its own line under the question; choices written on the question's line are read as part of the question.

The buttons show the number you wrote (`1. The power ballad`), and the one you chose stays lit. What flows on is the choice's words without the number: pressing `2. The duet nobody knows the second verse of` sends `The duet nobody knows the second verse of`. The app says `Answered: <your answer>`.

## Typed answers

With no numbered lines, the Tink shows a box that says "Type your answer…". Type, and press **Enter** or **↵**. The answer sits above the box, and the box then says "Change your answer…".

```field
# A name for the zine
--- name
/ask What is the zine called?
--- cover (lavender, marker, size 22)
/compute template Issue one of {{value}}
---
name -> cover
```

The answer is trimmed of spaces at either end. An empty box sends nothing; the engine refuses an empty answer ("An answer cannot be empty.").

## What flows on

The answer is a line of text. The Tinks after the `/ask` get it the way they get any text:

| The next Tink | Gets |
| --- | --- |
| `/compute` | the text as its input: `{{value}}` in a template, `value` in `calc` |
| `?` | the text as `value` and `text`, so `? value = Team` tests the choice ([Conditions](conditions.md)) |
| `/ai` and the other AI commands | the text in the prompt, as input |
| a note | nothing: a note shows its own words |

Answer again and the new answer goes on, and everything after the `/ask` follows it.

## Waiting

Until you answer, the Tink shows **ASK** and has no output. Tap the stamp and it says "Waiting for your answer on this Tink."

As you edit, the Tinks after an unanswered `/ask` still work, on nothing: a template fills in with an empty gap. That is why the karaoke night puts a `? len(value) > 0` in front of its announcement, so nothing is said before someone has chosen.

When you press Run for the whole thought, the Run stops at an `/ask` with no answer. The Tinks after it stay as they were, and the Run's report lists the question as a pending ask (`Pending asks (1):` in the terminal, `## Pending User Decisions (/ask)` for an AI). Once you answer, the Tinks after the `/ask` run on it.

An answer stays. A later Run uses it and does not ask again, and editing the question does not clear it.

## Asks from an AI

An AI working on the thought through the MCP server asks you with the `field_ask` tool: a question and at least one choice. Tinking places an `/ask` Tink with those choices as buttons. When the AI names a Tink the question is about, the `/ask` goes beside it, with a `flow` wire labelled `ask` from it. The guide every AI is given says: "When you need a decision, use `field_ask` and stop; do not guess the answer."

The choices of an AI's `/ask` are kept with the Tink, not in its words, so changing the text does not change the buttons.

You answer an AI's `/ask` the way you answer your own. An `/ask` runs nothing, so it needs no **Adopt** before you answer it, and only a person can answer it: no AI tool does. An `/ask` in a thought someone else gave you is not offered to an AI as a decision to make until you adopt it.

Next: [/sh](sh.md), to give your computer the boring part, or [/ai and /chat](ai.md).
