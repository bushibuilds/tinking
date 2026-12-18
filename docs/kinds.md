---
title: Kinds
summary: The first line decides what a Tink is: a note, a drawing, or a kind that works.
order: 11
section: Kinds
aliases: tinks-that-draw=drawn, adding-files-photos-and-voice=files, tinks-with-no-command=notes
---

# Kinds

The first line decides what a Tink is: a note, a drawing, or a kind that works.

```field kinds
# First lines
--- note (w 170, at 0 0)
- [x] 7
- [ ] 8
--- math (w 200, at 1 0)
/math \sqrt{49} = 7
--- code (w 220, at 2 0)
/code js
[1, 2, 3, 4, 5, 6, 7].length
--- btn (at 0 1, shape circle, fill yellow, ink ink, size m)
/button 7
[[tink:math]]
```

## Rules

- With nothing special on its first line a Tink is a note. A `/` word, or `?` and a space, makes it another kind. Any other `/word` stays a note, marked as not a command, with the nearest command suggested.
- Some kinds work: they take what is wired in and give what they make. The rest draw something and never run.
- Options go in brackets on the first line: `/ai [model=opus] …`.

| First line | Kind | Runs |
| --- | --- | --- |
| nothing special | a note: words, `- [ ]` boxes, `$math$`, links, files | no |
| `/data`, `/table`, `/records`, `/types`, `/csv`, `/sheet` | [rows](data.md) | yes |
| `/compute`, or a ` ```compute ` fence | [steps](compute.md) | yes |
| `?`, `/if` | [a yes or no](conditions.md) | yes |
| `/ask` | [a question for a person](ask.md) | no, it waits |
| `/ai` `/agent`, `/claude`, `/codex`, `/agy`, `/chat` | [an AI](ai.md) | on your computer |
| `/sh`, `/term` | [a command](sh.md) | on your computer |
| `/button` `/btn` | a button | no |
| `/math`, `/code`, `/portal`, `/map`, `/cite`, `/web`, `/social`, `/music`, `/pdf`, `/slides`, `/notes`, `/voice`, `/3d`, `/sketch` | a drawing | no |

## Notes

- `- [ ]` and `- [x]` are boxes to tick. A note with boxes passes its words and its items on; a [`dep` wire](wires.md#dep) from it holds the next Tink until every box is ticked.
- `$…$` in a line, `$$…$$`, `\(…\)` and `\[…\]` are math, drawn by Tinking's own reader, with no network. `$100` stays money.
- A web address on a line of its own is a preview: fetched once on your computer and kept on the Tink. At tinking.app nothing is fetched: posts, papers, GitHub, players, maps, notes, documents and direct pictures, videos, sounds and PDFs are drawn from the address alone.
- A file on a note: its text, up to 24,000 characters, goes to an AI Tink that sees it; a `.csv`, `.tsv` or `.json` passes its rows on.

## Drawn

Each draws something on the Tink and never runs an AI. Saving turns most into the plain words they stand for.

| Command | Takes | Saved as | An AI Tink gets |
| --- | --- | --- | --- |
| `/math` `/latex` `/eq` | LaTeX | a `$$` block | the LaTeX |
| `/code` `/snippet` | a language, then lines (`ts` at first) | a fenced block | the code |
| `/github` `/gh`, `/code owner/repo` | a repository, issue, pull request or file | its link | its title and code or text |
| `/portal` `/board` `/doorway` | a thought's name | `[[field:name]]`; **Step through →** makes it if missing | the line |
| `/map` `/place` `/geo` | `lat, lon (Label)`, a map link, or a place | a `📍` line, the link, or a search link | the place |
| `/cite` `/arxiv` `/doi` `/pubmed` | an arXiv id, a DOI, `pmid:<id>` | its link | authors, year, abstract |
| `/web` `/article` | an address (`host.tld/path` gets `https://`) | the address | up to 10,000 characters of the article |
| `/social` `/post` | a post on X, Bluesky, Reddit, TikTok, Instagram | the link | the post |
| `/music` `/spotify` `/podcast` | a Spotify, SoundCloud or Podcasts link | the link | the title |
| `/pdf` `/quote` | a PDF, or its link | the link | the PDF, to a program that reads PDFs |
| `/slides` `/deck` | a `.pptx`, `.key`, `.docx`, `.pages`, or a Google Docs or Slides link | the link | the text of `.pptx` and `.docx`, up to 24,000 characters |
| `/notes` `/anote` | an Apple Note: a picker on a Mac, a title, or an iCloud link | the note | its words |
| `/voice` `/mic` `/record` | nothing: it records; or an audio link | a recording with a transcript from the browser's own speech recognition | the transcript |
| `/3d` `/glb` `/model` | nothing, or a `.glb` or `.gltf` file | a 3D Tink | the file's name and size |
| `/sketch` `/draw` | nothing | no Tink: drawing turns on | nothing |

