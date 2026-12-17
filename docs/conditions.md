---
title: ? (conditions)
summary: Decide what happens if it rains, once. A ? Tink answers yes or no about what is wired into it, and only the matching wire carries on.
order: 24
headline: You already know what you will do if it rains.
section: Make it work
kind: story
becomes: the one who plans for rain
says: I thought of that.
face: picnic
short: Yes or no, and the right path follows.
---

# ? (conditions)

Write it down once, and the thought decides on the day.

```field picnic
# A picnic, if the sky behaves
backdrop sky
--- anchor (marker, size 40, ink #0b3d91, w 330, at 0 0)
Picnic on Saturday, if the sky behaves
--- basket (w 260, at 1 0, nudge 0 10)
https://tinking.app/docs/art/b-basket.svg
--- forecast (w 330, at 0 1)
/data
{"sky": "sun", "rain_mm": 0, "wind_kmh": 12}
--- dry (w 260, at 1 1)
? rain_mm < 2 and wind_kmh < 30
--- hill (serif, size 20, ink #0b3d91, w 300, at 0 2)
The hill above the lido. Blanket, the good cheese, the radio.
--- whale (serif, size 20, ink #6b3fa0, w 260, at 1 2)
Plan B: the museum with the big whale and the free café.
---
forecast -> dry
dry -yes-> hill
dry -no-> whale
```

Change `rain_mm` to `6`. The hill goes quiet, and the whale gets visitors.

> Plan for rain before it rains.

## Ask it a yes or no

Start a Tink with `?`, a space, and a condition. Wire something into it: a table, a record, a note, a number. It answers **Yes** or **No**, then lets only one path carry on: the `yes` wire when it is yes, the `no` wire when it is no. Everything down the other path is skipped and drawn faded.

When you draw wires out of a `?`, the first is a `yes` wire, the second a `no` wire, and any more are `yes` again. Change one in the wire's settings ([Wires and boxes](wires.md)).

<!-- command: ? -->

`?` and `/if` are the same: `? count > 0` and `/if count > 0` do the same thing. The `?` needs a space or the end of the line after it, so `?count>3` is a plain note. Lines after the first are joined onto it with spaces, so a long condition can wrap.

## How the path is chosen

| Wire out of the `?` | Carries on when the answer is |
| --- | --- |
| `yes` | Yes |
| `no` | No |
| `flow`, when the `?` has no `yes` wire | Yes (a plain wire is a yes wire then) |
| `flow`, when the `?` also has a `yes` wire | always |

What goes along the wire is the `?` Tink's input, unchanged: the rows, the text, the number. The `?` adds nothing and takes nothing away, so a `/compute` after it works on the same table.

A Tink reached only by wires that were not taken is skipped, and so is everything after it. It shows **SKIPPED**: "Skipped: the condition before it took the other path."

The `?` shows its answer, and, when the left side of a comparison is short, what it saw: `Yes · count is 4`. That detail comes with `==`, `!=`, `>`, `>=`, `<` and `<=` (not a single `=`), when the left side is 24 characters or fewer and its value is a number, a true or false, or a short line of text.

```field
# Book club, if we have a quorum
--- members
/data
| name | coming |
| --- | --- |
| Ada | yes |
| Ben | yes |
| Cleo | no |
| Dev | yes |
| Noor | yes |
--- in
/compute filter coming = yes
--- quorum
? count >= 4
--- meet (sage)
We meet. Bring the wine, and an opinion about chapter nine.
--- slower (peach)
Postponed. Read slower.
---
members -> in
in -> quorum
quorum -yes-> meet
quorum -no-> slower
```

Change Noor to `no`. Three is not a quorum, and the book club reads slower.

## Names a ? can use

The names depend on what is wired in.

| Input | `value` | `count` | `text` | Also |
| --- | --- | --- | --- | --- |
| A table (from `/data`, `/compute`) | the list of rows | the number of rows | the rows as JSON | |
| A single record (a JSON object, a `(shallow)` summary) | the record | 1 | the record as JSON | each field of the record, by name |
| A note | its text | 1 | its text | |
| A note with a checklist | `{text, todos}` | 1 | the note's text | `todos`: a list of `{checked, text, lineIndex}` |
| A number | the number | 1 | the number as text | |
| A line of text, an `/ask` answer | the text | 1 | the text | |
| `false` | false | 0 | `false` | |
| Nothing, or `null` | nothing | 0 | empty | |

A record's own fields come last, so a field named `count`, `value` or `text` takes the place of the name above. A `(shallow)` summary's `count` is its row count that way.

Two Tinks wired in give a list of their two outputs, so `count` is 2. The `?` Tink's own words are there too, as `cardText`.

A name it cannot find stops the Tink with an error that lists the names it can use:

