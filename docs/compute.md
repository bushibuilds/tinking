---
title: /compute
summary: Filter, sort, group and add up the rows wired into a Tink, in steps chained with |. It runs as you type, with no AI.
order: 23
headline: Nobody has to do the maths out loud.
section: Make it work
kind: reference
becomes: the one who does the maths so nobody else has to
says: I make tables settle arguments.
face: film-night
short: Filter, sort, group and add up, live.
---

# /compute

A `/compute` Tink works on what is wired into it, usually the rows of a [/data](data.md) Tink. Write steps after `/compute`, chained with `|`; each step gets what the one before it made. The answer shows on the Tink, flows on to the next one, and changes as soon as the rows do.

```field film-night
# Film night decides itself
backdrop graphite
--- anchor (serif, size 32, ink white, w 300, at 0 0)
Film night, Friday. Nothing over 100 minutes.
--- ballot (w 330, at 0 1)
/data
| film | mins | votes |
| --- | --- | --- |
| A Very Long Lunch | 141 | 6 |
| Soup Season | 88 | 4 |
| Moon, Again | 96 | 5 |
| The Last Bus | 79 | 3 |
--- tonight (sage, w 300, at 1 1)
/compute filter mins <= 100 | sort -votes | limit 1 | template Tonight: {{film}}, {{mins}} minutes
---
ballot -> tonight
draw amber: loop around tonight
```

Change `141` to `99` and A Very Long Lunch wins on votes. Nobody had to count.

<!-- command: compute -->

## Steps

<!-- steps -->

