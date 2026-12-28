import type {
  AttachmentItem,
  Card,
  CitationMeta,
  SocialPostMeta,
  UnfurledLink,
} from "../types.js";
import { rarePart } from "./part.js";
import { escapeHtml as esc } from "./wave2-cards.js";

export function formatDurationClock(sec: number | undefined): string {
  if (typeof sec !== "number" || !Number.isFinite(sec) || sec < 0) return "0:00";
  const total = Math.round(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

/**
 * Computes a normalized 44-bar audio waveform + duration using Web Audio API,
 * falling back to deterministic byte-energy peaks when codec decode is unavailable.
 */
export async function computeAudioWaveform(
  arrayBuf: ArrayBuffer,
  bars = 44,
): Promise<{ waveform: number[]; durationSec: number }> {
  const AudioCtx =
    (globalThis as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext })
      .AudioContext ??
    (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (AudioCtx && arrayBuf.byteLength > 0) {
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioCtx();
      const copy = arrayBuf.slice(0);
      const decoded = await ctx.decodeAudioData(copy);
      const ch = decoded.getChannelData(0);
      const blockSize = Math.max(1, Math.floor(ch.length / bars));
      const peaks: number[] = [];
      let maxPeak = 0.001;
      for (let i = 0; i < bars; i++) {
        const start = i * blockSize;
        const end = Math.min(ch.length, start + blockSize);
        let sumSq = 0;
        let peak = 0;
        const stride = Math.max(1, Math.floor((end - start) / 256));
        let count = 0;
        for (let j = start; j < end; j += stride) {
          const v = Math.abs(ch[j] || 0);
          sumSq += v * v;
          if (v > peak) peak = v;
          count++;
        }
        const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
        const val = rms * 0.65 + peak * 0.35;
        peaks.push(val);
        if (val > maxPeak) maxPeak = val;
      }
      const normalized = peaks.map((p) =>
        Math.max(0.1, Math.min(1, Math.round((p / maxPeak) * 1000) / 1000)),
      );
      return {
        waveform: normalized,
        durationSec: Math.round(decoded.duration * 100) / 100,
      };
    } catch {
      // fall through to byte-energy waveform
    } finally {
      if (ctx) void ctx.close().catch(() => {});
    }
  }

  // Deterministic fallback waveform from byte variance
  const bytes = new Uint8Array(arrayBuf);
  const out: number[] = [];
  if (bytes.length === 0) {
    for (let i = 0; i < bars; i++) out.push(0.25 + 0.4 * Math.abs(Math.sin(i * 0.45)));
    return { waveform: out, durationSec: 0 };
  }
  const step = Math.max(1, Math.floor(bytes.length / bars));
  let maxV = 1;
  const raw: number[] = [];
  for (let i = 0; i < bars; i++) {
    const idx = Math.min(bytes.length - 1, i * step);
    let acc = 0;
    const span = Math.min(32, bytes.length - idx);
    for (let k = 0; k < span; k++) {
      acc += Math.abs((bytes[idx + k] || 128) - 128);
    }
    const avg = span > 0 ? acc / span : 16;
    raw.push(avg);
    if (avg > maxV) maxV = avg;
  }
  for (const v of raw) {
    out.push(Math.max(0.12, Math.min(1, Math.round((v / maxV) * 1000) / 1000)));
  }
  return { waveform: out, durationSec: 0 };
}

export interface RecordedVoiceNote {
  file: File;
  transcript: string;
  waveform: number[];
  durationSec: number;
}

export class VoiceNoteRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: BlobPart[] = [];
  private recognition: any = null;
  private finalTranscript = "";
  private interimTranscript = "";
  private startedAt = 0;
  private tickTimer: number | null = null;
  public active = false;

  public async start(onTick?: (elapsedSec: number, liveTranscript: string) => void): Promise<void> {
    if (this.active) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Microphone recording is not available in this browser.");
    }
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mimeCandidates = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/mp4",
      "audio/ogg;codecs=opus",
    ];
    const chosenMime =
      typeof MediaRecorder !== "undefined"
        ? mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || ""
        : "";
    this.chunks = [];
    this.finalTranscript = "";
    this.interimTranscript = "";
    this.recorder = chosenMime
      ? new MediaRecorder(this.stream, { mimeType: chosenMime })
      : new MediaRecorder(this.stream);
    this.recorder.addEventListener("dataavailable", (e) => {
      if (e.data && e.data.size > 0) this.chunks.push(e.data);
    });
    this.recorder.start(200);
    this.startedAt = performance.now();
    this.active = true;

    // Optional live browser SpeechRecognition (Chrome / Safari / Edge) — zero external dependencies!
    const SpeechRec =
      (globalThis as any).SpeechRecognition || (globalThis as any).webkitSpeechRecognition;
    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = navigator.language || "en-US";
        rec.onresult = (ev: any) => {
          let finalParts = "";
          let interimParts = "";
          for (let i = 0; i < ev.results.length; i++) {
            const res = ev.results[i];
            const txt = res?.[0]?.transcript || "";
            if (res.isFinal) finalParts += txt + " ";
            else interimParts += txt;
          }
          this.finalTranscript = finalParts.trim();
          this.interimTranscript = interimParts.trim();
        };
        rec.onerror = () => {};
        rec.start();
        this.recognition = rec;
      } catch {
        this.recognition = null;
      }
    }

    if (onTick) {
      this.tickTimer = window.setInterval(() => {
        const elapsed = (performance.now() - this.startedAt) / 1000;
        const live = [this.finalTranscript, this.interimTranscript].filter(Boolean).join(" ").trim();
        onTick(elapsed, live);
      }, 250);
    }
  }

  public async stop(): Promise<RecordedVoiceNote> {
    if (!this.active || !this.recorder) {
      throw new Error("No active voice recording.");
    }
    this.active = false;
    if (this.tickTimer !== null) {
      window.clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // ignore
      }
      this.recognition = null;
    }

    const rec = this.recorder;
    const elapsedSec = Math.max(0.4, (performance.now() - this.startedAt) / 1000);
    const blob = await new Promise<Blob>((resolve) => {
      rec.addEventListener(
        "stop",
        () => {
          resolve(new Blob(this.chunks, { type: rec.mimeType || "audio/webm" }));
        },
        { once: true },
      );
      try {
        rec.stop();
      } catch {
        resolve(new Blob(this.chunks, { type: "audio/webm" }));
      }
    });

    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    this.recorder = null;

    const ab = await blob.arrayBuffer();
    const { waveform, durationSec } = await computeAudioWaveform(ab, 44);
    const cleanMime = (blob.type || "audio/webm").split(";")[0]!.trim();
    const ext = cleanMime.includes("mp4") ? "m4a" : cleanMime.includes("ogg") ? "ogg" : "webm";
    const stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, "-");
    const file = new File([blob], `voice-note-${stamp}.${ext}`, { type: cleanMime });
    const transcript = [this.finalTranscript, this.interimTranscript].filter(Boolean).join(" ").trim();

    return {
      file,
      transcript,
      waveform,
      durationSec: durationSec > 0 ? durationSec : Math.round(elapsedSec * 10) / 10,
    };
  }

  public cancel(): void {
    this.active = false;
    if (this.tickTimer !== null) {
      window.clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch {
        // ignore
      }
      this.recognition = null;
    }
    if (this.recorder && this.recorder.state !== "inactive") {
      try {
        this.recorder.stop();
      } catch {
        // ignore
      }
    }
    if (this.stream) {
      for (const t of this.stream.getTracks()) t.stop();
      this.stream = null;
    }
    this.recorder = null;
  }
}

