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
1. `[sees=none|wired|box|field]` in the card's options.
2. The card has an incoming `context` wire: `wired` (only what is wired, as today).
3. The card sits in a box: `box` (every other card in that box).
4. Otherwise: `field` (every other card in the Field).
Flow input (flow, yes, no, watch wires) is always included as today, whatever the scope.
The engine sets on each agent and chat card:
`card.meta.scope = { mode: "none"|"wired"|"box"|"field", boxId?: string, count: number }`
`count` is how many cards the prompt would include now. The canvas derives the list itself
from `mode` (wired sources, box members, or all cards), so the engine never ships id lists.
After a run, `card.meta.receipt.sawCount` and `card.meta.receipt.sawTruncated` record what was sent.
Implicit scope (box, field) is read when the card runs. It never marks a card stale and never starts a run.

## Notices and errors on cards
`card.meta.notice?: string` — one plain sentence for a card that cannot do its job yet
(for example "No input. Wire a data card into this one."). Status stays `idle`; it is not RAN.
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
| `load_demo` | existing, plus `{ asNewField: true }` | loads the demo into a new Field and replies with its id |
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
