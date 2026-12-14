---
title: /compute
summary: Filter, sort, group and add up the rows wired into a Tink, with steps chained by |. Runs live, no AI.
order: 42
section: Deep Fields & Computation
---

# /compute

A `/compute` Tink works on what is wired into it: usually the rows of a [/data](data.md) Tink. Write steps after `/compute`, chained with `|`; each step gets what the one before it made. The result shows on the Tink and flows on to the next one, and it updates as soon as the rows change.

```field
--- orders
/data
| customer | city | total | status |
| --- | --- | --- | --- |
| Ada | Lisbon | 40 | paid |
| Ben | Porto | 15 | unpaid |
| Ada | Lisbon | 25 | paid |
| Cleo | Porto | 60 | paid |
--- paid (sage)
/compute filter status = paid | sum total
---
orders -> paid
```

Change Ben's `unpaid` to `paid`: the total goes from 125 to 140.

<!-- command: compute -->

## Steps

<!-- steps -->

| Step | You write | It makes |
| --- | --- | --- |
| [filter](#filter) | `filter total > 20` | The rows where the condition is true |
| [sort](#sort) | `sort total`, `sort -total`, `sort total desc` | The rows in order |
| [pick](#pick) | `pick customer, total` | The rows with only those columns |
| [map](#map) | `map total * 2`, `map vat = total * 0.23` | A new value per row, or a new column |
| [dedupe](#dedupe) | `dedupe customer` | The first row for each value |
| [group](#group) | `group city sum total` | One row per value, with a count or a sum |
| [sum](#sum-avg-min-max), [avg](#sum-avg-min-max), [min](#sum-avg-min-max), [max](#sum-avg-min-max) | `sum total` | One number |
| [count](#count) | `count` | How many rows |
| [limit](#limit-and-take), [take](#limit-and-take) | `limit 3` | The first rows |
| [template](#template) | `template {{customer}}: {{total}}` | A line of text per row |
| [calc](#calc) | `calc value * 1.23` | One value from the whole result so far |

Step names are not case-sensitive. A step that does not exist, or a column that is not in the table, stops the Tink with an error that says so ([Errors](#errors)); it never quietly gives 0.

## Writing a pipeline

### Chaining with |

Each `|` starts a step. `||` is not a step break: it means "or" inside a condition. A `|` inside quotes or parentheses does not break a step either.

### One step a line

After the first line, every line is a step too. A line that starts with `#` or `//` is a comment. This Tink does the same as `/compute filter status = paid | sort -total | pick customer, total`:

```field
--- orders
/data
| customer | city | total | status |
| --- | --- | --- | --- |
| Ada | Lisbon | 40 | paid |
| Ben | Porto | 15 | unpaid |
| Ada | Lisbon | 25 | paid |
| Cleo | Porto | 60 | paid |
--- best (sage)
/compute
# paid orders, biggest first
filter status = paid
sort -total
pick customer, total
---
orders -> best
```

### A compute fence in a note

A note that holds a fenced block marked `compute` is a `/compute` Tink too: the steps are the lines inside the fence, and the words around it stay as they are.

````field
--- orders
/data
| customer | city | total | status |
| --- | --- | --- | --- |
| Ada | Lisbon | 40 | paid |
| Ben | Porto | 15 | unpaid |
| Cleo | Porto | 60 | paid |
--- top (sage)
Our biggest customer this month:
```compute
sort -total | limit 1 | template {{customer}}
```
---
orders -> top
````

### What it works on

A `/compute` Tink needs something wired in by a flow, yes, no, watch or loop wire ([Wires](wires.md)). With nothing wired in it does not run; it says "No input. Wire a data card into this one." and stays idle.

```field
--- alone
/compute sum total
```

The one exception is a pipeline that starts with [calc](#calc): it can make a value from nothing.

Any Tink's output can be wired in, not only a table: a number, a line of text, a list of lines. When two or more Tinks are wired in, the input is a list of their outputs, one item for each.

## filter

`filter <condition>` keeps the rows where the condition is true.

Inside the condition, each column of the row is a name: `total`, `city`. Three more names are always there: `row` and `value` (the whole row) and `index` (its place, counting from 0). Text without quotes on one side of `=` is read as text, so `status = paid` and `status == "paid"` are the same.

| Write | Meaning |
| --- | --- |
| `=` or `==`, `!=` | Equal, not equal (`3 = "3"` is true) |
| `>` `>=` `<` `<=` | Compare as numbers when both sides are numbers, else as text |
| `and` or `&&`, `or` or `\|\|`, `not` or `!` | Combine |
| `+` `-` `*` `/` `%` | Arithmetic; `+` joins text |
| `( )` | Group |
| `contains(city, "or")`, `startsWith`, `endsWith`, `matches` | Text tests (`matches` takes a regular expression) |
| `len`, `lower`, `upper`, `abs`, `round`, `num`, `str` | Functions |

The whole language, with every function, is in [Conditions](conditions.md#the-expression-language).

```field
--- orders
/data
| customer | city | total | status |
| --- | --- | --- | --- |
| Ada | Lisbon | 40 | paid |
| Ben | Porto | 15 | unpaid |
| Ada | Lisbon | 25 | paid |
| Cleo | Porto | 60 | paid |
--- porto (sage)
/compute
filter city = Porto and total >= 20
---
orders -> porto
```

## sort

`sort <column>` puts the rows in order, smallest first. For largest first, write `sort -<column>` or `sort <column> desc`; `asc` is the default and may be written too.

Numbers sort as numbers, other values as text. An empty cell sorts as 0 among numbers. A row that has no such field at all (a JSON row without it) comes first in ascending order and last in descending order. `sort` with no column sorts the items themselves, for a list of numbers or lines.

```field
--- orders
/data
| customer | city | total | status |
| --- | --- | --- | --- |
| Ada | Lisbon | 40 | paid |
| Ben | Porto | 15 | unpaid |
| Cleo | Porto | 60 | paid |
--- by-total (sage)
/compute pick customer, total | sort total desc
---
orders -> by-total
```

## pick

`pick <column>, <column>, ...` keeps only those columns, in the order you list them. `a.b` picks a field inside a JSON value.

```field
--- orders
/data
| customer | city | total | status |
| --- | --- | --- | --- |
| Ada | Lisbon | 40 | paid |
| Ben | Porto | 15 | unpaid |
| Cleo | Porto | 60 | paid |
--- who (sage)
/compute
pick customer, city
---
orders -> who
```

## map

`map` works row by row, with the same names as `filter`. It has two forms:

- `map <expression>` replaces each row with the expression's value: `map upper(customer)` makes a list of names.
- `map <name> = <expression>` adds a column (or replaces one of that name) and keeps the row: `map vat = round(total * 0.23)`.

```field
--- orders
/data
| customer | city | total | status |
| --- | --- | --- | --- |
| Ada | Lisbon | 40 | paid |
| Ben | Porto | 15 | unpaid |
| Cleo | Porto | 60 | paid |
--- with-vat (sage)
/compute
map vat = round(total * 0.23)
pick customer, total, vat
---
orders -> with-vat
```

```field
--- orders
/data
| customer | city | total | status |
| --- | --- | --- | --- |
| Ada | Lisbon | 40 | paid |
| Ben | Porto | 15 | unpaid |
| Cleo | Porto | 60 | paid |
--- names (sage)
/compute filter total > 20 | map upper(customer)
---
orders -> names
```

## dedupe

`dedupe <column>` keeps the first row for each value in that column and drops the rest. `dedupe` with no column drops rows that are exactly alike.

```field
--- orders
/data
| customer | city | total | status |
| --- | --- | --- | --- |
| Ada | Lisbon | 40 | paid |
| Ben | Porto | 15 | unpaid |
| Ada | Lisbon | 25 | paid |
| Cleo | Porto | 60 | paid |
--- customers (sage)
/compute
dedupe customer
pick customer, city
---
orders -> customers
```

## group

`group <column>` makes one row for each value in the column. What else goes in that row depends on what follows:

| You write | Each row holds |
| --- | --- |
| `group city` | `city`, `count`, and `items`: the rows in that group |
| `group city count` | `city`, `count` |
| `group city sum total` | `city`, `sum` (of `total`), `count` |
| `group city avg total` | `city`, `avg`, `count` |
| `group city min total` | `city`, `min`, `count` |
| `group city max total` | `city`, `max`, `count` |

Groups keep the order in which their first row appears.

```field
--- orders
/data
| customer | city | total | status |
| --- | --- | --- | --- |
| Ada | Lisbon | 40 | paid |
| Ben | Porto | 15 | unpaid |
| Ada | Lisbon | 25 | paid |
| Cleo | Porto | 60 | paid |
--- by-city (sage)
/compute
group city sum total
sort -sum
---
orders -> by-city
```

## sum, avg, min, max

`sum <column>`, `avg <column>`, `min <column>` and `max <column>` turn the rows into one number. Values that are not numbers, and empty cells, are left out. On a table the column is needed; on a plain list of numbers it is not.

Without a column, they work on the items themselves: use that on a list of numbers, such as the output of `map`.

With nothing to add up, `sum` and `avg` give 0, and `min` and `max` give nothing (null).

```field
--- orders
/data
| customer | city | total | status |
| --- | --- | --- | --- |
| Ada | Lisbon | 40 | paid |
| Ben | Porto | 15 | unpaid |
| Ada | Lisbon | 25 | paid |
| Cleo | Porto | 60 | paid |
--- average (sage)
/compute
avg total
--- biggest (sage)
/compute filter city = Lisbon | max total
--- smallest (sage)
/compute map total | min
--- all (sage)
/compute filter total > 0 | sum total
---
orders -> average
orders -> biggest
orders -> smallest
orders -> all
```

## count

`count` gives the number of rows. On a single value that is not a list it gives 1, and on nothing it gives 0. It takes no column.

```field
--- orders
/data
| customer | city | total | status |
| --- | --- | --- | --- |
| Ada | Lisbon | 40 | paid |
| Ben | Porto | 15 | unpaid |
| Cleo | Porto | 60 | paid |
--- unpaid (sage)
/compute filter status != paid | count
---
orders -> unpaid
```

## limit and take

`limit <n>` keeps the first n rows. `take <n>` is the same step under another name. n must be a whole number.

```field
--- orders
/data
| customer | city | total | status |
| --- | --- | --- | --- |
| Ada | Lisbon | 40 | paid |
| Ben | Porto | 15 | unpaid |
| Ada | Lisbon | 25 | paid |
| Cleo | Porto | 60 | paid |
--- top-two (sage)
/compute sort -total | limit 2 | pick customer, total
--- first (sage)
/compute sort customer | take 1 | template {{customer}}
---
orders -> top-two
orders -> first
```

## template

`template <text>` turns each row into a line of text. `{{column}}` is replaced by that column's value, and `{{value}}` (or `{{.}}`) by the whole row: as JSON for a row of a table, as it is for a number or a line of text. Quotes around the whole template are removed, so `template "{{customer}}: {{total}}"` keeps its spaces exactly.

On a list it makes a list of lines; on a single value it makes one line.

```field
--- orders
/data
| customer | city | total | status |
| --- | --- | --- | --- |
| Ada | Lisbon | 40 | paid |
| Ben | Porto | 15 | unpaid |
| Cleo | Porto | 60 | paid |
--- reminders (sage)
/compute filter status = unpaid | template {{customer}} still owes {{total}} euros
--- headline (sage)
/compute sum total | template Total this month: {{value}}
---
orders -> reminders
orders -> headline
```

## calc

`calc <expression>` works on the whole result so far, not row by row. Its names are:

| Name | Holds |
| --- | --- |
| `value` | The result so far: a number, a list, a line of text |
| `count` | The number of items when it is a list; 1 for a single value; 0 for nothing |
| each field | When the result so far is a single record, each of its fields |

Use it to finish a number (`sum total | calc value * 1.23`), or to start a pipeline from nothing: `/compute calc 6 * 7` runs with no wire.

```field
--- orders
/data
| customer | city | total | status |
| --- | --- | --- | --- |
| Ada | Lisbon | 40 | paid |
| Ben | Porto | 15 | unpaid |
| Cleo | Porto | 60 | paid |
--- with-tax (sage)
/compute sum total | calc round(value * 1.23)
--- share (sage)
/compute filter status = paid | calc count + " of 3 paid"
--- answer (sage)
/compute calc 6 * 7
---
orders -> with-tax
orders -> share
```

## Errors

When a step cannot do what it says, the Tink stops with an error, shows each problem in a plain sentence, and passes nothing on. The Tinks after it do not get a wrong number.

```field error
--- orders
/data
| customer | city | total | status |
| --- | --- | --- | --- |
| Ada | Lisbon | 40 | paid |
| Ben | Porto | 15 | unpaid |
--- typo
/compute filter totl > 20 | sortt total
---
orders -> typo
```

What the Tink says, for each kind of mistake:

| Mistake | What the Tink says |
| --- | --- |
| A step that does not exist | `Unknown step "sortt". Did you mean "sort"?` or the list of steps |
| A column that is not in the table | `No column "totl". Columns are: customer, city, total, status.` |
| A name in `calc` it cannot find | `Unknown name "x". Names you can use: value, count.` |
| A function that does not exist | `Unknown function "sun". Did you mean "len"?` or the list of functions |
| `filter` with no condition | `filter needs a condition, like: filter qty > 2` |
| `sum`, `avg`, `min` or `max` on a table with no column named | `sum needs a column, like: sum total. Columns are: customer, city, total, status.` |
| `limit` or `take` without a whole number | `limit needs a whole number, like: limit 5` |
| `group` with another word than count, sum, avg, min, max | `Unknown grouping "median". Use count, sum, avg, min or max.` |
| Dividing by zero | `Division by zero in "total / 0".` |
| A condition cut short | `"total >" is incomplete.` |
| `/compute` with no steps | `No steps. Try: filter qty > 2 \| sum qty` |

Fix the text and the Tink runs again at once.

## When you press Run

Edits run a `/compute` Tink live. When you press Run for the whole Field, a `/compute` Tink with nothing wired out of it also gets a sage `∴ Result` Tink beside it, holding its output. A Run puts that Tink there once and updates it on later Runs.
