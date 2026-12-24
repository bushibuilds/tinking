---
title: /every
summary: A timed trigger Tink that fires wired Tinks on a schedule.
order: 15
section: Kinds
---

# /every

A timed trigger Tink that fires wired Tinks on a schedule (aliases: `/trigger`, `/cron`).

```field every
# Morning check
--- t (butter, w 220, at 0 0)
/every day at 09:00
Daily summary
--- c (sky, w 240, at 1 0)
/compute pick count, schedule, payload
---
t -> c
```

## Rules

<!-- command: every -->

- Start a Tink with `/every`, `/trigger`, or `/cron` followed by a schedule.
- When the schedule fires (or when you click **Run** to fire it immediately), the Tink emits `{ firedAt, count, schedule, payload }` and triggers everything wired downstream via `flow` or `watch` wires.
- Add `[paused]` to the first line to pause a schedule without deleting the Tink: `/every 15m [paused]`.
- Lines below the first line become an optional `payload` string passed into wired Tinks.
- Like `/ai` and `/sh`, a `/every` Tink written by someone else or by an agent waits for **Adopt** before it can ever fire ([Trust](trust.md)).

## Schedule formats

| Format | Examples |
| --- | --- |
| Intervals (30s minimum) | `/every 30s`, `/every 15m`, `/every 2h`, `/every 1d` |
| Daily | `/every day at 09:00`, `/every daily at 9:30am` |
| Weekly and weekdays | `/every mon at 08:30`, `/every weekdays at 09:00` |
| Standard 5-field cron | `/cron 0 9 * * 1-5`, `/cron */30 * * * *` |

## Where it runs

- **On your computer (`tinking web`):** Tinking checks your local Thoughts every 15 seconds and fires any due `/every` Tinks, cascading into wired `/compute`, `?`, `/ai`, `/chat`, and `/sh` Tinks.
- **At `tinking.app`:** Your background Mac runner (`tinking runner on`) checks your **trusted** Thoughts every 30 seconds, fires due `/every` Tinks on the live Thought, and runs any wired downstream AI or shell Tinks under your runner's trust rules.

## With

- [Wire](wires.md): connect a `/every` Tink with `flow` or `watch` wires to `/compute`, `?`, `/ai`, `/chat`, or `/sh`.
- [/ai](ai.md): run recurring summaries, checks, or coding tasks on a schedule.
- [Trust](trust.md): a proposal `/every` Tink never fires until you Adopt it.
