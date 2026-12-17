---
title: /data and /table
summary: Put the rows down and let them settle it. A Tink that holds a table, pasted as pipes, CSV, TSV or JSON, and passes it on to whatever is wired to it.
order: 22
section: Make it work
kind: story
becomes: the one with receipts
says: I settle it with a table.
face: best-sandwich
short: Rows that settle arguments.
---

# /data and /table

Every group chat has an argument that should have been a table.

```field best-sandwich
# The best sandwich, settled
backdrop clay
--- anchor (strong, size 44, ink white, w 360, at 0 0)
The best sandwich, settled
--- sandwich (w 280, at 1 0, nudge 0 12)
https://tinking.app/docs/art/b-sandwich.svg
--- votes (butter, w 360, at 0 1)
/data
| sandwich | crunch | mess | votes |
| --- | --- | --- | --- |
| Fish finger | 7 | 4 | 5 |
| Egg and cress | 2 | 2 | 3 |
| Chip butty | 6 | 8 | 6 |
| Banh mi | 9 | 5 | 7 |
| Cheese and pickle | 5 | 3 | 4 |
--- verdict (w 280, at 1 1, nudge 0 40)
/compute sort -votes | limit 1 | template {{sandwich}}. The court has spoken.
---
votes -> verdict
draw ink: underline verdict, thick
```

Give the chip butty 8 votes and watch the court change its mind. Nobody had to raise their voice.

> Put the rows down and let them settle it.

## Put a table down

Write `/data` on a Tink's first line and the rows under it. That is the whole trick. The rows can be a Markdown pipe table, CSV, TSV or JSON, whatever you had in your clipboard.

Or skip the typing: copy cells from a spreadsheet and paste them onto the thought. They land as a sky-blue `/data` Tink, and the app says "Created /data table from spreadsheet paste".

The Tink draws its rows as a small table, with a bar that counts them (`5 rows · 4 cols`). Numbers sit to the right, a missing value shows as `—`, and a table too big for the Tink is clipped: press the bar to see it all. A single record shows as `key: value` lines, plain lines as a list, and a single number large.

Whatever the Tink holds flows along its wires to the next Tink: a sum, a question, an AI, a command.

<!-- command: data -->

<!-- command: table -->

`/data` and `/table` are the same Tink, and so are `/records`, `/types`, `/csv` and `/sheet`. The label shows the word you typed, so pick the one that reads best. From the **⋯** list in **Create**, `/data` starts you with a pipe table and `/table` with `item,qty`.

## What it can read

It tries each form in this order and keeps the first that fits:

| You write | It is read this way when | What flows out |
| --- | --- | --- |
| JSON | the text starts with `[`, `{` or `"` and parses | the JSON value as written |
| A pipe table | the first two lines both have a `\|` | one record per row, named by the header |
| TSV | the first two lines both have a tab | one record per row |
| CSV | the first two lines both have a comma | one record per row |
| Anything else | always | a list of the lines, as text |

There is no `key: value` form: `name: Ada` is a line of text.

### Pipe tables

The first row is the header. The `| --- |` line is optional, and skipped wherever it sits. A short row gets empty values; extra cells are dropped. A line with no `|` in it is left out.

A header and its `| --- |` line with no rows under them make no table: they flow out as two plain lines.

### CSV and TSV

The first line is the header. Quotes keep commas inside a value, so `"front row, left"` stays one value, and `""` inside quotes is a quote mark.

```field
# Ticket stubs
--- stubs
/table
band,venue,price,note
The Lamps,The Crown,12,"front row, left"
Ada Sun,Union Chapel,28,"seated, sadly"
Small Weather,a boat,9,
--- spent (lavender)
/compute sum price | template On live music this year: {{value}}
---
stubs -> spent
```

One thing bites: a single quote opens a quote too, wherever it is. `Gran's soup,4` runs to the end of the line as one value. Put a value with an apostrophe in double quotes: `"Gran's soup",4`.

### JSON

A JSON list of objects is a table like any other. A single object flows out as one record, which a `?` can test field by field ([Conditions](conditions.md)).

```field
# Tonight's loaf
--- loaf
/data
{"loaf": "rye", "proof_hours": 14, "oven": "very hot"}
--- ready
? proof_hours >= 12
--- bake (peach)
Into the oven. Do not open the door.
---
loaf -> ready
ready -yes-> bake
```

Change `14` to `9` and the rye waits.

### Plain lines

Anything that is not a table is a list of lines. `/compute count` counts them.

```field
# Supper club, Thursday
--- guests
/data
Ada
Ben
Cleo
Dev
Noor
--- chairs (sky)
/compute count | template {{value}} chairs, one wobbly
---
guests -> chairs
```

### What a cell becomes

