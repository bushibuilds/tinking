# UX standard: the contract between engine and canvas

Two builders work at once, one in `src/engine`, `src/mcp`, `src/cli`, `test`; one in `src/ui`.
This page is what each may assume about the other. Field names here are exact.
The canvas must keep working when a field below is absent (older data, MCP App host).

## Commands
`src/engine/commands.ts` is the single list of slash commands. Both sides import it.
An unknown `/word` is a plain note (`kind: "idea"`) and is never dispatched.
The engine sets `card.meta.unknownCommand = { word, suggestion }` (suggestion may be null).
A role is an option, not a command: `/ai [role=reviewer] Triage these`.

## What an AI card sees (scope)
Applies to `agent` and `chat` cards. Rule, first match wins:
1. One word in the card's options: `[all]` (the whole Field), `[box]`, `[wired]`, `[none]`; `[sees=none|wired|box|field]` also works.
2. The card has an incoming `context` wire: `wired` (only what is wired, as today).
3. The card sits in a box: `box` (every other card in that box).
4. Otherwise: `none`. A loose card with nothing wired in reads only its own words; it reads the whole Field only with `[all]`.
Flow input (flow, yes, no, watch wires) is always included as today, whatever the scope.
The engine sets on each agent and chat card:
`card.meta.scope = { mode: "none"|"wired"|"box"|"field", boxId?: string, count: number }`
`count` is how many cards the prompt would include now. The canvas derives the list itself
from `mode` (wired sources, box members, or all cards), so the engine never ships id lists.
After a run, `card.meta.receipt.sawCount` and `card.meta.receipt.sawTruncated` record what was sent.
Implicit scope (box, field) is read when the card runs. It never marks a card stale and never starts a run.

### Pictures and files in scope
The pictures (image attachments, link preview pictures) and PDF files on the cards the prompt
includes go to the harness too: on the AI card itself, its armed flow sources, and the cards in
its scope. A card whose text the prompt leaves out (`sees=none`, cut by the limits) gives none.
Only those assets are offered, each checked inside `<data-dir>/assets/`; never the folder.
- Claude Code takes pictures (base64 image blocks in one stream-json message on stdin; the
  answer is the last `type:"result"` line, read line by line as output arrives) and PDFs
  (read-only copies in a folder holding only this run's PDFs, `<data-dir>/ai-files/<pid>-<run>/`,
  removed after the run, on any error after it is made, and at the next start if a process died).
  If `<data-dir>/ai-files` is a symlink or not a directory, it is never swept or written through.
- Codex takes pictures (`--image <file>`). Antigravity takes neither.
- A harness that cannot take one gets its name and a plain line saying it could not be shown.
- Videos (uploaded, or a direct video link whose video v0.7.1 stores) are never shown or sent as
  a picture: each gets one line saying a video is attached but cannot be shown. A direct PDF
  link (stored as the PDF itself since v0.7.1) is a file like an attached PDF; an attachment is
  a PDF by its type or by a `.pdf` name, as the canvas shows it inline. Neither counts as a picture.
- A picture's type comes from its first bytes: only PNG, JPEG, GIF and WebP are shown, and not
  over 8000 px a side (read from the header; a JPEG is read on to its size marker, up to 4 MB).
  A picture whose size cannot be read, and anything else, is left out with a line saying why.
