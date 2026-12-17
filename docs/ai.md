---
title: /ai and /chat
summary: Ask an AI something on the thought. /ai lays its answer beside the question as Tinks; /chat keeps a conversation in one. It helps; you decide.
order: 31
headline: The good ideas on this thought are yours.
section: With your AI
kind: story
becomes: the one who keeps the AI in its place
says: It helps; I decide.
face: band-name
short: Ask it something. Keep the last word.
---

# /ai and /chat

Ask an AI for more if you like. It is welcome at the table. It does not get to be the one who had the idea.

```field band-name
# The band needs a name
backdrop fog
--- anchor (strong, size 48, ink #c0392b, w 360, at 0 0)
The band needs a name
--- van (w 270, at 1 0, nudge 0 16)
https://tinking.app/docs/art/b-van.svg
--- ours (serif, size 20, w 300, at 0 1)
Ours, so far
- Polite Thunder
- The Late Trains
- Gran's Wi-Fi
- Soft Launch
--- more (by claude, w 300, at 1 1)
/ai Five more in the same spirit. None that start with The.
--- vote (marker, size 24, ink #c0392b, w 300, at 0 2)
Vote on Thursday. Loser carries the amp.
---
ours -> more (by claude)
```

Claude Code wrote the question on the right, and drew the wire into it. Both wait. The `/ai` shows **PROPOSAL**, the wire carries nothing, and neither moves until someone presses **Adopt**. The four names on the left are already the band's.

> It is welcome at the table. It does not get to be the one who had the idea.

## Two ways to ask

An `/ai` Tink holds a question. When you save it, Tinking starts an AI program on your computer, gives it the question and what the Tink can see, and lays the answer beside it as new Tinks.

A `/chat` Tink (**Chat** in **Create**) is a conversation that stays in one Tink: you type, the AI replies inside it, and **Drop as Tink** under a reply puts that reply on the thought.

Both run on your computer, through an AI program you have installed and signed in to: Claude Code, Codex or Antigravity. That happens in `tinking web`, or, for `/ai` and `/claude` on your thoughts at tinking.app, through `tinking runner` ([Connect a computer and an AI](intelligence.md)). Tinking sells no AI: the program uses your own subscription or key, and a run costs whatever your program charges for it.

In the browser app at `tinking.app/app/`, and on these pages, they show **Connect AI** and do not run.

## /ai

<!-- command: ai -->

Type the question after the command. Wire in what it should read, or put it in a box with it.

```field
# A toast, before the wedding
--- toast (butter, serif, size 18, w 320)
Twenty years ago she lent him a pencil in a chemistry exam and never got it back. Tonight, finally, he returns it.
--- check (w 300)
/ai Does the pencil line land, or is it only funny to us?
---
toast -context-> check
```

The `/ai` here is yours, so it is ready. On your computer, saving it starts the run: the Tink shows **TINKING....** while the AI works, and **RAN** when its answer is on the thought.

### When it runs

An `/ai` Tink you wrote runs when:

- you save a change to its text (a new Tink counts);
- you press **Run now** or **Run again** on it;
- you **Adopt** it, if an agent wrote it;
- you send a follow-up;
- a `watch` wire into it fires: at most twice for one Tink in 30 seconds, and at most four watch runs from one change. Past that it turns **STALE** with "Auto-dispatch watch limit reached", until you press Run.

When something it reads over a wire changes, it does not run. It turns **STALE** and waits for you to press Run again. A change inside its own box never makes it stale. Moving it, resizing it or changing its colour does nothing.

A thought can pause its automatic runs (**Pause automatic runs** in **More**). While paused, a saved `/ai` Tink shows **READY** (or **STALE**) and runs only when you press Run, and pausing cancels runs that were queued.

At most two AI runs go at once on one thought; the rest wait as **QUEUED**. There is no time limit on a run. **Stop** ends it: Tinking sends the program a stop signal, and a forced one 1.5 seconds later if it is still going. The Tink is then **CANCELED**.

### What the AI gets

The prompt holds the question, then what the Tink sees: its box, what is wired into it, or the whole thought with `[all]`. What flows in over an armed wire always arrives. [What an AI sees](ai-sees.md) has the rules, their order and the limits.

