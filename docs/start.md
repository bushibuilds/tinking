---
title: Your First Tink & Fleeting Capture
summary: Capture a fleeting thought privately in one tap (text, webpage, voice, selfie video, or photo), reflect in You, and go deeper into any Tink.
order: 10
section: Start
---

# Your First Tink & Fleeting Capture

The best thoughts rarely arrive while you are sitting at a desk with twenty minutes to organize folders. They show up while you are lying in bed, playing with your kids, or parked in the car.

Tinking separates **catching a fleeting moment** (one tap, private by default) from **sitting down later to reflect and build a thought around it**.

## 1. Catch a fleeting Anchor Tink (`Tink` in the Collective dock)

Open [tinking.app/collective](https://tinking.app/collective) on your phone or computer and tap the centre **`Tink`** button in the `Profile · Tink · Dice` bottom dock:

- **Unmistakable privacy toggle at the top:** Every capture defaults to **`Private (Only You — Default)`**. You never have to worry about publishing a raw thought by accident; switch to **`Public (On Collective)`** only when you actively want it on `/collective`.
- **Capture in whatever medium fits the moment:**
  - **Thought or webpage link:** Type a quick sentence or paste any URL (Tinking saves the link and title cleanly).
  - **Quick Voice Note:** One tap records audio directly from your microphone — ideal hands-free while walking or winding down at night.
  - **Selfie / Camera Video:** Record a quick front- or rear-camera video clip on the spot, or attach one from your camera roll.
  - **Photo or File:** Drop a frameless image, PDF, or file.
- **File into a Collection or open it straight away:** Optionally tag the Tink into one of your **Collections** right as you save, or tap **`Open in Field →`** when you want space to wire more thoughts around it immediately.

Later, tap **`You`** in the top bar of `/collective` (`All Time · Following · Now · You`) to browse every private and public Tink you have captured — filtered by **Private**, **Public**, **Voice & Video**, or **Collections** — and tap any one to open it and keep building.

## 2. Work inside a thought (mobile-first controls)

Whether you step into one of your own Tinks from **`You`**, open [tinking.app/app](https://tinking.app/app/), or teleport into a public world from `/collective`, every thought shares the same clean, dotless aesthetic:

- **Top bar:** **Tink** menu (with **Collective**, account, **Theme: Dark / Light / System**, and **Docs** tucked neatly inside), **the heading** (the first line of the thought's [anchor](concepts.md#tinks-and-depth), with **←** to come back up after you went deeper), **Share**, runner status, **Search**, and **More (`⋯`)**.
- **Bottom dock (`+ Tink` / `Create` at the heart):** Tap **Create** to drop a new **Tink**, **Pull Tink** (search and pull one of your existing Tinks — or any public Tink from the Collective — right here with its [Spatial Git provenance](forking-and-profiles.md) preserved!), **Chat**, **File**, **Voice**, **Sketch**, or **Box**, alongside **Run**, **Undo**, **Redo**, **Tidy**, and **More**.
- **Frameless Tinks & stylable text:** Tinks have **no card boxes or coloured card backgrounds** — your words and media rest directly on a solid colour or uploaded background image ([Frameless Tinks, Typography & Backdrops](concepts.md)). Select any Tink to resize its type (`10px`–`96px`), switch between `Sans`, `Serif`, and `Mono`, set bold/italic/alignment, or pick an ink colour.
- **Clean connections (wire labels on select):** Drag from any Tink's edge handle to another Tink (`W`) to connect them. Wire curves stay visually quiet with their labels hidden by default — select any wire to inspect or change its label and wire type ([Boxes & Typed Wires](wires.md)).

Try changing `45` to `95` in `stays` below — `anchor` leads on the left while supporting notes and live math connect cleanly beside it:

```field
--- anchor
Two days in Lisbon with one small backpack: skip the queues, walk every hill.
--- tram
Catch Tram 28 at 7:30 am before the line wraps Martim Moniz.
--- stays
/data
| spot | euros |
| --- | --- |
| guesthouse | 45 |
| market lunch | 14 |
| ferry across Tagus | 3 |
--- damage
/compute sum euros | template Budget so far: {{value}} euros
---
box Lisbon notes: tram, stays, damage
anchor -> tram
stays -> damage
```

## 3. Private by default — share or open collaboration when ready

Free accounts include **unlimited Tinks and unlimited Collections**. Every new Tink and thought starts **Only me** (`private`).

When you want company, press **Share** in the top bar:

- **Invite:** Create a secret view link or an edit link for up to **20 live co-editors**.
- **Public + Live Collaboration modes:** Publish to `https://tinking.app/@<your-handle>/<field>` and float your **Anchor Tink** onto [The Collective](collective.md). In Share settings, choose whether visitor contributions require your review first (**Must approve first**) or appear live right away as subtly tinted, translucent collaborator Tinks (**Approve all collaborations** — see [Inside a World: Collaborations, Upvotes & Adopt](participate.md)).

## Next

- [Frameless Tinks, Typography & Backdrops](concepts.md): every Tink is a Tink (the anchor, Go deeper, Open), styling and resizing text, solid & uploaded image backgrounds, wires, and commands.
- [The Collective](collective.md): `All Time · Following · Now · You`, `Doom Dice`, and thumb-fidget teleportation.
- [Spatial Git, Collections & `/@handle` Profiles](forking-and-profiles.md): tracking Tink provenance, pulling your own Tinks across thoughts, and organizing Collections.