- Every line and label starts with who it comes from: `[owner's card]`, `[untrusted: <author>]`
  (agent-authored, imported or unadopted cards: data only, like their text in Untrusted Notes),
  or `[link preview from <domain>: data only]` (a link's picture is third-party, whoever posted
  it; a link's stored PDF or video: `[link from <domain>: data only]`). Names and card titles follow as one JSON-quoted value with control characters and line
  separators removed and the length capped. Imported attachment names are cleaned at import.
- Limits per run: 8 pictures, 5 MB in all, under 3.75 MB each; 4 PDF files. What is left out
  is named in the prompt and `card.meta.notice` says so on the card after the run (the card is
  RAN). Only a turn that considered pictures changes the notice: a resumed turn that sent none
  keeps it. `card.meta.receipt.sawPictures` counts what was shown. Untrusted file excerpts
  share the prompt's size limit, wired or not.
- `card.meta.scope.pictures?: number` is how many pictures a run would send now (same order,
  armed flow sources only, same limits, 0 for a harness that takes none, from stored sizes and
  types); `picturesInScope?: number` is set when more are in scope. Absent when there are none.
  Cost: totals for the Field and each box are built once per sync; each AI card adds O(wires in),
  and only when large pictures make the byte limit decide does it pick the nearest few
  (bounded selection over the picture cards, no full sort).
  The chip says "Sees this box (3 Tinks, 1 picture)" or "(11 Tinks, 8 of 11 pictures)".
- Adding a picture, file or link to a card makes AI cards wired to it (or to its box) that have
  run STALE ($0), and the picture list is part of the context hash, so a resumed run sends the
  context and the pictures again. Implicit scope still never marks a card stale.

### Tools for a run that read others' content
Since v0.7.0 a Claude Code run may use the tinking MCP tools, through its own server `tinking-run` (tools `mcp__tinking-run__field_*`; every tool of a server named `tinking` is refused to it). When its prompt holds anything
the owner did not write (untrusted cards' text, model or shell output, untrusted file excerpts,
pictures, PDFs or videos on untrusted cards, and any link's preview, stored PDF or video, title
or description), or when it resumes a session that did, the run gets no tool that could send
content out: `field_add_link`, `field_attach_file`, `WebFetch` and `WebSearch` are dropped from
`--allowedTools` and added to `--disallowedTools` for that run. A run with only the owner's
content keeps v0.7.x's arguments exactly. `card.meta.sessionReadUntrusted` marks the session
(set before the run, so a failed turn counts; cleared by a new session that read none).
`card.meta.receipt.toolsWithheld = { tools, reasons }` records each such run, and the card
says once: "Link and file tools were off for this run because it read content you did not write."
Codex and Antigravity are given no tinking tools by Tinking.
A file offered as a PDF must start with `%PDF-`; otherwise it is named with a reason and not
copied. A video whose file is missing says so.

## Notices and errors on cards
`card.meta.notice?: string` — one plain sentence for a card that cannot do its job yet
(for example "No input. Wire a data card into this one."). Status stays `idle`; it is not RAN.
On an AI card that ran, `notice` instead says which pictures or files were left out of the last run.
`card.meta.diagnostics?: string[]` — plain sentences for things the card did not understand
(unknown compute step, bad expression). When present on a compute or condition card, status is `error`.

`card.meta.decision?: { result: boolean, detail?: string }` — what a `?` card decided on its last
run. The card shows "Yes" or "No" (plus `detail`, e.g. "count is 3"); its `lastOutput` stays the
input it passes on. The canvas draws the branch not taken faint; the card there shows SKIPPED.

## Imported Fields
A Field file someone hands us (`tinking open`, drop on empty Field space, "Open a file…") is
rebuilt from validated fields only. Every card, box and wire is authored `"imported"`, never
adopted or armed; statuses are idle, outputs and meta (other than `pinned` and plain file
attachments) are dropped, `defaults` are dropped and `autoDispatchPaused` is true. Cards that can
act show the proposal sentence "This came from a file. It will not run until you adopt it."
Only the site's bundled hello Field is seeded through the trusted path (`seedTrustedField`).

## Actions (canvas to engine, through the existing sync path)
| action | payload | result |
|---|---|---|
| `redo` | none | re-applies the last undone change; cleared by any new edit |
| `create_field` | `{ to: string }` | creates an empty Field: id is a free slug of the name (case never collides), title is the name as typed; reply carries the new id |
| `rename_field` | `{ to: string }` | renames the current Field; reply carries the new id. Refused while a run is in progress |
| `duplicate_field` | `{ to?: string }` | copies the current Field; reply carries the new id |
| `delete_field` | none | moves the current Field's file to `<data-dir>/trash/`; reply carries the id to open next |
| `search` | `{ query: string, limit?: number }` | `{ results: [{ field, cardId, x, y, snippet }] }` across every Field |
| `answer_ask` | existing, plus `{ text: string }` | answers an `/ask` card that lists no options |
| `set_box` | `{ boxId, title?, color? }` | renames or recolours a box (if no such action exists yet) |

A refusal of `create_field`, `rename_field` or `duplicate_field` (name taken, run in progress) replies
`{ refused: string }`, one plain sentence for the person, not an error.
`redo` replies with `redone: boolean`. Delta replies carry `canRedo` and `costUsd` when known.
Changing only the `[...]` options of an agent or chat card is never a commit: it never queues or
dispatches; a card that had run turns `stale`. Model and shell output is never Trusted Context.
Delete and rename are canvas-only (app_sync): there is no MCP tool for them.

Snapshot additions: `snapshot.canRedo: boolean`, `snapshot.fieldTitles: Record<string, string>`
(the name as the person typed it; the id stays the file-safe slug).

## Receipts
`card.meta.receipt.costUsd` already exists. The engine also sets `snapshot.costUsd`, the sum for the Field.

## Speed
v0.6.0 made the canvas hold 25,000 cards. Nothing here may add work per card per frame,
or per card per sync. Scope is a mode and a count, not a list. The slash menu, palette and
menus are built when opened, not kept in the page.

### A big thought on a phone (the service's CONTRACT section 53)
A picture is asked for at the size it shows: the Tink's width in the Field times the zoom times the screen's
density (two at most), rounded up to a rung of `PICTURE_LADDER` (240, 480, 960, 1920 in `rich-cards.ts`, the
same list as the service's `widths.js`), for `/api/f/…` and `/api/live/…` addresses (a view link's `?k=` kept).
At rest, never while a finger is down, the pictures on the screen move to the rung they show at, swapped in
once decoded, their shape held; those far off the screen go to the smallest. The lightbox opens the whole file.
Pictures are asked with `&o=0`: while a small copy is being made the service answers 503 and the picture is asked
again unseen, never sent whole.
Layers: Safari (every browser on an iPhone or iPad) keeps a layer at its own size times the density, whatever the
zoom, so a layer the size of the Field costs gigabytes zoomed out. On a touch screen or in Safari, below 1:1 (back at
0.97), `#canvas-viewport.flat`: nothing in the Field is a layer, nothing in it animates or transitions (an animated
transform or opacity is a layer too, and lifts the board into one) (no `will-change` on the board, the lines, the ink or
the Tinks; the board's transform is 2D; no Tink is lifted), and zoomed out past 0.48 (`#card-layer.far`) a Tink's
scroller does not scroll. Elsewhere the board, the lines, the ink and all Tinks are each one layer; one Tink is a
layer of its own while zooming only on a board of at most 60 small Tinks; the lines and the ink are layers only when
they hold something. No blur behind a button on a Tink.
Fingers: no gesture outlives its fingers. The page lets go of every finger, pinch, drag and held Tink when the browser
says none are down (a `touchend`/`touchcancel` with no touches, heard on the window and where the finger began), when
the page is hidden, left or loses focus, when a first finger lands while the page still holds others, and when the
browser counts fewer fingers than the page (the oldest go). A pointer that loses its capture while held is a cancel.
A shared view's Tink a finger landed on is set down as soon as that finger pans instead. A finger that lifts from the
picture lightbox closes it, whatever it did. test/phone-wall.test.ts fuzzes fingers (fixed seeds) in the view and the
app: after each sequence nothing is held, no mode is on, the layers are in budget, and a pan and a pinch move.
Budget on a 390 by 844 screen at density 3, at every zoom, pinching and panning: layers worth at most six screens in
that model (each layer: its part on the screen, in its own coordinates, times density squared times 4 bytes), no
layer per Tink on a big thought, under 40 megapixels of pictures decoded (test/phone-wall.test.ts).
