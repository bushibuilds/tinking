---
title: /data and /table
summary: A Tink that holds rows. Paste a pipe table, CSV, TSV or JSON; wire it into /compute, ? or an AI, or float it as an Anchor Tink.
order: 41
section: Deep Fields & Computation
---

# /data and /table

A `/data` or `/table` Tink holds a table. Put the command on the first line and the rows under it, as a Markdown pipe table, CSV, TSV or JSON. The Tink reads the rows into a list of records, and that list is what flows along its wires to the next Tink.

```field
--- stock
/data
| item | qty | price |
| --- | --- | --- |
| pens | 3 | 1.5 |
| ink | 7 | 4 |
| paper | 12 | 0.2 |
--- total (sage)
/compute sum qty
---
stock -> total
```

Change a `qty` in the table: the sum beside it updates.

## The commands

<!-- command: data -->

<!-- command: table -->

`/data` and `/table` do the same thing, and so do their aliases (`/records`, `/types`, `/csv`, `/sheet`). The only difference is the label the Tink shows: it shows the word you typed. Pick the one that reads best in your Field.

## What a data Tink can hold

The Tink reads its text (everything after the first line) in this order and keeps the first form that fits:

| You write | When it is read this way | What flows out |
| --- | --- | --- |
| JSON | The text starts with `[`, `{` or `"` and parses as JSON | The JSON value as written |
| A pipe table | The first two lines both contain `\|` | One record per row, keyed by the header |
| TSV | The first two lines both contain a tab | One record per row |
| CSV | The first two lines both contain a comma | One record per row |
| Anything else | Always | A list of the lines, as text |

There is no `key: value` form. Lines like `name: Ada` are read as plain lines of text.

### Pipe tables

The first row is the header. The `| --- |` line under it is optional. A row with fewer cells than the header gets empty values; extra cells are dropped.

### CSV and TSV

The first line is the header. A value in quotes keeps its commas: `"1,000"` stays one value. Single quotes quote a value too.

```field
--- prices
/table
item,price,note
pens,1.5,"blue, black"
ink,4,
paper,0.2,"A4, 80 g"
--- dearest (sage)
/compute sort -price | limit 1 | template {{item}} costs {{price}}
---
prices -> dearest
```

### JSON

A JSON list of objects is a table like any other. A single JSON object flows out as one record, which a `?` Tink can test field by field (see [conditions](conditions.md)).

```field
--- plan
/data
{"plan": "team", "seats": 5}
--- enough
? seats >= 5
---
plan -> enough
```

### Plain lines

Text that is not a table becomes a list of lines. `/compute count` counts them.

```field
--- guests
/data
Ada
Ben
Cleo
--- how-many (sage)
/compute count
---
guests -> how-many
```

### Values

Cells are read as values, not only text:

| Cell | Becomes |
| --- | --- |
| `3`, `-1.5`, `.5`, `007` | A number (`007` is 7) |
| `true`, `false` | true or false |
| `null` | null |
| empty | empty text |
| `1,000`, `3 kg`, anything else | Text |

A table needs a header and at least one row. A header on its own (`item,qty` with nothing under it) is read as plain lines, so it flows out as a list holding that one line.

## Choosing rows and columns

Put a bracket on the first line to keep only some rows and some columns before anything flows out:

- `fields: a, b` keeps those columns, in that order.
- `specifics: <condition>` keeps the rows where the condition is true. Separate several conditions with commas; a row must meet all of them. Because of that, a condition here cannot hold a comma of its own (no `contains(a, b)`).
- Put both in one bracket, separated by `;`.

The conditions use the same expression language as [`filter`](compute.md#filter).

```field
--- stock
/data [fields: item, qty; specifics: qty > 2]
| item | qty | shelf |
| --- | --- | --- |
| pens | 3 | A |
| ink | 7 | B |
| tape | 1 | A |
--- low (sage)
/compute count
---
stock -> low
```

A bracket that holds neither `fields:` nor `specifics:` is ignored.

## (shallow) and (deep)

`/data (shallow)` sends a summary of the table instead of every row: how many rows there are, the column names, and the first three rows. Use it when an AI Tink needs the shape of a large table, not all of it. `(deep)`, the default, sends every row.

```field
--- orders
/data (shallow)
| id | customer | total |
| --- | --- | --- |
| 1 | Ada | 40 |
| 2 | Ben | 15 |
| 3 | Ada | 25 |
| 4 | Cleo | 60 |
--- busy
? count > 3
---
orders -> busy
```

What flows out of `orders` is one record: `{"count": 4, "fields": ["id", "customer", "total"], "sample": [...]}`. The `?` reads the summary's `count`, so deleting a row turns its answer to No. Steps that add up rows, like `sum total`, have no rows to work on in a summary.

## file:

`/data file:prices.csv` reads its rows from a file on your computer instead of from the Tink's text.

- The path is relative to the folder Tinking runs in (the folder you started `tinking web` in, or the one your AI tool started the MCP server in).
- `.csv` is read as CSV, `.tsv` as TSV, `.json` as JSON; anything else is read the way the Tink's own text is.
- A path that leads out of that folder, with `..` or through a link, is refused.
- `fields:`, `specifics:` and `(shallow)` work on a file too: `/data file:orders.csv (shallow)`.

A page in a browser cannot read your files, so a `file:` Tink waits there and does not run.

```field
--- orders
/data file:orders.csv
```

This one runs on your computer. There, the Tink reads `orders.csv` and its rows flow on like any others. A file that is not there stops the Tink with an error naming the path.

A `/data` Tink with no rows of its own also reads a `.csv`, `.tsv` or `.json` file attached to it.

## What the next Tink receives

A data Tink takes nothing in. Wire it out to pass its rows on:

| The Tink it flows into | What it gets |
| --- | --- |
| `/compute` | The list of records, to filter, sort and add up ([/compute](compute.md)) |
| `?` | The list, as `value`; `count` is the number of rows ([conditions](conditions.md)) |
| `/ai` and the other AI commands | The rows as JSON in the prompt |
| `/sh` | The rows as JSON in the `FIELD_INPUT` environment variable |

When two or more Tinks flow into one, it receives a list of their outputs, one item each, not one long table.

```field
--- march
/data
| item | qty |
| --- | --- |
| pens | 3 |
--- april
/data
| item | qty |
| --- | --- |
| pens | 5 |
| ink | 2 |
--- inputs (sage)
/compute count
---
march -> inputs
april -> inputs
```

`inputs` counts 2: one item for each Tink wired in.