```field error
# Pages, misspelt
--- novel
/data
{"title": "The Long Field", "pages": 412}
--- doorstop
? page >= 400
---
novel -> doorstop
```

That one says: `Unknown name "page". Names you can use: value, count, text, title, pages.`

There is one exception. A bare word next to `=`, `==` or `!=` is read as text, so `? page = 400` runs without a complaint and answers No. The same goes for a bare word as the second value of a text function, or the only value of `contains(x)`.

A record's fields make short conditions:

```field
# The second steep
--- pot
/data
{"tea": "oolong", "steep_secs": 150}
--- right
? tea = oolong and steep_secs <= 180
--- pour (sage)
Pour. Second steeps are the good ones.
---
pot -> right
right -yes-> pour
```

## The expression language

A `?` condition, a [`filter`](compute.md#filter), [`map`](compute.md#map) or [`calc`](compute.md#calc) step, a data Tink's `specifics:` and a loop wire's `until:` all speak this language.

### Values

| Write | Is |
| --- | --- |
| `42`, `3.5`, `.5` | a number |
| `"paid"` or `'paid'` | text; `\n`, `\t`, `\r` and `\"` work inside, and `\` before any other character is that character |
| `true`, `false`, `null` | those values |
| `seats`, `plan.name` | a name, and a field inside it |
| `paid` (a bare word that is not a name) | text, when it is compared with `=`, `==` or `!=` or given to a text function |

A dot reaches into a record. It cannot pick an item of a list by number.

### Operators

From the one that binds least to the one that binds most:

| Operators | Meaning |
| --- | --- |
| `or`, `\|\|` | either is true |
| `and`, `&&` | both are true |
| `=`, `==`, `!=` | equal, not equal. A number and the same number as text are equal: `3 = "3"` |
| `>`, `>=`, `<`, `<=` | compare as numbers when both sides are numbers or numeric text (`"10" > 9` is true), else as text; true and false compare as text. A missing side makes it false |
| `+`, `-` | add and subtract; `+` joins when either side is text |
| `*`, `/`, `%` | multiply, divide, remainder. Dividing by 0 is an error: `Division by zero in "<expression>".` |
| `not`, `!`, `-` | not, and minus in front of a number |
| `( )` | group |

`not` binds tighter than `=`, so `not seats = 5` means `(not seats) = 5`. Write `not (seats = 5)`, or `seats != 5`. `and`, `or` and `not` can be written in any case. Text comparisons are case-sensitive: use `lower()` when case should not count.

### Functions

| Function | Gives |
| --- | --- |
| `contains(x)` | true when the input's `text` contains `x` |
| `contains(a, b)` | true when the text `a` contains `b`; when `a` is a list, when it holds the item `b` |
| `startsWith(a, b)` | true when `a` starts with `b` |
| `endsWith(a, b)` | true when `a` ends with `b` |
| `matches(a, pattern)` | true when `a` matches the regular expression; a pattern that is not valid gives false |
| `len(x)` | the length of a text or a list, the number of fields of a record, else 0 |
| `lower(x)`, `upper(x)` | the text in lower or upper case |
| `abs(x)` | the number without its sign |
| `round(x)` | the nearest whole number |
| `num(x)` | `x` as a number (text that is not a number gives NaN) |
| `str(x)` | `x` as text |

Function names can be written in any case. In the text functions the second value may be a bare word: `startsWith(city, Por)`. A function that does not exist is an error. When a name is within two letters of a real one, it suggests it (`Unknown function "lenn". Did you mean "len"?`); otherwise it lists them all.

On a thought at tinking.app, a `matches()` you neither wrote nor adopted waits: "Uses a pattern. Adopt it to work it out." A pattern too heavy to work out there says "This pattern needs your computer to work out."

```field
# The heron diary
--- diary
Tuesday, early. Mist on the canal. Saw the heron again, same post, same mood.
--- heron
? contains("heron")
--- list (sky)
Add it to the bird list. Seventh time this month.
---
diary -> heron
heron -yes-> list
```

Take the heron out of the diary and the bird list stays as it was.

## When it does not run

- With nothing wired in, a `?` does not run. It says "No input. Wire a data card into this one." and stays idle; while you write it, the editor says "Needs a data Tink wired in."
- An empty condition (`?` alone) is an error: "The expression is empty."
- A condition it cannot read is an error that quotes where it stopped: `Could not read "text has x" (stopped at "has x").`

A `?` in error decides nothing and passes nothing on: the Tinks after it wait until you fix it. The error shows in a band under the Tink.

## In a Run

When you press Run, a `?` runs after the Tinks that flow into it, and a branch not taken is skipped for that Run. An AI Tink on a branch not taken is not asked anything, which is the cheapest way to not ask an AI something. [Wires and boxes](wires.md) has how the other wire kinds behave in a Run.

Next: [/ask](ask.md), for the decision only a person can make.