const lazyWaveformCache = new Map<string, { waveform: number[]; durationSec: number }>();
/** One player per audio in a Tink, kept when the Tink is drawn again (a selection does): it plays on, where it was. */
const players = new Map<string, HTMLAudioElement>();
const lazyWaveformPending = new Map<string, Promise<{ waveform: number[]; durationSec: number } | null>>();

export function renderAudioWaveformSegment(
  card: Card,
  att: AttachmentItem,
  audioUrl: string | null,
  onSaveTranscript?: (card: Card, nextTranscript: string) => void,
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "fw-media fw-audio-card";

  const cached = lazyWaveformCache.get(att.assetId);
  const bars =
    (Array.isArray(att.waveform) && att.waveform.length > 0 ? att.waveform : cached?.waveform) ??
    Array.from({ length: 44 }, (_, i) => 0.18 + 0.55 * Math.abs(Math.sin(i * 0.43 + 0.7)));
  let totalDur = att.durationSec || cached?.durationSec || 0;

  const head = document.createElement("div");
  head.className = "fw-audio-head";
  const isVoice = /voice/i.test(att.name);
  head.innerHTML = `<span class="fw-audio-badge">${isVoice ? "🎙 VOICE NOTE" : "♪ AUDIO"}</span><span class="fw-audio-name" title="${esc(att.originalName || att.name)}">${esc(att.originalName || att.name)}</span>`;
  wrap.appendChild(head);

  const playerRow = document.createElement("div");
  playerRow.className = "fw-audio-player";

  const playBtn = document.createElement("button");
  playBtn.type = "button";
  playBtn.className = "fw-audio-play-btn";
  playBtn.textContent = "▶";
  playBtn.setAttribute("aria-label", `Play ${att.name}`);

  const waveWrap = document.createElement("div");
  waveWrap.className = "fw-wave-bars";
  waveWrap.title = "Seek";
  const barEls: HTMLElement[] = [];
  for (let i = 0; i < bars.length; i++) {
    const b = document.createElement("span");
    b.className = "fw-wave-bar";
    b.style.height = `${Math.round(Math.max(12, Math.min(100, bars[i]! * 100)))}%`;
    barEls.push(b);
    waveWrap.appendChild(b);
  }

  const timeEl = document.createElement("span");
  timeEl.className = "fw-audio-time";
  timeEl.textContent = formatDurationClock(totalDur);

  const key = `${card.id} ${att.assetId}`;
  let audio = players.get(key);
  if (!audio || audio.getAttribute("src") !== (audioUrl ?? null)) {
    audio = document.createElement("audio");
    audio.preload = "metadata";
    if (audioUrl) audio.src = audioUrl;
    players.set(key, audio);
  }
  const player = audio;

  const syncProgress = () => {
    const dur = Number.isFinite(player.duration) && player.duration > 0 ? player.duration : totalDur;
    const ratio = dur > 0 ? Math.min(1, Math.max(0, player.currentTime / dur)) : 0;
    const litCount = Math.round(ratio * barEls.length);
    for (let i = 0; i < barEls.length; i++) {
      barEls[i]!.classList.toggle("played", i < litCount);
    }
    timeEl.textContent = player.paused && player.currentTime === 0
      ? formatDurationClock(dur)
      : `${formatDurationClock(player.currentTime)} / ${formatDurationClock(dur)}`;
  };

  // Handlers by property: the newest drawing of the Tink is the one the player speaks to.
  player.onloadedmetadata = () => {
    if (Number.isFinite(player.duration) && player.duration > 0) {
      totalDur = player.duration;
      syncProgress();
    }
  };
  player.ontimeupdate = syncProgress;
  player.onplay = () => {
    playBtn.textContent = "❚❚";
    playBtn.setAttribute("aria-label", `Pause ${att.name}`);
  };
  player.onpause = () => {
    playBtn.textContent = "▶";
    playBtn.setAttribute("aria-label", `Play ${att.name}`);
  };
  player.onended = () => {
    playBtn.textContent = "▶";
    playBtn.setAttribute("aria-label", `Play ${att.name}`);
    player.currentTime = 0;
    syncProgress();
  };
  if (!player.paused) {
    playBtn.textContent = "❚❚";
    playBtn.setAttribute("aria-label", `Pause ${att.name}`);
  }
  if (player.currentTime > 0) syncProgress();

  playBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!audioUrl) return;
    if (player.paused) void player.play().catch(() => {});
    else player.pause();
  });

  // A press on the bars is the Tink's (it selects, a move drags it); the Field sends this when it came
  // up where it went down, with where it was.
  waveWrap.addEventListener("tk-seek", (e) => {
    const x = (e as CustomEvent<number>).detail;
    const dur = Number.isFinite(player.duration) && player.duration > 0 ? player.duration : totalDur;
    if (!audioUrl || dur <= 0) return;
    const r = waveWrap.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (x - r.left) / Math.max(1, r.width)));
    player.currentTime = ratio * dur;
    syncProgress();
    if (player.paused) void player.play().catch(() => {});
  });

  playerRow.append(playBtn, waveWrap, timeEl, player);
  wrap.appendChild(playerRow);

  // Lazy-decode real waveform for dropped audio files that didn't arrive with precomputed peaks
  if ((!att.waveform || att.waveform.length === 0) && !cached && audioUrl && att.sizeBytes <= 18 * 1024 * 1024) {
    // The whole file is fetched only to draw its bars. It waits until the page is at rest and goes at
    // low priority, so it never holds up what a visitor came to see (a Field's pictures were queuing behind it).
    // One fetch per file, however often its Tink is drawn while it is on its way: each drawing paints its own bars.
    let pending = lazyWaveformPending.get(att.assetId);
    if (!pending) {
      pending = atRest()
        .then(() => fetch(audioUrl, { priority: "low" } as RequestInit))
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((ab) => (ab ? rarePart().then((r) => r.computeAudioWaveform(ab, barEls.length)) : null))
        .then((res) => {
          if (res) lazyWaveformCache.set(att.assetId, res);
          return res;
        })
        .catch(() => null)
        .finally(() => {
          lazyWaveformPending.delete(att.assetId);
        });
      lazyWaveformPending.set(att.assetId, pending);
    }
    void pending.then((res) => {
      if (!res) return;
      for (let i = 0; i < barEls.length && i < res.waveform.length; i++) {
        barEls[i]!.style.height = `${Math.round(Math.max(12, Math.min(100, res.waveform[i]! * 100)))}%`;
      }
      if (res.durationSec > 0 && totalDur === 0) {
        totalDur = res.durationSec;
        syncProgress();
      }
    });
  }

  // AI-Readable Transcript block
  const transcript = (card.meta?.audioTranscript ?? att.textExcerpt ?? "").trim();
  const trBox = document.createElement("div");
  trBox.className = "fw-audio-transcript-wrap";

  const renderStaticTranscript = () => {
    trBox.innerHTML = "";
    const cur = (card.meta?.audioTranscript ?? att.textExcerpt ?? "").trim();
    if (cur) {
      const lbl = document.createElement("div");
      lbl.className = "fw-audio-tr-head";
      lbl.innerHTML = `<span>Transcript · AI readable</span>`;
      if (onSaveTranscript) {
        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "fw-audio-tr-btn";
        editBtn.textContent = "Edit";
        editBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          openTranscriptEditor(cur);
        });
        lbl.appendChild(editBtn);
      }
      const body = document.createElement("div");
      body.className = "fw-audio-tr-text";
      body.tabIndex = 0;
      body.textContent = cur;
      trBox.append(lbl, body);
    } else if (onSaveTranscript) {
      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "fw-audio-tr-add";
      addBtn.textContent = "+ Add transcript";
      addBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        openTranscriptEditor("");
      });
      trBox.appendChild(addBtn);
    }
  };

  const openTranscriptEditor = (initial: string) => {
    trBox.innerHTML = "";
    const ta = document.createElement("textarea");
    ta.className = "fw-audio-tr-input";
    ta.rows = 3;
    ta.placeholder = "Transcript…";
    ta.value = initial;
    ta.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    ta.addEventListener("keydown", (ev) => {
      ev.stopPropagation();
      if ((ev.metaKey || ev.ctrlKey) && ev.key === "Enter") {
        ev.preventDefault();
        onSaveTranscript?.(card, ta.value.trim());
      } else if (ev.key === "Escape") {
        ev.preventDefault();
        renderStaticTranscript();
      }
    });
    const row = document.createElement("div");
    row.className = "fw-audio-tr-actions";
    row.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "mini-btn";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", (ev) => {
      ev.stopPropagation();
      renderStaticTranscript();
    });
    const save = document.createElement("button");
    save.type = "button";
    save.className = "mini-btn";
    save.style.fontWeight = "700";
    save.textContent = "Save transcript";
    save.addEventListener("click", (ev) => {
      ev.stopPropagation();
      onSaveTranscript?.(card, ta.value.trim());
    });
    row.append(cancel, save);
    trBox.append(ta, row);
    ta.focus();
  };

  if (transcript || onSaveTranscript) {
    renderStaticTranscript();
    wrap.appendChild(trBox);
  }

  return wrap;
}