| Cell | Becomes |
| --- | --- |
| `3`, `-1.5`, `.5`, `5.`, `007` | a number (`007` is 7) |
| `true`, `false` | true or false (lower case only: `TRUE` is text) |
| `null` | null |
| empty | empty text |
| `1,000`, `3 kg`, `1e3`, anything else | text |

Quotes do not keep a number as text: a quoted `"42"` is still 42.

A CSV header on its own, with no row under it, is a plain line, so it flows out as a list holding that line.

## Only the rows that matter

A bracket on the first line keeps some columns and some rows before anything flows out:

- `fields: a, b` keeps those columns, in that order. A column that does not exist is left out.
- `specifics: <condition>` keeps the rows where the condition is true. Several conditions, separated by commas, must all be true, so a condition here cannot hold a comma of its own (no `contains(a, b)`).
- Put both in one bracket, with a `;` between them.

```field
# Who needs water this week
--- plants
/data [fields: plant, room; specifics: thirst > 2]
| plant | room | thirst |
| --- | --- | --- |
| Fern | bathroom | 4 |
| Cactus | sill | 1 |
| Basil | kitchen | 5 |
| Snake plant | hall | 1 |
--- jug (sage)
/compute template {{plant}}, {{room}}
---
plants -> jug
```

The conditions speak the same language as [`filter`](compute.md#filter), with one difference: a mistake here is quiet. A name that is not a column, or a division by zero, gives no error; the rows just drop. A bracket that holds neither `fields:` nor `specifics:` is not a bracket at all: it stays as the first line of the text and spoils the table under it.

## (shallow) and (deep)

`/data (shallow)` sends a summary instead of every row: how many there are, the column names, and the first three. It is for an AI Tink that needs the shape of a long table, not all of it. `(deep)`, the default, sends every row.

```field
# A setlist, in brief
--- setlist
/data (shallow)
| song | key | mins |
| --- | --- | --- |
| Opener | E | 3 |
| The slow one | C | 6 |
| Crowd pleaser | G | 4 |
| Encore | A | 5 |
--- long
? count > 3
---
setlist -> long
```

What flows out of `setlist` is one record: `{"count": 4, "fields": ["song", "key", "mins"], "sample": [...]}`. The `?` reads its `count`, so delete a song and the answer turns to No. Steps that add up rows, like `sum mins`, have no rows to work on in a summary. A single JSON object is the same shallow or deep.

## file:

`/data file:stubs.csv` reads its rows from a file on your computer instead of from the Tink.

- The path is relative to the folder Tinking runs in: the one you started `tinking web` in, or the one your AI tool started the MCP server in.
- `.csv` is read as CSV, `.tsv` as TSV, `.json` as JSON, and anything else the way the Tink's own text is. A `.csv` or `.tsv` file of one line gives no rows.
- A path that leads out of that folder, with `..`, as an absolute path or through a link, is refused: `Data file path escapes workspace: <path>` or `Data file symlink escapes workspace: <path>`. A file that is not there stops the Tink with the system's own error, naming the full path.
- With `file:`, rows written on the Tink are ignored. `fields:`, `specifics:` and `(shallow)` still work: `/data file:stubs.csv (shallow)`.

A web page cannot read your files, so a `file:` Tink waits here, and at tinking.app, and runs only in Tinking on your computer.

```field
# The whole shoebox of stubs
--- stubs
/data file:ticket-stubs.csv
```

A `/data` Tink with no rows of its own also reads a file attached to it: the first one that is `.csv`, `.tsv` or `.json`, or that has text in it.

Anything else written after `/data` on the first line, other than a bracket, `file:` or `(shallow)`, is dropped.

## Where the rows go

A data Tink takes nothing in. Wire it out:

| The Tink it flows into | Gets |
| --- | --- |
| `/compute` | the list of records, to filter, sort and add up ([/compute](compute.md)) |
| `?` | the list as `value`, with `count` the number of rows ([Conditions](conditions.md)) |
| `/ai` and the other AI commands | the rows as JSON in the prompt ([What an AI sees](ai-sees.md)) |
| `/sh` | the rows as JSON, on standard input and in `FIELD_INPUT` ([/sh](sh.md)) |

Two or more Tinks flowing into one give it a list of their outputs, one item each, not one long table.

```field
# Two record fairs
--- spring
/data
| record | paid |
| --- | --- |
| Blue Hours | 18 |
--- autumn
/data
| record | paid |
| --- | --- |
| Night Market | 32 |
| Small Weather | 12 |
--- fairs (sage)
/compute count
---
spring -> fairs
autumn -> fairs
```

`fairs` counts 2: one item for each Tink wired in, however many rows each holds.

Next: [/compute](compute.md), to add it up, or [Conditions](conditions.md), to make it decide something.
