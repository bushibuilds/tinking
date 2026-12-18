---
title: ?
summary: A yes or no about what is wired in; only the matching wire goes on.
order: 14
section: Kinds
aliases: ask-it-a-yes-or-no=rules
---

# ?

A yes or no about what is wired in; only the matching wire goes on.

```field no
# A Tink that only says no
--- n (w 150, at 0 0)
/data
| x | n |
| --- | --- |
| a | 2 |
--- q (w 160, at 1 0)
? n = 3
--- yes (butter, w 120, at 2 0)
yes
--- no (peach, w 120, at 2 1)
no
---
n -> q
q -yes-> yes
q -no-> no
```

## Rules

<!-- command: ? -->

- `?` (or `/if`) and a space, then a condition; the lines under it join on. `?count>3` with no space is a note.
- It answers **Yes** or **No**, with what it compared when that is short: `No · value is 6`.
- With nothing wired in it does not run: "No input. Wire a data card into this one."
- A condition it cannot read stops it with an error and it decides nothing.

### How the path is chosen

- A `yes` wire goes on when the answer is Yes, a `no` wire when it is No. What goes on is the `?` Tink's input, unchanged.
- A `flow` wire out of a `?` counts as `yes` when there is no `yes` wire; otherwise it always goes on.
- Tinks on the path not taken are SKIPPED, and so are the Tinks after them: "Skipped: the condition before it took the other path."
- Drawn from a `?`, the first wire is `yes`, the second `no`.

### Names

| Name | Holds |
| --- | --- |
| `value` | what flows in |
| `count` | how many items in a list; 0 for nothing; 1 for one value |
| `text` | the input as text (JSON when it is not text) |
| `cardText` | the `?` Tink's own words |
| each field | of a single record that flows in, beside the names above |

### The expression language

Used by `?`, [`filter`, `map` and `calc`](compute.md), [`specifics:`](data.md#fields-and-specifics) and [`until:`](wires.md#loop).

| Write | Means |
| --- | --- |
| `42`, `.5`, `"text"`, `'text'`, `true`, `false`, `null` | values |
| `a.b` | a field inside a field |
| `=`, `==`, `!=` | equal, not equal; `3 = "3"` is true |
| `<`, `<=`, `>`, `>=` | as numbers when both are, else as text; false when a side is missing |
| `and` `&&`, `or` `\|\|`, `not` `!` | combine (any case) |
| `+` `-` `*` `/` `%`, `( )` | arithmetic; `+` joins text |

- A bare word beside `=`, `==` or `!=` is text: `planet = Saturn`.
- Functions (any case): `contains(text, "x")`, `contains(list, item)`, `contains("x")` on the input, `startsWith`, `endsWith`, `matches` (a regular expression; false when it cannot be read), `len`, `lower`, `upper`, `abs`, `round`, `num`, `str`.
- At tinking.app someone else's pattern waits: "Uses a pattern. Adopt it to work it out."; a pattern too heavy there stops: "Stopped: too much to work out here. Run it on your computer."

| Mistake | It says |
| --- | --- |
| nothing after `?` | `The expression is empty.` |
| a word it cannot read | `Could not read "x" (stopped at "…").` |
| a bracket left open | `Missing ")" in "…".` |
| cut short | `"km >" is incomplete.` |
| a name not there | `Unknown name "x". Names you can use: value, count, text…` |
| a function not there | `Unknown function "sun". Did you mean "len"?` |
| dividing by zero | `Division by zero in "km / 0".` |

## With

- [Wire](wires.md#yes-and-no): `yes` and `no`.
- [/compute](compute.md): the same language in `filter`.
- [/data](data.md): what it tests.

## Keys

| Do | Computer | Phone |
| --- | --- | --- |
| Make one | Type `?` and a space at the start of a Tink | **Create** → **⋯** → **Yes or no** |
