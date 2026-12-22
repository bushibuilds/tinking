---
title: /compute
summary: Steps that filter, sort, group and add up what is wired in, chained with |. No AI.
order: 13
section: Kinds
---

# /compute

Steps that filter, sort, group and add up what is wired in, chained with |. No AI.

```field moons
# The widest moon
--- moons (w 330, at 0 0)
/data
| moon | planet | km | found |
| --- | --- | --- | --- |
| Io | Jupiter | 3643 | 1610 |
| Europa | Jupiter | 3122 | 1610 |
| Titan | Saturn | 5150 | 1655 |
| Triton | Neptune | 2707 | 1846 |
| Phobos | Mars | 22 | 1877 |
--- widest (sage, w 240, at 1 0)
/compute sort -km | limit 1 | template {{moon}}, {{km}} km
---
moons -> widest
```

## Rules

- A `/compute` Tink works on what is wired into it by a `flow`, `yes`, `no`, `watch` or `loop` wire, most often the rows of a [/data](data.md) Tink.
- Steps follow `/compute`, joined by `|`. Each step gets what the one before it made. Step names are not case-sensitive.
- It runs when it is saved, and again whenever what is wired in changes.
- With nothing wired in it does not run, and says "No input. Wire a data card into this one." A pipeline that starts with `calc` needs no input.
- Two or more Tinks wired in give a list of their outputs, one item each.
- A step that does not exist, or a column a table does not have, stops the Tink with an error that names it. Its output is empty, and a Tink after it works on that nothing: a `/compute count` after it shows 0. A column is checked only against rows that are there: after a `filter` that leaves none, a misspelt column gives 0.
- At tinking.app a `/compute` holds at most 100 steps, and work too heavy stops: "Stopped: too much to work out here."

<!-- steps -->

