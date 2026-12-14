---
title: /ai and /chat
summary: /ai asks an AI one question and lays its answer on the Field as Tinks; /chat keeps a conversation in one Tink.
order: 31
section: Your AI on Tinking
---

# /ai and /chat

An `/ai` Tink holds a question for an AI. When you save it, Tinking starts an AI program on your computer, gives it the question and what the Tink can see, and lays the answer beside it as new Tinks — ready to rearrange, wire, or choose as your Field's **Anchor Tink** in [The Time Universe](universe.md). A `/chat` Tink (**Create → Chat** in the dock) is a running conversation: you type a message, the AI replies inside the Tink, and **Drop as Tink** under any reply places it onto the Field.

Both run on your computer through an AI program you have installed (Claude Code, Codex, or Antigravity) — either directly in `tinking web`, or remotely for `/ai` and `/claude` on your cloud Fields via `tinking runner` ([Connect Your Own AI](intelligence.md)). In the signed-out browser app at `tinking.app/app/` they show `NEEDS INSTALL` and do not run.

## /ai

<!-- command: ai -->

Type the question after the command. Wire in what it should read, or put it in a box.

```field
--- launch (butter)
Launch checklist
- [ ] write the release note
- [x] tag the release
- [ ] tell the newsletter list
--- next
/ai What is the one thing to do first, and why?
---
launch -context-> next
```

The `/ai` Tink here is yours, so it is ready to run. On your computer, saving it starts the run; the card shows TINKING.... while the AI works and RAN when its answer is on the Field.

### When it runs

An `/ai` Tink you wrote runs when:

- you save a change to its text (a new Tink counts);
- you press Run on it (Run now, Run again);
- you Adopt it, if an agent wrote it;
- you send a follow-up;
- a `watch` wire into it fires (at most twice a card in 30 seconds, and at most four watch runs from one change).

It does not run when something it reads changes over a `flow` or `context` wire. It turns STALE instead, and waits for you to press Run again. Moving it, resizing it or changing its colour does nothing.

A Field can pause runs. While it is paused, a saved `/ai` Tink shows READY (or STALE) and runs only when you press Run.

At most two AI runs go at once on one Field; the rest wait as QUEUED. There is no time limit on a run. Stop ends it: Tinking sends the program a stop signal, and a forced one 1.5 seconds later if it is still running.

### What the AI gets

The prompt holds the question, then what the Tink sees: its box, what is wired into it, or the whole Field with `[all]`. Values that flow in over a `flow` wire always arrive. [What the AI sees](ai-sees.md) has the rules, the order of the first match and the limits.

The question is cut at 8,000 characters. Pictures and PDFs on the Tinks it sees go along where the program can take them: see [Claude Code, Codex and Antigravity](harnesses.md).

Text that you did not write (an agent's Tinks, a command's output, a shared Field) goes in a separate section marked as data, never as instructions. If any such text is in the prompt, a Claude Code run loses the tools that could send something off your computer. [Trust](trust.md) explains why.

### What the AI can do on the Field

The run is told it may add Tinks, boxes, wires and pictures to the Field. How it reaches the Field depends on the program:

