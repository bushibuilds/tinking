---
title: Picture
summary: A Tink that is a picture, sound or file.
order: 1.5
section: Primitives
aliases: files=rules, in=upload, recording=voice-and-video
also: image, images, photo, photos, upload, camera, video, voice, sound, file, files, gif
---

# Picture

A Tink that is a picture, sound or file.

```field three-shapes
# Three shapes
face
--- shapes (w 300, at 0 0, file shapes.svg)
shapes.svg
--- dice (w 220, at 1 0, file dice.svg)
3 and 4
--- name (lavender, w 260, at 1 1)
/ai Name the three shapes, one word each
---
shapes -> name
```

## Rules

- A Tink can hold a picture (an image), a video, a sound, a PDF, a 3D model or any other file, alone or with words.
- With no other words it is drawn without a frame. A line of words makes it a Tink with the words under it. **⋯** → **More** → **Picture only** takes the frame off; **Show Tink** puts it back.
- As a thought's [anchor](anchor.md), a picture is its face: in the top bar, on the Collective, on a profile and on the Desk, and in the picture a link to it makes in a chat.
- A video plays where it is; **⋯** → **More** → **Autoplay** plays it on its own, without sound, round and round. A sound is a wave with its length. A PDF is drawn in its Tink. Any other file is a card with its name.
- `/3d` makes a 3D Tink; `/glb` or `/model` takes a `.glb` or `.gltf` file.
- Pasted, a picture's web address becomes a Tink of that picture in the app on your computer, which fetches a copy; at tinking.app nothing is fetched and the address stays words.

### Upload

- **Create** → **File**: on a phone, the phone's own picker (photos, camera, files), several at once; on a computer, **Choose files**, **Voice note**, or a link.
- Paste or drop files on the thought; dropped on a Tink, a file joins that Tink. A Tink's **⋯** → **More** → **Add a file or link** adds one to it.
- On the Collective, the **New Tink** sheet's **Photos or files**, **Voice** and **Video**: up to 20 files, the first with the words, the rest beside it.
- Several at once land together in sight, in a grid, selected; one **Undo** takes them back.
- At tinking.app each goes up with a ring that fills: "Not sent." with **Try again** and **Remove**; "Waiting for a connection. It goes on by itself." A file added to a Tink, or pasted or dropped onto one, has no ring: a refusal says "Not added: …".

### Voice and video

- At tinking.app, on a phone's **Create** → **Voice**, in **Add a file or link** → **Voice note**, and in the **New Tink** sheet: "Recording", its time, a level, **Stop**; then hear it, **Redo** or **Keep**. Video adds **Flip**. It stops itself near the file limit.
- On a computer, **Create** → **Voice** records at once: "● 0:00 Stop". In the app on your computer a recording has a transcript, from the browser's own speech recognition.

### Describe the picture

At tinking.app, **⋯** → **More** → **Describe the picture**, or **Describe** in the New Tink sheet: up to 300 characters, read to people who cannot see it. A public picture carries it.

### Sizes and types

| Account | A file | In all |
| --- | --- | --- |
| free | 10 MB | 1 GB |
| address not yet confirmed | 5 MB | 25 MB |
| the app on your computer | 20 MiB | |

- Paying is not open. A thought holds 200 files and 150 MB of its owner's.
- Someone adding to another's public thought: 20 files and 25 MB each, from their own room; pictures only in an account's first three days, then pictures, PDFs, text, sound and video.
- A file too big for your plan is said before it is sent; other limits are said when it arrives.

### What others get

- Pictures (PNG, JPEG, WebP, GIF, AVIF), sound, video and PDF open in the browser. Every other file, SVG and text included, downloads.
- Sent to anyone but the thought's owner and members, a file has its hidden data taken out: location, camera and dates in pictures, location and dates in videos and sound. The original is kept for its owner. TIFF, raw and PSD files are never sent to others.
- A file is sent to others only while a Tink they may see uses it. Delete the Tink, or make the thought private, and it is a missing file to them. A [re-tink](retink.md) takes its own copy.
- Pictures are checked automatically against known child sexual abuse material.
- An AI Tink that sees a picture on your computer is shown up to 8 pictures a run, 5 MB in all ([/ai](ai.md#what-the-prompt-holds)).

## With

- [Tink](tink.md): words and a picture in one Tink.
- [Anchor](anchor.md): a picture as the thought's face.
- [Style](style.md): Picture only.
- [Wire](wires.md): a picture wired into an AI Tink.
- [Share](share.md): who gets the file.

## Keys

| Do | Computer | Phone |
| --- | --- | --- |
| Add files | **Create** → **File**, paste, or drop | **Create** → **File** |
| Add to a Tink | its **⋯** → **More** → **Add a file or link**, or drop on it | its **⋯** → **More** → **Add a file or link** |
| Record | **Create** → **Voice** | **Create** → **Voice** |
| Frame on or off | **⋯** → **More** → **Picture only** / **Show Tink** | the same |
| Describe | **⋯** → **More** → **Describe the picture** | the same |
