---
title: Kinds of Tinks
summary: A Tink is plain text, and its first line decides what it is: a note, a checklist, a picture, an equation, a map, a table, a sum, a question for an AI.
order: 20
headline: A recipe is a list, a table, a sum, a picture and an opinion.
section: Make
kind: story
becomes: the one who uses the right tool
says: I don't force it.
face: shakshuka
short: Notes, lists, pictures, maps, tables, sums.
---

# Kinds of Tinks

So is most of life. Give each part its own Tink and let them talk.

```field shakshuka
# Shakshuka, for people who skip steps
backdrop bone
--- anchor (serif, size 36, w 330, at 0 0, phone size 28)
Shakshuka, for people who skip steps
--- egg (w 220, at 1 0)
https://tinking.app/docs/art/fried-egg.svg
--- pantry (at 0 1)
/data
| thing | two |
| --- | --- |
| tins of tomatoes | 1 |
| onions | 1 |
| eggs | 4 |
| peppers | 2 |
--- four ( at 1 1)
/compute map four = two * 2 | pick thing, four
--- steps (w 280, at 0 2)
Method
- [ ] onions, slowly. Yes, slowly.
- [ ] tomatoes, peppers, ten minutes
- [ ] four wells, four eggs, lid on
--- serve ( at 1 2)
/compute count | template {{value}} things, one pan. Now the bread.
--- argue (marker, size 22, ink red, w 240, at 0 3)
You skipped the onions. I can tell.
---
pantry -> four
pantry -> serve
steps -dep-> serve
draw amber: underline argue
```

Change `two` to whatever you have; the column for four follows. Tick every box and the last Tink lets you eat.

> One Tink for each part, and they talk.

Every Tink is plain text. With nothing special on its first line it is a note. A `/` word or a `?` at the start of the first line makes it something else:

| First line | What the Tink does | Page |
| --- | --- | --- |
| nothing special | A note: text, checklists `- [ ]`, links, pictures, `$...$` math | this page |
| `/math`, `/code`, `/map`, `/cite` and the others below | Draws something: an equation, code, a map, a paper | this page |
| `/data`, `/table` | Holds a table other Tinks can use | [/data and /table](data.md) |
| `/compute` | Filters, sorts and adds up a table | [/compute](compute.md) |
| `?` | A yes or no that picks a path | [? (conditions)](conditions.md) |
| `/ask` | Asks a person, and waits for the answer | [/ask](ask.md) |
| `/ai`, `/chat` | Asks an AI | [/ai and /chat](ai.md) |
| `/claude`, `/codex`, `/agy` | Asks that AI program | [Claude Code, Codex and Antigravity](harnesses.md) |
| `/sh` | Runs a command on your computer | [/sh](sh.md) |

Any other `/word` stays a plain note and never runs. Options go in brackets on the first line, such as `/ai [role=reviewer] Check this plan`.

## Tinks that draw

The commands on this page draw something and never run an AI. To the engine each one is a note: its output is its text, and any of them can be a thought's anchor.

```field
--- happy (lavender)
/math \text{happiness} = \frac{\text{reality}}{\text{expectations}}
--- split
/code py
bill, tip, people = 48, 7, 3
print(round((bill + tip) / people, 2))  # 18.33
```

Both draw in this page with no network. Change the equation or the code and the Tink draws it again.

## What each one needs