const SOCIAL_PLATFORM_LABELS: Record<SocialPostMeta["platform"], { badge: string; cls: string }> = {
  x: { badge: "𝕏 Post", cls: "plat-x" },
  bluesky: { badge: "🦋 Bluesky", cls: "plat-bluesky" },
  reddit: { badge: "Reddit", cls: "plat-reddit" },
  tiktok: { badge: "TikTok", cls: "plat-tiktok" },
  instagram: { badge: "Instagram", cls: "plat-instagram" },
};

/** Resolves when the page has nothing more pressing to do (or after four seconds). */
function atRest(): Promise<void> {
  return new Promise((done) => {
    const idle = (window as { requestIdleCallback?: (cb: () => void, o: { timeout: number }) => void }).requestIdleCallback;
    if (idle) idle(() => done(), { timeout: 4000 });
    else setTimeout(done, 1200);
  });
}

/** The widths the service keeps a picture at (tinking-cloud widths.js): a picture is asked for at the first
 *  one as wide as it shows on the screen (its width in the Field, times the zoom, times the screen's density,
 *  two at most), so a phone that shows the whole Field decodes small pictures, and the cache is always hit.
 *  The lightbox still opens the whole file. Other addresses (this computer's files, other sites) are left as they are. */
export const PICTURE_LADDER = [240, 480, 960, 1920];
export const rungFor = (px: number): number => PICTURE_LADDER.find((w) => px <= w) ?? 1920;
const SIZABLE = /^\/api\/(?:f|live)\/[^/?#]+\/[^/?#]+\/files\/[^/?#]+(?:\?k=[\w-]+)?$/;
const at = (src: string, w: number) => `${src}${src.includes("?") ? "&" : "?"}w=${w}`;
/** A Tink's picture says &o=0: while its small copy is being made the service says "ask again" (503), never sends
 *  the whole file, and the picture is asked for again a moment later, unseen meanwhile. */
const atNo = (src: string, w: number, t = 0) => `${at(src, w)}&o=0${t ? `&t=${t}` : ""}`;
const rungOf = (img: HTMLImageElement) => Number(/[?&]w=(\d+)/.exec(img.src)?.[1]) || 0;
/** The width each picture was last shown at: a Tink drawn again takes it (it is in the cache, so nothing blinks). */
const shownAt = new Map<string, number>();
let zoomNow = 1;
export const setPictureZoom = (z: number): void => void (zoomNow = z);
const want = (w: number, z: number) => rungFor(w * z * Math.min(window.devicePixelRatio || 1, 2));

/** A picture's small copy (a face in a list, at most 140 px wide), or the address as it is. */
export const smallSrc = (src: string | null): string | null => (src && SIZABLE.test(src) ? at(src, 480) : src);
/** A picture the size of the screen (the thought's backdrop), or the address as it is. */
export const screenSrc = (src: string): string => (SIZABLE.test(src) ? at(src, want(Math.max(innerWidth, innerHeight), 1)) : src);

/** Sets a picture's address for a Tink `width` wide in the Field, at the zoom now. */
export function sizedImg(img: HTMLImageElement, src: string, width: number): void {
  if (!SIZABLE.test(src)) return void (img.src = src);
  img.dataset.ps = src;
  img.dataset.pw = String(width);
  img.src = atNo(src, shownAt.get(src) ?? want(width, zoomNow));
  let tries = 0;
  img.addEventListener("load", () => img.dataset.ps === src && (shownAt.set(src, rungOf(img)), (img.style.visibility = "")));
  img.addEventListener("error", () => {
    if (img.dataset.ps !== src || ++tries > 6) return;
    img.style.visibility = "hidden";
    setTimeout(() => img.dataset.ps === src && (img.src = atNo(src, rungOf(img), tries)), 1500 * tries);
  });
}

/** At rest (never while the camera moves): the picture is fetched at the width it shows at now (made
 *  bigger only when `grow`: it is on the screen), or the smallest when it is far off it (zoom 0), then put
 *  in its place whole, so nothing blinks. Its shape is held: a picture made smaller never moves a line. */
export function fitPicture(img: HTMLImageElement, zoom: number, grow = true, t = 0): void {
  const src = img.dataset.ps;
  if (!src) return;
  const w = want(Number(img.dataset.pw), zoom), now = rungOf(img);
  if (w === now || (w > now && !grow)) return;
  if (!img.complete || !img.naturalWidth) return void (img.src = atNo(src, w));
  const next = new Image();
  next.src = atNo(src, w, t);
  void next.decode().then(() => {
    if (img.dataset.ps !== src || !img.isConnected) return;
    img.style.aspectRatio ||= `${img.naturalWidth} / ${img.naturalHeight}`;
    img.src = next.src;
  }, () => t < 5 && setTimeout(() => img.isConnected && fitPicture(img, zoom === 0 ? 0 : zoomNow, grow, t + 1), 1500 * (t + 1)));
}

export function renderSocialPostSegment(
  link: UnfurledLink,
  assetUrl: string | null,
  onOpenLink: (url: string) => void,
  onOpenLightbox: (src: string, caption: string) => void,
  videoSrc: string | null = null,
  autoplay = false,
  onLayout?: () => void,
): HTMLElement {
  const s = link.social!;
  const plat = SOCIAL_PLATFORM_LABELS[s.platform] || { badge: link.domain, cls: "plat-x" };
  const wrap = document.createElement("div");
  wrap.className = `fw-media fw-social-card ${plat.cls}`;

  const head = document.createElement("div");
  head.className = "fw-social-head";
  head.innerHTML = `
    <div class="fw-social-author">
      <span class="fw-social-author-name">${esc(s.authorName)}</span>
      ${s.authorHandle ? `<span class="fw-social-handle">${esc(s.authorHandle)}</span>` : ""}
    </div>
    <div class="fw-social-head-right">
      <span class="fw-social-badge">${esc(plat.badge)}</span>
    </div>
  `;
  const openBtn = document.createElement("button");
  openBtn.type = "button";
  openBtn.className = "fw-unfurl-open";
  openBtn.textContent = "↗";
  openBtn.title = "Open original post";
  openBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
  openBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    onOpenLink(link.url);
  });
  head.querySelector(".fw-social-head-right")!.appendChild(openBtn);
  wrap.appendChild(head);

  if (s.text) {
    const body = document.createElement("div");
    body.className = "fw-social-text";
    body.textContent = s.text;
    wrap.appendChild(body);
  }

  if (videoSrc) {
    // A GIF loops, muted, with no controls. A video waits for a press unless the Tink plays it by itself.
    const video = document.createElement("video");
    video.className = "fw-social-media fw-social-video";
    if (assetUrl) video.poster = assetUrl;
    video.playsInline = true;
    const auto = autoplay || s.isGif === true;
    video.controls = !s.isGif;
    video.muted = video.loop = video.autoplay = auto;
    video.preload = auto ? "auto" : "metadata";
    video.src = videoSrc;
    video.addEventListener("loadedmetadata", () => onLayout?.());
    wrap.appendChild(video);
  } else if (assetUrl) {
    const img = document.createElement("img");
    img.className = "fw-social-media";
    sizedImg(img, assetUrl, 360);
    img.alt = s.authorName;
    img.loading = "lazy";
    img.decoding = "async";
    img.draggable = false;
    img.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      onOpenLightbox(assetUrl, `${s.authorName} (${plat.badge})`);
    });
    wrap.appendChild(img);
  }

  if (s.publishedAt || s.stats) {
    const foot = document.createElement("div");
    foot.className = "fw-social-foot";
    foot.textContent = [s.publishedAt, s.stats].filter(Boolean).join(" · ");
    wrap.appendChild(foot);
  }

  return wrap;
}