| Step | You write | It makes |
| --- | --- | --- |
| [filter](#filter) | `filter price < 20` | The rows where the condition is true |
| [sort](#sort) | `sort price`, `sort -price`, `sort price desc` | The rows in order |
| [pick](#pick) | `pick record, price` | The rows with only those columns |
| [map](#map) | `map price * 2`, `map vat = price * 0.23` | A new value per row, or a new column |
| [dedupe](#dedupe) | `dedupe artist` | The first row for each value |
| [group](#group) | `group artist sum price` | One row per value, with a count or a sum |
| [sum](#sum-avg-min-max), [avg](#sum-avg-min-max), [min](#sum-avg-min-max), [max](#sum-avg-min-max) | `sum price` | One number |
| [count](#count) | `count` | How many rows |
| [limit](#limit-and-take), [take](#limit-and-take) | `limit 3` | The first rows |
| [template](#template) | `template {{record}}: {{price}}` | A line of text per row |
| [calc](#calc) | `calc value * 1.23` | One value from the whole result so far |

Step names are not case-sensitive. A step that does not exist, or a column that is not in the table, stops the Tink with an error that says so ([Errors](#errors)); it never quietly gives 0.

Every example below works on the same crate of records. Change a price and watch each answer follow.

## Writing a pipeline

### Chaining with |

Each `|` starts a step. `||` is not a step break: it means "or" inside a condition. A `|` inside quotes or parentheses does not break a step either.

### One step a line

After the first line, every line is a step too. A line that starts with `#` or `//` is a comment. This Tink does the same as `/compute filter state = sealed | sort -price | pick record, price`:

```field one-a-line
# Sealed, dearest first
--- crate
/data
| record | artist | year | price | state |
| --- | --- | --- | --- | --- |
| Blue Hours | The Lamps | 1971 | 18 | played |
| Night Market | Ada Sun | 1984 | 32 | sealed |
| Small Weather | The Lamps | 1971 | 12 | played |
| Tuesday Tapes | Ada Sun | 2003 | 24 | sealed |
--- sealed (sage)
/compute
# sealed records, dearest first
filter state = sealed
sort -price
pick record, price
---
crate -> sealed
```

### A compute fence in a note

A note that holds a fenced block marked `compute` is a `/compute` Tink too: the steps are the lines inside the fence, and the words around it stay as they are.

````field fence
# The one to frame
--- crate
/data
| record | artist | year | price | state |
| --- | --- | --- | --- | --- |
| Blue Hours | The Lamps | 1971 | 18 | played |
| Night Market | Ada Sun | 1984 | 32 | sealed |
| Small Weather | The Lamps | 1971 | 12 | played |
--- frame (sage)
The one going on the wall:
```compute
sort -price | limit 1 | template {{record}}
```
---
crate -> frame
````

### What it works on

A `/compute` Tink needs something wired in by a flow, yes, no, watch or loop wire ([Wires](wires.md)). With nothing wired in it does not run; it says "No input. Wire a data card into this one." and stays idle.

```field alone
# On its own
--- alone
/compute sum price
```

The one exception is a pipeline that starts with [calc](#calc): it can make a value from nothing.

Any Tink's output can be wired in, not only a table: a number, a line of text, a list of lines. When two or more Tinks are wired in, the input is a list of their outputs, one item for each.

## filter

`filter <condition>` keeps the rows where the condition is true.

Inside the condition, each column of the row is a name: `price`, `artist`. Three more names are always there: `row` and `value` (the whole row) and `index` (its place, counting from 0). Text without quotes on one side of `=` is read as text, so `state = sealed` and `state == "sealed"` are the same.

| Write | Meaning |
| --- | --- |
| `=` or `==`, `!=` | Equal, not equal (`3 = "3"` is true) |
| `>` `>=` `<` `<=` | Compare as numbers when both sides are numbers, else as text |
| `and` or `&&`, `or` or `\|\|`, `not` or `!` | Combine |
| `+` `-` `*` `/` `%` | Arithmetic; `+` joins text |
| `( )` | Group |
| `contains(artist, "Sun")`, `startsWith`, `endsWith`, `matches` | Text tests (`matches` takes a regular expression) |
| `len`, `lower`, `upper`, `abs`, `round`, `num`, `str` | Functions |

The whole language, with every function, is in [Conditions](conditions.md#the-expression-language).

```field filter
# Cheap, and from the seventies
--- crate
/data
| record | artist | year | price | state |
| --- | --- | --- | --- | --- |
| Blue Hours | The Lamps | 1971 | 18 | played |
| Night Market | Ada Sun | 1984 | 32 | sealed |
| Small Weather | The Lamps | 1971 | 12 | played |
| Tuesday Tapes | Ada Sun | 2003 | 24 | sealed |
--- cheap (sage)
/compute
filter year < 1980 and price <= 15
---
crate -> cheap
```

## sort

`sort <column>` puts the rows in order, smallest first. For largest first, write `sort -<column>` or `sort <column> desc`; `asc` is the default and may be written too.

Numbers sort as numbers, other values as text. An empty cell sorts as 0 among numbers. A row that has no such field at all (a JSON row without it) comes first in ascending order and last in descending order. `sort` with no column sorts the items themselves, for a list of numbers or lines.

```field sort
# Newest first
--- crate
/data
| record | artist | year | price | state |
| --- | --- | --- | --- | --- |
| Blue Hours | The Lamps | 1971 | 18 | played |
| Night Market | Ada Sun | 1984 | 32 | sealed |
| Tuesday Tapes | Ada Sun | 2003 | 24 | sealed |
--- newest (sage)
/compute pick record, year | sort year desc
---
crate -> newest
```

## pick

`pick <column>, <column>, ...` keeps only those columns, in the order you list them. `a.b` picks a field inside a JSON value.

```field pick
# Just the spines
--- crate
/data
| record | artist | year | price | state |
| --- | --- | --- | --- | --- |
| Blue Hours | The Lamps | 1971 | 18 | played |
| Night Market | Ada Sun | 1984 | 32 | sealed |
| Tuesday Tapes | Ada Sun | 2003 | 24 | sealed |
--- spines (sage)
/compute
pick artist, record
---
crate -> spines
```

## map

`map` works row by row, with the same names as `filter`. It has two forms:

- `map <expression>` replaces each row with the expression's value: `map upper(record)` makes a list of names.
- `map <name> = <expression>` adds a column (or replaces one of that name) and keeps the row: `map vat = round(price * 0.23)`.

```field map
# With the tax on
--- crate
/data
| record | artist | year | price | state |
| --- | --- | --- | --- | --- |
| Blue Hours | The Lamps | 1971 | 18 | played |
| Night Market | Ada Sun | 1984 | 32 | sealed |
| Tuesday Tapes | Ada Sun | 2003 | 24 | sealed |
--- with-vat (sage)
/compute
map vat = round(price * 0.23)
pick record, price, vat
---
crate -> with-vat
```

```field shout
# Shouted across the shop
--- crate
/data
| record | artist | year | price | state |
| --- | --- | --- | --- | --- |
| Blue Hours | The Lamps | 1971 | 18 | played |
| Night Market | Ada Sun | 1984 | 32 | sealed |
| Tuesday Tapes | Ada Sun | 2003 | 24 | sealed |
--- names (sage)
/compute filter price > 20 | map upper(record)
---
crate -> names
```

## dedupe

`dedupe <column>` keeps the first row for each value in that column and drops the rest. `dedupe` with no column drops rows that are exactly alike.

```field dedupe
# One record per artist
--- crate
/data
| record | artist | year | price | state |
| --- | --- | --- | --- | --- |
| Blue Hours | The Lamps | 1971 | 18 | played |
| Night Market | Ada Sun | 1984 | 32 | sealed |
| Small Weather | The Lamps | 1971 | 12 | played |
| Tuesday Tapes | Ada Sun | 2003 | 24 | sealed |
--- one-each (sage)
/compute
dedupe artist
pick artist, record
---
crate -> one-each
```

## group

`group <column>` makes one row for each value in the column. What else goes in that row depends on what follows:

| You write | Each row holds |
| --- | --- |
| `group artist` | `artist`, `count`, and `items`: the rows in that group |
| `group artist count` | `artist`, `count` |
| `group artist sum price` | `artist`, `sum` (of `price`), `count` |
| `group artist avg price` | `artist`, `avg`, `count` |
| `group artist min price` | `artist`, `min`, `count` |
| `group artist max price` | `artist`, `max`, `count` |

Groups keep the order in which their first row appears.

```field group
# What each artist costs me
--- crate
/data
| record | artist | year | price | state |
| --- | --- | --- | --- | --- |
| Blue Hours | The Lamps | 1971 | 18 | played |
| Night Market | Ada Sun | 1984 | 32 | sealed |
| Small Weather | The Lamps | 1971 | 12 | played |
| Tuesday Tapes | Ada Sun | 2003 | 24 | sealed |
--- by-artist (sage)
/compute
group artist sum price
sort -sum
---
crate -> by-artist
```

## sum, avg, min, max

`sum <column>`, `avg <column>`, `min <column>` and `max <column>` turn the rows into one number. Values that are not numbers, and empty cells, are left out. On a table the column is needed; on a plain list of numbers it is not.

Without a column, they work on the items themselves: use that on a list of numbers, such as the output of `map`.

With nothing to add up, `sum` and `avg` give 0, and `min` and `max` give nothing (null).

```field numbers
# The whole crate in four numbers
--- crate (w 330, at 0 0)
/data
| record | artist | year | price | state |
| --- | --- | --- | --- | --- |
| Blue Hours | The Lamps | 1971 | 18 | played |
| Night Market | Ada Sun | 1984 | 32 | sealed |
| Small Weather | The Lamps | 1971 | 12 | played |
| Tuesday Tapes | Ada Sun | 2003 | 24 | sealed |
--- average (sage, at 1 0)
/compute
avg price
--- dearest (sage, at 2 0)
/compute filter artist = "Ada Sun" | max price
--- cheapest (sage, at 1 1)
/compute map price | min
--- all (sage, at 2 1)
/compute filter price > 0 | sum price
---
crate -> average
crate -> dearest
crate -> cheapest
crate -> all
```

## count

`count` gives the number of rows. On a single value that is not a list it gives 1, and on nothing it gives 0. It takes no column.

```field count
# Still in the plastic
--- crate
/data
| record | artist | year | price | state |
| --- | --- | --- | --- | --- |
| Blue Hours | The Lamps | 1971 | 18 | played |
| Night Market | Ada Sun | 1984 | 32 | sealed |
| Tuesday Tapes | Ada Sun | 2003 | 24 | sealed |
--- sealed (sage)
/compute filter state != played | count
---
crate -> sealed
```

## limit and take

`limit <n>` keeps the first n rows. `take <n>` is the same step under another name. n must be a whole number.

```field limit
# The top two, and the first on the shelf
--- crate
/data
| record | artist | year | price | state |
| --- | --- | --- | --- | --- |
| Blue Hours | The Lamps | 1971 | 18 | played |
| Night Market | Ada Sun | 1984 | 32 | sealed |
| Small Weather | The Lamps | 1971 | 12 | played |
| Tuesday Tapes | Ada Sun | 2003 | 24 | sealed |
--- top-two (sage)
/compute sort -price | limit 2 | pick record, price
--- first (sage)
/compute sort record | take 1 | template {{record}}
---
crate -> top-two
crate -> first
```

## template

`template <text>` turns each row into a line of text. `{{column}}` is replaced by that column's value, and `{{value}}` (or `{{.}}`) by the whole row: as JSON for a row of a table, as it is for a number or a line of text. Quotes around the whole template are removed, so `template "{{record}}: {{price}}"` keeps its spaces exactly.

On a list it makes a list of lines; on a single value it makes one line.

```field template
# Labels for the bins
--- crate
/data
| record | artist | year | price | state |
| --- | --- | --- | --- | --- |
| Blue Hours | The Lamps | 1971 | 18 | played |
| Night Market | Ada Sun | 1984 | 32 | sealed |
| Tuesday Tapes | Ada Sun | 2003 | 24 | sealed |
--- labels (sage)
/compute filter state = sealed | template {{record}} by {{artist}}, still sealed
--- headline (sage)
/compute sum price | template The crate is worth {{value}}
---
crate -> labels
crate -> headline
```

## calc

`calc <expression>` works on the whole result so far, not row by row. Its names are:

| Name | Holds |
| --- | --- |
| `value` | The result so far: a number, a list, a line of text |
| `count` | The number of items when it is a list; 1 for a single value; 0 for nothing |
| each field | When the result so far is a single record, each of its fields |

Use it to finish a number (`sum price | calc value * 1.23`), or to start a pipeline from nothing: `/compute calc 6 * 7` runs with no wire.

```field calc
# Tax, a share, and an answer
--- crate
/data
| record | artist | year | price | state |
| --- | --- | --- | --- | --- |
| Blue Hours | The Lamps | 1971 | 18 | played |
| Night Market | Ada Sun | 1984 | 32 | sealed |
| Tuesday Tapes | Ada Sun | 2003 | 24 | sealed |
--- with-tax (sage)
/compute sum price | calc round(value * 1.23)
--- share (sage)
/compute filter state = sealed | calc count + " of 3 sealed"
--- answer (sage)
/compute calc 6 * 7
---
crate -> with-tax
crate -> share
```

## Errors

When a step cannot do what it says, the Tink stops with an error, shows each problem in a plain sentence, and passes nothing on. The Tinks after it do not get a wrong number.

```field typo error
# Two typos, two sentences
--- crate
/data
| record | artist | year | price | state |
| --- | --- | --- | --- | --- |
| Blue Hours | The Lamps | 1971 | 18 | played |
| Night Market | Ada Sun | 1984 | 32 | sealed |
--- typo
/compute filter prcie > 20 | sortt price
---
crate -> typo
```

What the Tink says, for each kind of mistake:

| Mistake | What the Tink says |
| --- | --- |
| A step that does not exist | `Unknown step "sortt". Did you mean "sort"?` or the list of steps |
| A column that is not in the table | `No column "prcie". Columns are: record, artist, year, price, state.` |
| A name in `calc` it cannot find | `Unknown name "x". Names you can use: value, count.` |
| A function that does not exist | `Unknown function "sun". Did you mean "len"?` or the list of functions |
| `filter` with no condition | `filter needs a condition, like: filter qty > 2` |
| `sum`, `avg`, `min` or `max` on a table with no column named | `sum needs a column, like: sum record. Columns are: record, artist, year, price, state.` |
| `limit` or `take` without a whole number | `limit needs a whole number, like: limit 5` |
| `group` with another word than count, sum, avg, min, max | `Unknown grouping "median". Use count, sum, avg, min or max.` |
| Dividing by zero | `Division by zero in "price / 0".` |
| A condition cut short | `"price >" is incomplete.` |
| `/compute` with no steps | `No steps. Try: filter qty > 2 \| sum qty` |

Fix the words and the Tink runs again at once.

## When you press Run

Edits run a `/compute` Tink live. When you press Run for the whole thought, a `/compute` Tink with nothing wired out of it also gets a sage `∴ Result` Tink beside it, holding its output. A Run puts that Tink there once and updates it on later Runs.