Most rich Tinks start from a link. On your computer, Tinking fetches the link once when you save, and keeps what it found on the Tink: a title, a picture, a paper's abstract, a post's text, an article's readable text. The browser app at tinking.app/app/ fetches nothing: a link there draws only what can be read from the link itself. A tinking.app link is the exception: it draws the face of what it points to (a Tink's picture or words in its own style, with whose it is and how many Tinks), when you may see it; a person or a collection draws as a card that names it. Pasting a link to a Tink into your thought [re-tinks](collective.md#re-tink) it instead.

| Command | You type | Needs | In the browser app | An AI Tink gets |
| --- | --- | --- | --- | --- |
| `/math` | LaTeX | nothing | works | the LaTeX |
| `/code` | a language, then code; or `owner/repo` | nothing for code; network for GitHub | code works; GitHub is drawn from the link alone | the code; for GitHub, its title and code or text |
| `/portal` | a thought name | nothing | works | the `[[field:name]]` line |
| `/sketch` | nothing | nothing | works | nothing (ink is not text) |
| `/3d` | nothing, or `/glb` for a file | a `.glb` or `.gltf` file for `/glb` | works | the file's name and size |
| `/voice` | nothing (records), or an audio link | a microphone | works | the transcript |
| `/notes` | nothing (picker), a note's title, or an iCloud link | macOS and Apple Notes for the picker | no picker; paste the note or a link | the note's text |
| `/pdf` | nothing (picker), or a PDF link | the local app to draw pages | an Open PDF button only | the PDF, where the program reads PDFs |
| `/slides` | nothing (picker), or a Google Docs or Slides link | a `.pptx`, `.key`, `.docx` or `.pages` file | files work; Google links are drawn from the link alone | the file's name; for Google, its text |
| `/cite` | an arXiv id, a DOI, a PubMed id | network | drawn from the id alone | the citation and abstract |
| `/map` | `lat, lon (Label)`, a place, a map link | network for the map tiles | coordinates and links work; a place name is not looked up | the place and its coordinates |
| `/social` | a post's link | network | drawn from the link alone | the post's text |
| `/music` | a Spotify, SoundCloud or Apple Podcasts link | network | the player works | the title |
| `/web` | a web address | network | a plain link | the article's readable text |

"An AI Tink gets" is what goes into the prompt of an [/ai Tink](ai.md) that sees this Tink, on top of the Tink's own text. The extras from a link (abstract, post text, article text, GitHub code) go only from a Tink you wrote or adopted; from anyone else's Tink, only its text goes. See [What the AI sees](ai-sees.md).

Saving in the editor turns most commands into the plain text they stand for: `/math` becomes a `$$` block, `/code ts` a code block, `/map 38.72, -9.14` a `📍` line, `/web example.com` the address. The Tink keeps reading the same way if you edit that text by hand.

## /math

<!-- command: math -->

Write LaTeX after `/math`. It is drawn as an equation, by Tinking's own LaTeX reader into MathML, with nothing loaded from the network. Saving turns `/math x` into a `$$` block; if what you wrote already has a `$`, it is kept as it is.

```field
--- toast
/math \Pr(\text{butter side down}) \approx 1
```

## /code

<!-- command: code -->

Put the language after `/code` and the code on the lines below. It is drawn with syntax colours by Tinking's own highlighter, offline. With no language, it is `ts`. Saving turns it into a fenced code block.

```field
--- cinema (sky)
/code sh
# is it a cinema night?
curl -s "wttr.in/?format=%C"
```

`/code owner/repo`, `/code owner/repo#12` or a github.com link becomes a GitHub Tink: a repository, issue, pull request or file, fetched from GitHub on your computer. `/github` and `/gh` always mean GitHub.

## /portal

<!-- command: portal -->

`/portal ideas` makes a doorway to the thought named `ideas`, drawn as a small map of that thought with its counts of Tinks, Boxes and wires. Opening the doorway (`Step through →`) takes you there, and makes the thought if it does not exist. Saved with no name, it asks which thought. The name is made lower-case with dashes (`[[field:ideas]]`). On tinking.app, `/portal @<handle>/<field>` (`[[field:@<handle>/<field>]]`) leads to someone else's public thought. In the address, `<field>` is the thought's id, the part after the name in its link.

## /sketch

<!-- command: sketch -->

Saving `/sketch` (or `/draw`, `/whiteboard`) makes no Tink. It turns on drawing: draw freehand anywhere on the thought, and press Esc or Done when finished. You can also press D. The ink belongs to the thought, not to a Tink, so no AI Tink reads it.

## /3d

<!-- command: 3d -->

Saving `/3d` drops a spinning 3D Tink, made in the page. `/glb` or `/model` opens a file picker for a `.glb` or `.gltf` model, drawn by Tinking's own WebGL viewer. An AI Tink gets only the file's name, type and size.

## /voice

<!-- command: voice -->

Saving `/voice` (or `/mic`, `/record`) starts recording from your microphone. The Tink shows a waveform and a transcript, made as you speak by the browser's own speech recognition where the browser has it. `/audio` opens a file picker for an audio file; `/voice` followed by a link to an audio file keeps the link.

The transcript is part of the Tink: an AI Tink that sees it gets the transcript, and a note with a recording passes the transcript on as its output.

## /notes

<!-- command: notes -->

Saving `/notes` with nothing after it opens a list of your Apple Notes, read from the Notes app on your Mac. Pick one and its text is copied into the Tink, with its title, folder and date. `/notes Groceries` looks up the note named Groceries. A shared icloud.com/notes link is kept as a link and drawn as a note card.

The list works only in the app on a Mac. Elsewhere, and in the browser app, there is no list: paste the note's text or its iCloud link instead. The copy does not follow later changes in Notes.

## /pdf

<!-- command: pdf -->

Saving `/pdf` opens a file picker for a PDF; `/pdf` followed by a link keeps the link and fetches the PDF. The Tink shows its pages, drawn by the local app, with Highlight & Quote to pull a passage out as a Tink of its own.

In the browser app the Tink shows an Open PDF button, and quotes cannot be pulled out.

A PDF goes to an AI run as a file where the program reads PDFs (Claude Code). See [Claude Code, Codex and Antigravity](harnesses.md#pictures-and-pdfs).

## /slides

<!-- command: slides -->

Saving `/slides` opens a file picker for a `.pptx`, `.key`, `.docx` or `.pages` file, drawn as a strip of pages in the page itself. A Google Docs or Slides link is kept as a link; on your computer its text is fetched and kept for AI Tinks. The text inside an uploaded file is not given to an AI, only its name and type.

## /cite

<!-- command: cite -->

`/cite` takes:

| You type | Becomes |
| --- | --- |
| `/cite 1706.03762` or `/arxiv 1706.03762` | arxiv.org/abs/1706.03762 |
| `/cite 10.1038/nature14539` or `/doi ...` | doi.org/10.1038/nature14539 |
| `/pubmed 12345678` or `/cite pmid:12345678` | pubmed.ncbi.nlm.nih.gov/12345678/ |
| `/cite` and any other link | that link |

On your computer the paper's authors, year, venue, abstract and BibTeX are fetched from arXiv, Crossref or PubMed. In the browser app the Tink is drawn from the id alone.

## /map

<!-- command: map -->

`/map 38.7223, -9.1393 (Lisbon)` draws a street map with a pin. `/map` also takes a Google Maps, Apple Maps or OpenStreetMap link, or a place name, which becomes an OpenStreetMap search link and is looked up on your computer. Map tiles come from openstreetmap.org, so the map needs the network.

A line in any note that starts with `📍` and coordinates draws a map too.

## /social

<!-- command: social -->

Paste a link to a post on X, Bluesky, Reddit, TikTok or Instagram. On your computer the post's author, text and pictures are fetched from the site. In the browser app the Tink is drawn from the link alone: the site and the handle, without the text.

## /music

<!-- command: music -->

Paste a Spotify, SoundCloud or Apple Podcasts link. The Tink shows the site's own player, which plays inline. On your computer the title and cover are fetched too.

## /web

<!-- command: web -->

Paste a web address (`https://` is added if you leave it out). On your computer, Tinking fetches the page once, shows its title, description and picture, and keeps up to 10,000 characters of the article's readable text on the Tink. An AI Tink that sees it gets that text, so it can read the article without fetching it. In the browser app the address stays a plain link.

## /button

<!-- command: button -->

A button on the thought. The first line is its label, the next line is where it goes: a web address (`https://`, `http://` or `mailto:`), another Tink, or another thought. Other kinds of address are refused and the button says "Link not allowed". Its settings choose the shape (Pill, Rounded, Square, Circle), the fill and text colours, the font and the size. In a shared or read-only view one click follows it; while you edit, one click selects it and a double click follows it.

## Tinks with no command

A Tink with no command is a note. Notes draw a few things on their own.

### Checklists

Lines that start with `- [ ]` are boxes you can tick; `- [x]` is ticked. A note with a checklist passes its text and its items on, and a `dep` wire from it holds the next Tink until every box is ticked.

### Math

`$...$` is math inside a line; `$$...$$` on lines of its own is an equation on its own line. `\(...\)` and `\[...\]` work too. They are drawn the same way as `/math`, offline.

```field
--- pizza
Pizza maths: one big or two small?
- [x] the big one is 16 inches: $r = 8$
- [ ] the small ones are 10 inches: $r = 5$
$$
A = \pi r^2
$$
--- verdict (sage)
/compute calc "one big: " + round(3.14159 * 8 * 8) + ", two small: " + round(2 * 3.14159 * 5 * 5)
---
pizza -dep-> verdict
```

The `/compute` waits while a box is open. Tick the second one: it runs, and the big one wins.

### Links

A web address on a line of its own is fetched on your computer and drawn as a preview: a page, a picture, a video (YouTube, Vimeo, Loom or a file), a PDF, an audio file, or a post, paper, map or player as above. In the browser app, pictures, videos and audio files with a direct address still show; other links show what can be read from the address.

### Files

Drop a file on the thought to attach it to a new Tink: a picture, a video, audio, a 3D model, a document or any other file. The text of a plain-text file (`.md`, `.txt`, `.csv`, `.tsv`, `.json`, `.html`, code files and the like) is kept with it, up to 24,000 characters, for AI Tinks that see it. A note holding a `.csv`, `.tsv` or `.json` file passes the file's data on (a table, for CSV and TSV), so a [/compute](compute.md) wired after it can work on it.

## Adding files, photos and voice

**Create** → **File** (or **⋯** → **Add a file or link**) opens your phone's own photos and files in the same tap, several at once. On a computer it opens a box with **Choose files** and **Voice note**; dropping or pasting files does the same.

- Each file is a Tink at once, laid out together where you can see them, and selected. One **Undo** takes the group back.
- While a file goes up, a ring on its Tink fills. If one fails, the Tink says "Not sent", with **Try again** and **Remove**. With no connection it says "Waiting for a connection. It goes on by itself", and it does, after a reload too.
- Anything that cannot go is said before anything is sent: an empty file, one over your file limit (a video: trim it, or send a shorter one), or a choice that would pass your room.
- **Voice** on a phone opens a recorder: "Recording", the time and a level, a round stop button; then hear it, **Redo** or **Keep**. The **New Tink** sheet's **Voice** and **Video** work the same way, Video with **Flip**. In the app on your computer, **Voice** records in the dock.
- **⋯** → **Describe the picture** keeps a line for people who cannot see it, up to 300 characters. A public picture carries it.

Files have limits: 10 MB each and 1 GB in all on a free account, 25 MB and 50 GB on [Plus](plus.md), and 200 files or 150 MB in one thought.

On a phone, with nothing selected, the dock has **Create**, **Run**, **Undo**, **Search** and **More**. **Create** opens a row of kinds: **Tink**, **Chat**, **Re-tink**, **File**, **Voice**, **Sketch**, **Box**, **Button**, and **⋯** for the rest. With one Tink selected: **Edit**, **Wire**, **Run**, **Style**, **Delete** and **More**.

Next: [wires and boxes](wires.md), so the Tinks can talk.
