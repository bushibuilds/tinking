---
title: /data
summary: Rows other Tinks can use: a table, CSV, TSV, JSON or plain lines.
order: 12
section: Kinds
aliases: put-a-table-down=rules, what-it-can-read=forms, only-the-rows-that-matter=fields-and-specifics, shallow-and-deep=shallow, where-the-rows-go=what-flows-out
---

# /data

Rows other Tinks can use: a table, CSV, TSV, JSON or plain lines.

```field moons-data
# Moons
--- moons (w 300, at 0 0)
/data [fields: moon, km; specifics: km > 3000]
| moon | km | found |
| --- | --- | --- |
| Io | 3643 | 1610 |
| Europa | 3122 | 1610 |
| Phobos | 22 | 1877 |
| Titan | 5150 | 1655 |
--- n (sage, w 150, at 1 0)
/compute count
---
moons -> n
```

## Rules

<!-- command: data -->

<!-- command: table -->

- `/data`, `/table`, `/records`, `/types`, `/csv` and `/sheet` are one kind; the label shows the word written. The rows go under the first line.
- On the first line only three things count: a bracket, `file:`, and `(shallow)` or `(deep)`. Anything else there is dropped.
- It takes nothing in. What it holds flows out along its wires, and changes every Tink after it as it changes.
- Cells pasted from a spreadsheet become a sky `/data` Tink: "Created /data table from spreadsheet paste".
- At tinking.app a table longer than 60,000 characters is worked out on a computer, not in the service.

### Forms

Tried in this order; the first that fits is kept:

| Written | Read as when | Flows out |
| --- | --- | --- |
| JSON | the text starts with `[`, `{` or `"` and parses | the value as written |
| a pipe table | the first two lines both hold a `\|` | a record a row, named by the header |
| TSV | the first two lines both hold a tab | a record a row |
| CSV | the first two lines both hold a comma | a record a row |
| anything else | always | a list of the lines, as text |

- Pipe tables: lines with no `|` are dropped; `| --- |` lines are skipped wherever they are; a short row gets empty cells, extra cells are dropped; a header with no rows is two plain lines.
- CSV and TSV: the first line is the header. `"` or `'` opens a quote anywhere, so `Gran's soup,4` is read as one value without its apostrophe: write `"Gran's soup",4`. `""` in quotes is a quote mark.

### Cells

| Cell | Becomes |
| --- | --- |
| `3`, `-1.5`, `.5`, `007` | a number (`007` is 7) |
| `true`, `false`, `null` | those, in lower case only |
| empty | empty text |
| `1,000`, `3 kg`, `1e3`, `TRUE` | text |

In CSV a quoted `"42"` is still 42; in a pipe table the quotes stay.

### Fields and specifics

A bracket on the first line keeps some columns and rows before anything flows out: `/data [fields: moon, km; specifics: km > 3000]`.

- `fields: a, b` keeps those columns, in that order. A column that is not there is drawn as `—`.
- `specifics: <condition>, <condition>` keeps the rows where every condition is true, in the [expression language](conditions.md#the-expression-language). A mistake here is quiet: an unknown name or a division by zero drops rows with no error.
- A bracket with neither word stays as words. Neither applies to a single JSON object.

### Shallow

`(shallow)` sends `{count, fields, sample}` (the first three rows) instead of every row; `(deep)`, the default, sends them all.

### file:

`/data file:moons.csv` reads its rows from a file on your computer, in the folder Tinking was started in; `.json`, `.csv` and `.tsv` set the form. A path out of that folder is refused: `Data file path escapes workspace: <path>`, or `Data file symlink escapes workspace: <path>`. It runs only in `tinking web` or `tinking mcp`; at tinking.app it says NEEDS YOUR COMPUTER (at `/app/`, Connect AI), and the runner does not run it. With no rows of its own, a `/data` reads the first `.csv`, `.tsv`, `.json` or text file attached to it.

### What flows out

| Into | Gets |
| --- | --- |
| `/compute` | the records |
| `?` | the list as `value`, its length as `count` |
| an AI Tink | the rows as JSON |
| `/sh` | the rows as JSON, on standard input and in `FIELD_INPUT` |

The Tink draws its rows with a bar: `4 rows · 3 cols`, or `3/4 rows · 3/3 cols` when it is cut. A column of numbers sits to the right, so a table with only one numeric column looks as if its first column were empty.

## With

- [/compute](compute.md): add the rows up.
- [?](conditions.md): a yes or no about them.
- [Wire](wires.md): where they go.

## Keys

| Do | Computer | Phone |
| --- | --- | --- |
| Make one | Type `/data` at the start of a Tink, or `/` and choose it | **Create** → **⋯** → **Table**: cells, **Add a row**, **Add a column** |
| From a spreadsheet | Paste the cells | the same |