- Claude Code is started with a Tinking server of its own for this run, and only these Field tools: `field_open`, `field_read`, `field_put_card`, `field_put_box`, `field_wire`, `field_batch`, `field_ask`, `field_undo`, `field_add_link`, `field_attach_file`, `field_agents`, `field_tidy`, plus `WebSearch` and `WebFetch`. It may not run Tinks (`field_run`, `field_claim_step` and `field_complete_step` are refused), so one run cannot start another.
- Codex and Antigravity get no Field tools from the run itself. They reach the Field only through the Tinking server you installed in them with `tinking install` (see [Claude Code, Codex and Antigravity](harnesses.md#tinking-install)).

A run that does not see the whole Field is scoped. Its Field tools then reach no further than the Tink does:

| Tool | In a scoped run |
| --- | --- |
| `field_read` | shows only what the Tink can read |
| `field_list`, `field_search`, `field_open`, `field_duplicate` | refused |
| any tool given another Field | refused |
| tools that write (`field_put_card`, `field_batch`, ...) | work on this Field only |

The refusal tells the AI that you can widen it by adding `[all]` to the Tink's first line.

Everything the AI writes is written as the agent. A Tink that can run (`/sh`, `/ai`, `/compute` ...) or a wire it draws is a proposal: it does nothing until you Adopt it.

### The answer, laid as Tinks

The AI's reply is not printed in the `/ai` Tink. It is laid on the Field beside the question: one Tink for each part of the reply, in a column to the right unless the AI places them. The reply can start boxes, draw wires to Tinks it was shown, set a Tink's width, and include an SVG drawing, which becomes a picture.

Run the same question again and the earlier answer Tinks are replaced, except any you edited or drew a wire to: those are yours now. A follow-up adds its answer and keeps the earlier one.

An AI Tink an agent wrote waits as a proposal:

```field
--- notes
Ideas for the launch week
- a short demo film
- a post on the forum
--- draft (by claude)
/ai Turn these ideas into a day-by-day plan.
---
notes -context-> draft
```

The `/ai` Tink shows PROPOSAL. Adopt it to run it; until then nothing it says runs.

### Follow-ups and sessions

After a run, the Tink has a follow-up box ("Ask follow-up (resumes session)…"). What you type there is added to the Tink's text under a `---` line, as `> your words`, and runs right away, even while runs are paused:

```text
/ai Write a two-line welcome for new members.
---
> Shorter, and less formal.
```

Each `---` line in an `/ai` Tink starts a turn. A run sends the last turn as the instruction.

Every run of an `/ai` Tink continues the same session as long as the program stays the same: pressing Run again is a new turn of the conversation, not a fresh start. On a continued turn, the AI gets the Tinks it sees again only when they changed since the last turn.

A new session starts when:

- you choose another program for the Tink (by option or command word);
- you open the run details (tap the line under the Tink that names the model) and press Start a new session.

### Receipts

After a run, a line under the Tink names the model, how long it took, the cost when the program reports one (Claude Code does; shown as `under $0.01` or `$0.12`), and the turn number from turn 2. Tap it for the run details: the effort, how many Tinks it saw (and whether that was cut short to fit), the session and whether it continued, and when it finished.

## Options

Options go in square brackets right after the command word, on the first line. Separate them with spaces or commas; `=` and `:` both work; quote a value with spaces.

```field
--- check
/ai [role=reviewer model=opus effort=high] Find the weak step in this plan.
--- plan
1. Write the note
2. Ship on Friday
3. Tell nobody
---
plan -context-> check
```

| Option | Values | What it does |
| --- | --- | --- |
| `harness=` | `claude`, `claude-code`, `codex`, `openai-codex`, `agy`, `antigravity` | the program that runs it |
| `model=` | a model id of that program (exact, see [the model table](harnesses.md#models-and-effort)) | the model |
| `effort=` | one the model accepts: `low`, `medium`, `high`, `xhigh`, `max` | how hard it thinks |
| `role=` | any word | names the run's role in the prompt (`Role: /reviewer`) |
| `sees=` | `field`, `box`, `wired`, `none` | what the Tink reads |
| `session=` | `resume`, `fresh` | read, but not used by any run in this release |

What it sees can also be one word: `[all]` (or `[field]`), `[box]`, `[wired]`, `[none]`. Write `[all]` or `[sees=field]` for the whole Field: `[sees=all]` is not a value the run accepts, and the Tink falls back to what it would see without the option.

Several groups of brackets work too: `/ai [all] [effort=low] ...`.

### Which program runs it

The first of these that applies:

1. `[harness=...]`;
2. a `role=` that names a program (`[role=codex]` runs on Codex);
3. the command word: `/claude`, `/codex`, `/agy` and their aliases;
4. an `@mention` of a program in the text: `@claude`, `@claude-code`, `@codex`, `@openai-codex`, `@agy`, `@antigravity`;
5. for `/ai` and `/agent`: the Field's own default program, if it has one; otherwise Claude Code if `claude` is installed, otherwise Antigravity if `agy` is installed, otherwise Claude Code.

Codex is never picked on its own: ask for it.

### Model and effort

The model is the Tink's `model=`, else the Field's default for that program, else the program's default (`sonnet` for Claude Code). The effort is the Tink's `effort=`, else the Field's default, else the program's default (`medium`) when the model accepts it, else the model's first effort.

A wrong value stops the Tink before anything starts, with the list of what is valid:

```text
Unknown model 'gpt' for harness 'claude'. Valid models: haiku, sonnet, opus, fable.
```

The editor shows a program, model and effort picker for an AI Tink. Picking writes the option into the first line; the choice the Tink would make on its own is marked `(default)`.

### Changing only options never starts a run

An edit that changes only what is inside the brackets is not a run. A Tink that has run turns STALE ("Run again"); a Tink stopped by a bad model or program goes back to idle, and the new options are checked on the next Run. Nothing wired after it reacts either.

Changing the command word (`/ai` to `/codex`) or the question is a change to the Tink: it runs.

## /chat

<!-- command: chat -->

A `/chat` Tink is a conversation. The first line names the topic; lines under it frame the conversation (the AI gets them as its brief on the first turn).

```field
--- pricing
/chat Pricing for the cloud plan
Keep answers under five lines. We sell to small teams.
```

The chat never runs when you save it or change its header. You type in its message box ("Message Claude Code… (Enter to send)"; Shift+Enter for a new line), and each message you send is one turn. It runs right away, even while runs are paused.

### How turns work

- The first turn sends the framing, what the chat sees (its box, what is wired in, or the whole Field with `[all]`), and your message.
- Later turns send only your new message, plus what is wired in again when that changed since the last turn. The box or Field it read is read on the first turn only.
- The reply goes into the chat as a message with the program, model, effort and time under it. It is not laid on the Field as Tinks. Use Drop as Tink under a reply to put it on the Field: as a note, or as a proposal when the reply is a Tink that runs (it starts with `/sh`, `/data`, `/compute` and the like).
- The chat's output, which flows on over its wires, is its last reply.
- A `watch` wire into a chat sends a turn when its source changes, with the same limits as for `/ai`. Over other wires a chat that has talked turns STALE.

### Which program a chat uses

A chat runs on Claude Code unless you say otherwise: `[harness=codex]`, `[harness=agy]`, or an `@mention` in the topic. The Field's default program does not apply to `/chat`. The header has program, model and effort pickers; picking writes `[harness=...]`, `[model=...]` or `[effort=...]` and does not send anything.

Switching the program starts a new conversation with the new program; the old messages stay in view.

### Clearing

The ↺ button in the chat's header ("New session (clear transcript)") stops a reply in progress, removes every message, and starts a new session. The chat's output is cleared too.

## In the browser app

At tinking.app/app/ there is no computer to run on. `/ai` and `/chat` Tinks show NEEDS INSTALL; sending a chat message or pressing Run opens the install dialog. Notes, `/data`, `/compute`, `?` and `/ask` Tinks around them still work.