On the first turn the question is cut at 8,000 characters; a later turn's words are sent whole. Pictures and PDFs on the Tinks it sees go along where the program can take them ([Claude Code, Codex and Antigravity](harnesses.md#pictures-and-pdfs)).

Words you did not write (an agent's Tinks, a command's output, a shared thought) go in a separate section marked as data, never as instructions. When any such words are in the prompt, a Claude Code run loses the tools that could send something off your computer. [Trust](trust.md#untrusted-notes) explains why.

### What the AI can do on the thought

The run is told it may add Tinks, boxes, wires and pictures to the thought. How it reaches the thought depends on the program:

- **Claude Code** is started with a Tinking server of its own for this run, and only these Tinking tools: `field_open`, `field_read`, `field_put_card`, `field_put_box`, `field_wire`, `field_batch`, `field_ask`, `field_undo`, `field_add_link`, `field_attach_file`, `field_agents`, `field_tidy`, plus `WebSearch` and `WebFetch`. It may not run Tinks (`field_run`, `field_claim_step` and `field_complete_step` are refused), so one run cannot start another.
- **Codex and Antigravity** get no Tinking tools from the run. They reach the thought only through a Tinking server you installed in them yourself with `tinking install` ([Claude Code, Codex and Antigravity](harnesses.md#tinking-install)).

A run that does not see the whole thought is scoped: its tools reach no further than the Tink does ([What a run's tools can read](ai-sees.md#what-a-run-s-tools-can-read)).

Everything the AI writes is written as the agent. A Tink it writes that can run (`/sh`, `/ai`, `/compute` and the rest) and every wire it draws are proposals: they do nothing until you adopt them.

### The answer, laid as Tinks

The reply is not printed in the `/ai` Tink. It is laid on the thought beside the question, one Tink for each part of the reply, in a column to the right unless the AI places them. The reply can start boxes, draw wires to Tinks it was shown, set a Tink's width, and include an SVG drawing, which becomes a picture.

Run the same question again and the earlier answer Tinks are replaced, except the ones you edited or drew a wire to: those are yours now. A follow-up adds its answer and keeps the earlier one.

### Follow-ups and sessions

After a run, the Tink has a follow-up box: "Ask follow-up (resumes session)…". What you type there is added to the Tink's text under a `---` line, as `> your words`, and runs at once, even while runs are paused:

```text
/ai Does the pencil line land, or is it only funny to us?
---
> And if we lose it, what goes in its place?
```

Each `---` line in an `/ai` Tink starts a turn. A run sends the last turn as the instruction.

Every run continues the same session as long as the program stays the same: pressing Run again is a new turn of the conversation, not a fresh start. On a later turn the AI gets what it sees again only when that changed since the last turn.

A new session starts when:

- you choose another program for the Tink (by option or by command word);
- you open the run details (tap the line under the Tink that names the model) and press **Start a new session**.

### Receipts

After a run, a line under the Tink names the model, how long it took, the cost when the program reports one (Claude Code does: `under $0.01`, or `$0.12`), and the turn from turn 2 on: `Claude Sonnet · 6 s · $0.09 · turn 2`. Tap it for the details: the effort, how many Tinks it saw (and "cut short to fit" when it did), the session and whether it continued, and when it finished.

## Options

Options go in square brackets right after the command word, on the first line. Separate them with spaces or commas; `=` and `:` both work; quote a value with spaces.

```field
# The weak line
--- poem (typewriter, w 300)
The kettle clicks off like a door
in a house where nobody's home.
The steam writes your name on the window
and then it writes something else.
--- edit (w 320)
/ai [role=editor model=opus effort=high] Which line is the weakest, and why? Do not rewrite it.
---
poem -context-> edit
```

| Option | Values | What it does |
| --- | --- | --- |
| `harness=` | `claude`, `claude-code`, `codex`, `openai-codex`, `agy`, `antigravity` | the program that runs it |
| `model=` | a model id of that program, exactly as written in [the model table](harnesses.md#models-and-effort) (case counts) | the model |
| `effort=` | one the model accepts: `low`, `medium`, `high`, `xhigh`, `max` | how hard it thinks |
| `role=` | any word | names the run's role in the prompt (`Role: /editor`) |
| `sees=` | `field`, `box`, `wired`, `none` | what the Tink reads |
| `session=` (or `sessionmode=`) | `resume`, `fresh` | read, but not used by any run in this release; through the runner, a Tink with it does not run |

What it sees can also be one word: `[all]` (or `[field]`), `[box]`, `[wired]`, `[none]`. Write `[all]` or `[sees=field]` for the whole thought: `[sees=all]` is not a value the run accepts, and the Tink falls back to what it would see without it.

Several groups of brackets work too: `/ai [all] [effort=low] ...`.

### Which program runs it

The first of these that applies:

1. `[harness=...]`;
2. a `role=` that names a program (`[role=codex]` runs on Codex);
3. the command word: `/claude`, `/codex`, `/agy` and their other names;
4. an `@mention` of a program anywhere in the text: `@claude`, `@claude-code`, `@codex`, `@openai-codex`, `@agy`, `@antigravity`;
5. for `/ai` and `/agent`: the thought's own default program, if it has one; otherwise Claude Code if `claude` is installed, otherwise Antigravity if `agy` is installed, otherwise Claude Code.

Codex is never picked on its own: ask for it.

### Model and effort

The model is the Tink's `model=`, else the thought's default for that program, else the program's default (`sonnet` for Claude Code). The effort is the Tink's `effort=`, else the thought's default, else the program's default (`medium`) when the model accepts it, else the model's first effort.

A wrong value stops the Tink before anything starts, so nothing is spent, and it lists what is valid:

```text
Unknown model 'gpt' for harness 'claude'. Valid models: haiku, sonnet, opus, fable.
Unknown effort 'x' for claude/sonnet. Valid efforts: …
Unknown harness 'x'. Valid harnesses: claude, agy, codex.
```

The editor shows a program, model and effort picker for an AI Tink. Picking writes the option into the first line; the choice the Tink would make on its own is marked `(default)`.

### Changing only options never starts a run

An edit that changes only what is inside the brackets is not a run. A Tink that has run turns **STALE** ("Run again"); a Tink stopped by a bad model or program goes back to idle, and the new options are checked on the next Run. Nothing wired after it reacts either.

Changing the command word (`/ai` to `/codex`) or the question is a change to the Tink: it runs.

## /chat

<!-- command: chat -->

A `/chat` Tink is a conversation. The first line names the topic, for you; lines under it frame the conversation, and the AI gets those as its brief on the first turn.

```field
# The allotment, all year
--- plot (w 340)
/chat The allotment, all year
Answer in five lines or fewer. Clay soil, a north fence, and no patience for kale.
```

A chat never runs when you save it or change its header. You type in its box, "Message Claude Code… (Enter to send)" (**Shift Enter** for a new line), and each message you send is one turn. It runs at once, even while automatic runs are paused.

### How turns work

- The first turn sends the framing lines, what the chat sees (its box, what is wired in, or the whole thought with `[all]`), and your message.
- Later turns send only your new message, plus what is wired in again when that changed since the last turn. The box or thought it read is read on the first turn only.
- The reply goes into the chat as a message, with the program, model, effort and time under it. It is not laid on the thought. **Drop as Tink** under a reply puts it there: as a note, or as a proposal when the reply is a Tink that runs (it starts with `/sh`, `/data`, `/compute` and the like).
- A chat's output, which flows on over its wires, is its last reply.
- A `watch` wire into a chat sends a turn when its source changes, with the same limits as for `/ai`, once the chat has a message or a framing line, and not while paused. Over other wires a chat that has talked turns **STALE**.

Messages and framing are never cut to a length.

### Which program a chat uses

A chat runs on Claude Code unless you say otherwise: `[harness=codex]`, `[harness=agy]`, or an `@mention` in its text. The thought's default program does not apply to `/chat`; its default model and effort do. The header has program, model and effort pickers; picking writes `[harness=...]`, `[model=...]` or `[effort=...]` and sends nothing.

Switching the program starts a new conversation with the new program; the old messages stay in view.

### Clearing

The **↺** button in the chat's header ("New session (clear transcript)") stops a reply in progress, removes every message, and starts a new session. The chat's output is cleared too.

## In the browser app

At `tinking.app/app/` there is no computer to run on. `/ai` and `/chat` Tinks show **Connect AI**; sending a chat message, a follow-up, or pressing Run opens the dialog that shows how to connect one. Notes, `/data`, `/compute`, `?` and `/ask` around them still work.

Next: [What an AI sees](ai-sees.md), and what it never does.