| Step | Write | Makes |
| --- | --- | --- |
| [filter](#filter) | `filter km > 3000` | the rows where the condition is true |
| [sort](#sort) | `sort km`, `sort -km`, `sort km desc` | the rows in order |
| [pick](#pick) | `pick moon, km` | the rows with only those columns |
| [map](#map) | `map km * 2`, `map r = km / 2` | a value per row, or a new column |
| [dedupe](#dedupe) | `dedupe planet` | the first row for each value |
| [group](#group) | `group planet sum km` | a row per value, with a count or a sum |
| [sum, avg, min, max](#sum-avg-min-max) | `sum km` | one number |
| [count](#count) | `count` | how many |
| [limit, take](#limit-and-take) | `limit 3` | the first rows |
| [template](#template) | `template {{moon}}: {{km}}` | a line of text a row |
| [calc](#calc) | `calc value * 2` | one value from the whole result |

### In the editor

<!-- command: compute -->

### One step a line

After the first line, each line is a step too. A line, or the part after a `|`, that starts with `#` or `//` is a comment to the end of its line.

```field one-a-line
# One step a line
--- moons (w 330, at 0 0)
/data
| moon | planet | km | found |
| --- | --- | --- | --- |
| Io | Jupiter | 3643 | 1610 |
| Europa | Jupiter | 3122 | 1610 |
| Titan | Saturn | 5150 | 1655 |
| Triton | Neptune | 2707 | 1846 |
| Phobos | Mars | 22 | 1877 |
--- out (sage, w 240, at 1 0)
/compute
# the giants, widest first
filter km > 3000
sort -km
pick moon, km
---
moons -> out
```

### A compute fence in a note

A note with a fenced block marked `compute` is a `/compute` Tink: the lines in the fence are its steps. Only the first fence counts.

````field fence
# In a note
--- moons (w 330, at 0 0)
/data
| moon | planet | km | found |
| --- | --- | --- | --- |
| Io | Jupiter | 3643 | 1610 |
| Europa | Jupiter | 3122 | 1610 |
| Titan | Saturn | 5150 | 1655 |
| Triton | Neptune | 2707 | 1846 |
| Phobos | Mars | 22 | 1877 |
--- out (sage, w 240, at 1 0)
The newest find:
```compute
sort -found | limit 1 | template {{moon}}
```
---
moons -> out
````

### Splitting

`|` starts a step, except inside quotes or parentheses. `||` is "or" inside a condition.

## filter

`filter <condition>` keeps the rows where the condition is true. Each column is a name; `row` and `value` (the whole row) and `index` (its place, from 0) are names too, unless a column has that name.

- `=` and `==` are the same; `!=` is not equal. `3 = "3"` is true.
- A word without quotes beside `=` is text: `planet = Saturn`.
- `>`, `>=`, `<`, `<=` compare as numbers when both sides are numbers, else as text.
- `and` or `&&`, `or` or `||`, `not` or `!`; `+ - * / %`; `( )`.
- Functions: `contains`, `startsWith`, `endsWith`, `matches` (a regular expression), `len`, `lower`, `upper`, `abs`, `round`, `num`, `str`. The whole language is in [?](conditions.md#the-expression-language).

```field filter
# Found before 1700
--- moons (w 330, at 0 0)
/data
| moon | planet | km | found |
| --- | --- | --- | --- |
| Io | Jupiter | 3643 | 1610 |
| Europa | Jupiter | 3122 | 1610 |
| Titan | Saturn | 5150 | 1655 |
| Triton | Neptune | 2707 | 1846 |
| Phobos | Mars | 22 | 1877 |
--- out (sage, w 240, at 1 0)
/compute filter found < 1700 and km > 3500
---
moons -> out
```

## sort

`sort <column>` puts rows smallest first; `sort -<column>` or `sort <column> desc` largest first. Numbers sort as numbers, the rest as text. An empty cell sorts as 0. A row without the field comes first, or last with `desc`. `sort` alone sorts the items themselves.

```field sort
# Widest first
--- moons (w 330, at 0 0)
/data
| moon | planet | km | found |
| --- | --- | --- | --- |
| Io | Jupiter | 3643 | 1610 |
| Europa | Jupiter | 3122 | 1610 |
| Titan | Saturn | 5150 | 1655 |
| Triton | Neptune | 2707 | 1846 |
| Phobos | Mars | 22 | 1877 |
--- out (sage, w 240, at 1 0)
/compute sort -km | pick moon, km
---
moons -> out
```

## pick

`pick <column>, <column>` keeps those columns, in that order. `a.b` reaches into a JSON field.

```field pick
# Names and planets
--- moons (w 330, at 0 0)
/data
| moon | planet | km | found |
| --- | --- | --- | --- |
| Io | Jupiter | 3643 | 1610 |
| Europa | Jupiter | 3122 | 1610 |
| Titan | Saturn | 5150 | 1655 |
| Triton | Neptune | 2707 | 1846 |
| Phobos | Mars | 22 | 1877 |
--- out (sage, w 240, at 1 0)
/compute pick moon, planet
---
moons -> out
```

## map

- `map <expression>` replaces each row with a value: `map upper(moon)`.
- `map <name> = <expression>` adds a column, or replaces one of that name.

```field map
# Radius
--- moons (w 330, at 0 0)
/data
| moon | planet | km | found |
| --- | --- | --- | --- |
| Io | Jupiter | 3643 | 1610 |
| Europa | Jupiter | 3122 | 1610 |
| Titan | Saturn | 5150 | 1655 |
| Triton | Neptune | 2707 | 1846 |
| Phobos | Mars | 22 | 1877 |
--- out (sage, w 240, at 1 0)
/compute map r = round(km / 2) | pick moon, r
---
moons -> out
```

## dedupe

`dedupe <column>` keeps the first row for each value. `dedupe` alone drops rows that are exactly alike.

```field dedupe
# One a planet
--- moons (w 330, at 0 0)
/data
| moon | planet | km | found |
| --- | --- | --- | --- |
| Io | Jupiter | 3643 | 1610 |
| Europa | Jupiter | 3122 | 1610 |
| Titan | Saturn | 5150 | 1655 |
| Triton | Neptune | 2707 | 1846 |
| Phobos | Mars | 22 | 1877 |
--- out (sage, w 240, at 1 0)
/compute dedupe planet | pick planet, moon
---
moons -> out
```

## group

`group <column>` makes a row for each value, in the order each first appears.

| Write | Each row holds |
| --- | --- |
| `group planet` | `planet`, `count`, `items` (its rows) |
| `group planet count` | `planet`, `count` |
| `group planet sum km` | `planet`, `sum`, `count` |
| `group planet avg km` | `planet`, `avg`, `count` |
| `group planet min km` | `planet`, `min`, `count` |
| `group planet max km` | `planet`, `max`, `count` |

In a group with no numbers, `sum`, `min` and `max` are 0.

```field group
# Per planet
--- moons (w 330, at 0 0)
/data
| moon | planet | km | found |
| --- | --- | --- | --- |
| Io | Jupiter | 3643 | 1610 |
| Europa | Jupiter | 3122 | 1610 |
| Titan | Saturn | 5150 | 1655 |
| Triton | Neptune | 2707 | 1846 |
| Phobos | Mars | 22 | 1877 |
--- out (sage, w 240, at 1 0)
/compute group planet sum km | sort -sum
---
moons -> out
```

## sum, avg, min, max

`sum`, `avg`, `min` and `max` of a column give one number. Cells that are not numbers are left out. On a table the column is needed; on a list of numbers it is not. With nothing to add, `sum` and `avg` give 0, `min` and `max` give nothing.

```field numbers
# Four numbers
--- moons (w 330, at 0 0)
/data
| moon | planet | km | found |
| --- | --- | --- | --- |
| Io | Jupiter | 3643 | 1610 |
| Europa | Jupiter | 3122 | 1610 |
| Titan | Saturn | 5150 | 1655 |
| Triton | Neptune | 2707 | 1846 |
| Phobos | Mars | 22 | 1877 |
--- avg (sage, w 150, at 1 0)
/compute avg km
--- min (sage, w 150, at 2 0)
/compute map km | min
--- max (sage, w 150, at 1 1)
/compute max km
--- sum (sage, w 150, at 2 1)
/compute sum km
---
moons -> avg
moons -> min
moons -> max
moons -> sum
```

## count

`count` gives how many rows; 1 for a single value, 0 for nothing.

```field count
# Found after 1800
--- moons (w 330, at 0 0)
/data
| moon | planet | km | found |
| --- | --- | --- | --- |
| Io | Jupiter | 3643 | 1610 |
| Europa | Jupiter | 3122 | 1610 |
| Titan | Saturn | 5150 | 1655 |
| Triton | Neptune | 2707 | 1846 |
| Phobos | Mars | 22 | 1877 |
--- out (sage, w 240, at 1 0)
/compute filter found > 1800 | count
---
moons -> out
```

## limit and take

`limit <n>` keeps the first n rows; `take` is the same step. n is a whole number.

```field limit
# The first two
--- moons (w 330, at 0 0)
/data
| moon | planet | km | found |
| --- | --- | --- | --- |
| Io | Jupiter | 3643 | 1610 |
| Europa | Jupiter | 3122 | 1610 |
| Titan | Saturn | 5150 | 1655 |
| Triton | Neptune | 2707 | 1846 |
| Phobos | Mars | 22 | 1877 |
--- out (sage, w 240, at 1 0)
/compute sort moon | take 2 | pick moon
---
moons -> out
```

## template

`template <text>` makes a line from each row: `{{column}}` is that column, `{{value}}` or `{{.}}` the whole row (as JSON for a row). Quotes round the whole template are removed. A list gives a list of lines; one value, one line.

```field template
# Lines
--- moons (w 330, at 0 0)
/data
| moon | planet | km | found |
| --- | --- | --- | --- |
| Io | Jupiter | 3643 | 1610 |
| Europa | Jupiter | 3122 | 1610 |
| Titan | Saturn | 5150 | 1655 |
| Triton | Neptune | 2707 | 1846 |
| Phobos | Mars | 22 | 1877 |
--- out (sage, w 240, at 1 0)
/compute template {{moon}} goes round {{planet}}
---
moons -> out
```

## calc

`calc <expression>` works on the whole result so far. Its names: `value` (the result), `count` (how many items; 1 for one value, 0 for nothing), and, when the result is one record, its fields.

```field calc
# Calc
--- moons (w 330, at 0 0)
/data
| moon | planet | km | found |
| --- | --- | --- | --- |
| Io | Jupiter | 3643 | 1610 |
| Europa | Jupiter | 3122 | 1610 |
| Titan | Saturn | 5150 | 1655 |
| Triton | Neptune | 2707 | 1846 |
| Phobos | Mars | 22 | 1877 |
--- total (sage, w 200, at 1 0)
/compute sum km | calc round(value / count)
--- answer (sage, w 200, at 1 1)
/compute calc 6 * 7
---
moons -> total
```

## field

`field <what>` reads the Tinks or boxes on the Thought itself, with no wire needed, and updates as the Thought changes. `<what>` can be `tinks`, `images`, `videos`, `audio`, `files`, `links`, `todos`, `ai`, `notes`, or `boxes`.

```field field
# Count notes on this Thought
--- a (w 200, at 0 0)
First idea
--- b (w 200, at 0 1)
Second idea
--- out (sage, w 220, at 1 0)
/compute field notes | count
```

## Errors

The Tink stops, says each problem in a sentence, and its output is empty.

```field typo error
# Two typos
--- moons (w 330, at 0 0)
/data
| moon | planet | km | found |
| --- | --- | --- | --- |
| Io | Jupiter | 3643 | 1610 |
| Europa | Jupiter | 3122 | 1610 |
| Titan | Saturn | 5150 | 1655 |
| Triton | Neptune | 2707 | 1846 |
| Phobos | Mars | 22 | 1877 |
--- typo (w 240, at 1 0)
/compute filter kn > 3000 | sortt km
---
moons -> typo
```

| Mistake | The Tink says |
| --- | --- |
| a step that does not exist | `Unknown step "sortt". Did you mean "sort"?`, or the list of steps |
| a column the table does not have | `No column "kn". Columns are: moon, planet, km, found.` |
| a name `calc` cannot find | `Unknown name "x". Names you can use: value, count.` |
| a function that does not exist | `Unknown function "sun". Did you mean "len"?`, or the list of functions |
| `filter` with no condition | `filter needs a condition, like: filter qty > 2` |
| `sum` on a table with no column | `sum needs a column, like: sum moon. Columns are: …` |
| `limit` without a whole number | `limit needs a whole number, like: limit 5` |
| `group` with another word | `Unknown grouping "median". Use count, sum, avg, min or max.` |
| dividing by zero | `Division by zero in "km / 0".` |
| a condition cut short | `"km >" is incomplete.` |
| no steps | `No steps. Try: filter qty > 2 \| sum qty` |

### When you press Run

A Run puts a sage `∴ Result` Tink beside a `/compute` that ran with no `flow`, `yes` or `no` wire out, holding its output, joined by a wire labelled `∴`. Later Runs update the same Tink.

## With

- [/data](data.md): the rows.
- [Wire](wires.md): what goes in, and on.
- [?](conditions.md): a yes or no about the answer.
- [/ask](ask.md): a person's answer as input.

## Keys

| Do | Computer | Phone |
| --- | --- | --- |
| Make one | Type `/compute` at the start of a Tink, or `/` and choose it | **Create** → **⋯**, then the kind |
| Wire rows in | see [Wire](wires.md#keys) | the same |