export function renderCitationSegment(
  link: UnfurledLink,
  onOpenLink: (url: string) => void,
  onCopyText: (txt: string) => Promise<void>,
  onAddLinkedPdf?: (pdfUrl: string, title: string) => void,
): HTMLElement {
  const c: CitationMeta = link.citation!;
  const wrap = document.createElement("div");
  wrap.className = "fw-media is-resizable-doc fw-citation-card";

  const head = document.createElement("div");
  head.className = "fw-cite-head";
  const badgeLabel = c.source === "arxiv" ? "arXiv" : c.source === "pubmed" ? "PubMed" : "DOI";
  const subMeta = [c.venue && c.venue !== badgeLabel ? c.venue : c.identifier, c.year]
    .filter(Boolean)
    .join(" · ");
  head.innerHTML = `
    <span class="fw-cite-head-left">
      <span class="fw-cite-badge">${esc(badgeLabel)}</span>
      <span class="fw-cite-venue">${esc(subMeta)}</span>
    </span>
  `;
  const openBtn = document.createElement("button");
  openBtn.type = "button";
  openBtn.className = "fw-unfurl-open";
  openBtn.textContent = "↗";
  openBtn.title = "Open paper URL";
  openBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
  openBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    onOpenLink(link.url);
  });
  head.appendChild(openBtn);
  wrap.appendChild(head);

  const titleEl = document.createElement("div");
  titleEl.className = "fw-cite-title";
  titleEl.textContent = c.title;
  wrap.appendChild(titleEl);

  if (c.authors.length > 0) {
    const authEl = document.createElement("div");
    authEl.className = "fw-cite-authors";
    authEl.textContent =
      c.authors.length <= 5
        ? c.authors.join(", ")
        : `${c.authors.slice(0, 5).join(", ")} + ${c.authors.length - 5} more`;
    wrap.appendChild(authEl);
  }

  if (c.abstract) {
    const absEl = document.createElement("div");
    absEl.className = "fw-doc-excerpt fw-cite-abstract";
    absEl.textContent = c.abstract;
    wrap.appendChild(absEl);
  }

  const actions = document.createElement("div");
  actions.className = "fw-cite-actions";
  actions.addEventListener("pointerdown", (e) => e.stopPropagation());

  const copyApa = document.createElement("button");
  copyApa.type = "button";
  copyApa.className = "chat-action-btn";
  copyApa.textContent = "Copy Citation";
  copyApa.title = c.apa;
  copyApa.addEventListener("click", (e) => {
    e.stopPropagation();
    void onCopyText(c.apa).then(() => {
      copyApa.textContent = "Copied!";
      window.setTimeout(() => (copyApa.textContent = "Copy Citation"), 1400);
    });
  });
  actions.appendChild(copyApa);

  const copyBib = document.createElement("button");
  copyBib.type = "button";
  copyBib.className = "chat-action-btn";
  copyBib.textContent = "Copy BibTeX";
  copyBib.addEventListener("click", (e) => {
    e.stopPropagation();
    void onCopyText(c.bibtex).then(() => {
      copyBib.textContent = "Copied!";
      window.setTimeout(() => (copyBib.textContent = "Copy BibTeX"), 1400);
    });
  });
  actions.appendChild(copyBib);

  if (c.pdfUrl && onAddLinkedPdf) {
    const pdfBtn = document.createElement("button");
    pdfBtn.type = "button";
    pdfBtn.className = "chat-action-btn chat-action-drop";
    pdfBtn.textContent = "Add the PDF";
    pdfBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      onAddLinkedPdf(c.pdfUrl!, c.title);
    });
    actions.appendChild(pdfBtn);
  }

  wrap.appendChild(actions);
  return wrap;
}