At tinking.app a link is drawn from the address alone, a place name is not looked up, a PDF shows **Open PDF ↗**, and Apple Notes has no picker.

As the slash menu lists them:

<!-- commands: math code portal map cite web social music pdf slides notes voice 3d sketch -->

## Button

<!-- command: button -->

- `/button Label`, and on the next line where it goes: `https://` or `http://`, `mailto:`, `[[tink:<id>]]`, `[[field:<name>]]` (or `@handle/<id>`), or `example.com`, which gets `https://`. Anything else is refused: "Link not allowed".
- Viewing, a press follows it. Editing, a press selects it and a double press follows it; the **↗** chip always follows.
- Its Style: Font, Text, Shape (Pill, Rounded, Square, Circle), Size (S, M, L), Fill; and from the editor, Link.

## Files

- In: **Create** → **File** (a phone's own picker, several at once; on a computer **Choose files** or **Voice note**), dropping, pasting, or a Tink's **⋯** → **More** → **Add a file or link**. A dropped `.field.json` opens as a thought.
- At tinking.app a file is a Tink at once, with a ring that fills as it goes up. "Not sent." with **Try again** and **Remove**; "Waiting for a connection. It goes on by itself."; it carries on after a reload. What cannot go is said before anything is sent. A file added through a Tink's **Add a file or link**, or pasted or dropped onto a Tink, has no ring: a refusal says "Not added: …".
- Sizes: 10 MB a file and 1 GB in all; until the account's address is confirmed, 5 MB and 25 MB. A thought holds 200 files and 150 MB of its owner's. In the app on your computer, 20 MiB a file.
- Pictures (PNG, JPEG, WebP, GIF, AVIF), sound, video and PDF open in the browser; every other file downloads. A file is shown to others only while a Tink they may see uses it.
- At tinking.app **Voice** opens a recorder (Recording, its time, **Stop**, then **Redo** or **Keep**; Video adds **Flip**) on a phone's **Create**, in **Add a file or link**, and in the New Tink sheet. A computer's **Create** → **Voice** records at once.
- **⋯** → **More** → **Describe the picture** (at tinking.app) keeps a line for people who cannot see it, up to 300 characters.

## With

- [Tink](tink.md): plain words first.
- [Style](style.md): a button's look.
- [/data](data.md), [/compute](compute.md), [?](conditions.md), [/ask](ask.md), [/ai](ai.md), [/sh](sh.md): the kinds that work.

## Keys

| Do | Computer | Phone |
| --- | --- | --- |
| Any kind | `/` at the start of a Tink's first line, then choose | **Create** → **⋯** (More kinds): Table, Map, Equation, Code, Web page, Post, Music, Paper, PDF, Slides, Ask AI, Ask me, Yes or no, Work it out, Portal, Note, 3D, Command |
| A button | **Create** → **Button** | **Create** → **Button**: **What it says**, **Where it goes** |
| A file | **Create** → **File**, or drop it | **Create** → **File** |
