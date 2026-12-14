---
title: ? (conditions)
summary: A ? Tink answers yes or no about what is wired into it, and only the matching wire carries on.
order: 43
section: Deep Fields & Computation
---

# ? (conditions)

A Tink whose first line starts with `?` tests what is wired into it and answers Yes or No. Draw a `yes` wire and a `no` wire out of it: the wire that matches the answer carries the input on, and the Tinks on the other wire are skipped.

```field
--- launch
Launch checklist
- [x] Page written
- [ ] Links checked
--- all-done
? not contains("[ ]")
--- ship (sage)
Ship it
--- wait (peach)
Not yet: something is still open
---
launch -> all-done
all-done -yes-> ship
all-done -no-> wait
```

Tick "Links checked": the answer turns to Yes, `ship` runs and `wait` is skipped.

<!-- command: ? -->

`?` and `/if` are the same command: `/if count > 0` and `? count > 0` do the same thing. Lines after the first are joined onto it with spaces, so a long condition can wrap.

## How the path is chosen

| Wire out of the `?` | Carries on when the answer is |
| --- | --- |
| `yes` | Yes |
| `no` | No |
| `flow`, when the `?` has no `yes` wire | Yes (a plain wire is a yes wire then) |
| `flow`, when the `?` also has a `yes` wire | Always |

What goes along the wire is the `?` Tink's input, unchanged: the rows, the text, the number. The `?` adds nothing and takes nothing away, so a `/compute` after it works on the same table.

A Tink reached only by wires that were not taken is skipped, and so is everything after it. The wire not taken is drawn faded, and the `?` Tink shows its answer: `Yes` or `No`, and when the left side of a comparison is short, its value (`count is 2`).

When you draw a wire out of a `?` Tink, the first one is a `yes` wire and the second a `no` wire. You can change either in the wire's settings ([Wires](wires.md)).

```field
--- orders
/data
| customer | total |
| --- | --- |
| Ada | 40 |
| Ben | 15 |
| Cleo | 60 |
--- big
/compute filter total >= 50
--- any-big
? count > 0
--- call (sage)
/compute template Call {{customer}} today
--- quiet (peach)
No big orders this week
---
orders -> big
big -> any-big
any-big -yes-> call
any-big -no-> quiet
```

Change Cleo's 60 to 30: `big` is empty, the answer is No, and `quiet` runs instead of `call`.

## Names a ? can use

The names depend on what is wired in.

| Input | `value` | `count` | `text` | Also |
| --- | --- | --- | --- | --- |
| A table (from `/data`, `/compute`) | The list of rows | The number of rows | The rows as JSON | |
| A single record (JSON object, `(shallow)` summary) | The record | 1, unless the record has a field named `count` (a `(shallow)` summary does: its row count) | The record as JSON | Each field of the record, by name |
| A note | Its text | 1 | Its text | |
| A note with a checklist | `{text, todos}` | 1 | The note's text | `todos`: a list of `{checked, text}` |
| A number | The number | 1 | The number as text | |
| A line of text, an `/ask` answer | The text | 1 | The text | |
| Nothing, `false` or `null` | Nothing | 0 | Empty | |

Two Tinks wired in give a list of their two outputs, so `count` is 2.

A name it cannot find stops the Tink with an error that lists the names it can use. The `?` Tink's own text is there too, as `cardText`.

```field error
--- plan
/data
{"plan": "team", "seats": 5}
--- check
? seat >= 5
---
plan -> check
```

That one says: `Unknown name "seat". Names you can use: value, count, text, plan, seats.`

A record's fields make short conditions:

```field
--- plan
/data
{"plan": "team", "seats": 5}
--- team-size
? plan = team and seats >= 5
--- invite (sage)
Send the team invite
---
plan -> team-size
team-size -yes-> invite
```

## The expression language

A `?` condition, a [`filter`](compute.md#filter) or [`map`](compute.md#map) step, a [`calc`](compute.md#calc) step, a data Tink's `specifics:` and a loop wire's `until:` all use this language.

### Values

| Write | Is |
| --- | --- |
| `42`, `3.5`, `.5` | A number |
| `"paid"` or `'paid'` | Text; `\n`, `\t` and `\"` work inside |
| `true`, `false`, `null` | Those values |
| `seats`, `plan.name` | A name, and a field inside it |
| `paid` (a bare word that is not a name) | Text, when it is compared with `=` or `!=` or given to a text function |

A dot reaches into a record. It cannot pick an item of a list by number.

### Operators

From the one that binds least to the one that binds most:

| Operators | Meaning |
| --- | --- |
| `or`, `\|\|` | Either is true |
| `and`, `&&` | Both are true |
| `=`, `==`, `!=` | Equal, not equal. A number and the same number as text are equal: `3 = "3"` |
| `>`, `>=`, `<`, `<=` | Compare as numbers when both sides are numbers, else as text. A missing side makes it false |
| `+`, `-` | Add and subtract; `+` joins when either side is text |
| `*`, `/`, `%` | Multiply, divide, remainder. Dividing by 0 is an error |
| `not`, `!`, `-` | Not, and minus in front of a number |
| `( )` | Group |

`and`, `or` and `not` can be written in any case. Text comparisons are case-sensitive: use `lower()` when case should not count.

### Functions

| Function | Gives |
| --- | --- |
| `contains(x)` | True when the input's `text` contains `x` |
| `contains(a, b)` | True when the text `a` contains `b`; when `a` is a list, when it holds the item `b` |
| `startsWith(a, b)` | True when `a` starts with `b` |
| `endsWith(a, b)` | True when `a` ends with `b` |
| `matches(a, pattern)` | True when `a` matches the regular expression; a pattern that is not valid gives false |
| `len(x)` | The length of a text or a list, the number of fields of a record, else 0 |
| `lower(x)`, `upper(x)` | The text in lower or upper case |
| `abs(x)` | The number without its sign |
| `round(x)` | The nearest whole number |
| `num(x)` | `x` as a number |
| `str(x)` | `x` as text |

Function names can be written in any case. In the text functions the second value may be a bare word: `startsWith(city, Por)`. A function that does not exist is an error that suggests the closest one.

```field
--- notes
Standup, Tuesday
Blocked: the signup page is slow
--- blocked
? contains("Blocked") or contains("blocked")
--- flag (peach)
Someone is blocked: talk after standup
---
notes -> blocked
blocked -yes-> flag
```

Delete the word "Blocked" from the note and `flag` is skipped.

## When it does not run

- With nothing wired in, a `?` Tink does not run. It says "No input. Wire a data card into this one." and stays idle.
- An empty condition (`?` alone) is an error: "The expression is empty."
- A condition it cannot read is an error that quotes where it stopped: `Could not read "text has x" (stopped at "has x").`

A `?` in error decides nothing and passes nothing on: the Tinks after it wait until you fix it.

## In a Run

When you press Run, a `?` runs after the Tinks that flow into it, and a branch not taken is skipped for that Run. An AI Tink on a branch not taken is not asked anything. See [Wires](wires.md) for how the other wire kinds behave in a Run.