/**
 * Detects whether pasted plain text or text/tab-separated-values is a multi-row spreadsheet / CSV
 * table that should automatically become a reactive `/data` Tink on the Field.
 */
export function convertSpreadsheetPasteToDataText(tsvData: string, plainData: string): string | null {
  const rawTsv = (tsvData || "").replace(/\r\n/g, "\n").trim();
  if (rawTsv) {
    const lines = rawTsv.split("\n").filter((l) => l.trim().length > 0);
    if (lines.length >= 2 && lines[0]!.includes("\t") && lines[1]!.includes("\t")) {
      return `/data\n${lines.join("\n")}`;
    }
  }

  const rawPlain = (plainData || "").replace(/\r\n/g, "\n").trim();
  if (!rawPlain || rawPlain.startsWith("/") || /^https?:\/\//i.test(rawPlain)) return null;
  const lines = rawPlain.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return null;

  // 1. Tab-separated lines in text/plain
  if (lines[0]!.includes("\t") && lines[1]!.includes("\t")) {
    const c0 = lines[0]!.split("\t").length;
    const c1 = lines[1]!.split("\t").length;
    if (c0 >= 2 && c0 === c1) {
      return `/data\n${lines.join("\n")}`;
    }
  }

  // 2. Clean CSV lines (consistent column count >= 2 across rows, identifier-like header cells, not conversational prose)
  const splitCsvCells = (line: string): string[] => {
    const cells: string[] = [];
    let cur = "";
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (ch === '"') inQ = !inQ;
      else if (ch === "," && !inQ) {
        cells.push(cur);
        cur = "";
      } else {
        cur += ch;
      }
    }
    cells.push(cur);
    return cells;
  };
  const headerCells = splitCsvCells(lines[0]!);
  const headerCols = headerCells.length;
  const looksLikeHeader =
    headerCols >= 2 &&
    lines[0]!.length <= 220 &&
    !/[.!?]$/.test(lines[0]!) &&
    headerCells.every((c) => {
      const t = c.trim().replace(/^"|"$/g, "");
      return t.length > 0 && t.length <= 42 && !/[?!]/.test(t) && t.split(/\s+/).length <= 4;
    });
  if (looksLikeHeader) {
    const sample = lines.slice(1, Math.min(lines.length, 5));
    const prosePunct = sample.some((l) => /[!?]$/.test(l));
    if (!prosePunct && sample.every((l) => splitCsvCells(l).length === headerCols)) {
      return `/data\n${lines.join("\n")}`;
    }
  }

  return null;
}
