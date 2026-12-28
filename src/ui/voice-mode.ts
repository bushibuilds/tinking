// Two-way Live Voice Mode controller, animated Voice Orb, Setup Sheet, and Voice Picker for Tinking.
// Loaded lazily via rare.js (for /chat Tinks) and bundled directly into chrome.js (for Ask your AI),
// adding 0 bytes of audio/UI code to index.html and working identically on MacBook and iPhone Safari.

import {
  AGENT_AUDIO,
  BargeInDetector,
  ECHO_TAIL_MS,
  Interruption,
  SpeechChunker,
  SpeechPlayback,
  cleanStreamingTextForSpeech,
  echoCancellationFor,
  hasStreamingToolActivity,
  isStopCommand,
  parseRoomFrame,
  type RoomCommand,
  type RoomEvent,
} from "./voice-audio.js";

export type VoicePhase =
  | "off"
  | "connecting"
  | "listening"
  | "hearing"
  | "thinking"
  | "working"
  | "preparing"
  | "speaking"
  | "error";

export interface VoiceServiceStatus {
  online: boolean;
  runnerName?: string;
  supported?: boolean;
  phase: "unasked" | "starting" | "downloading" | "ready" | "failed";
  done: number;
  total: number;
  percent: number;
  problem?: string | null;
  voices?: Array<{ id: string; name: string }>;
  languages?: Array<{ id: string; name: string }>;
  defaultVoice?: string;
  defaultLanguage?: string;
}

export interface VoicePref {
  voice: string;
  language: string;
  speed: number;
  pause: number;
}

export interface VoiceTarget {
  send: (text: string) => void | Promise<void>;
  stop: () => void | Promise<void>;
  isBusy: () => boolean;
}

export interface VoiceTurnFeed {
  turnId: string;
  text: string;
  done: boolean;
  busy: boolean;
  working?: boolean;
}

const PREF_KEY = "tinking:voice:pref";
const MAX_IN_ROOM = 3;
const SENTENCE_TIMEOUT_MS = 120_000;
const SPOKEN_KEPT_MS = 30_000;

const MIC_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><line x1="12" y1="17" x2="12" y2="21"/><line x1="8" y1="21" x2="16" y2="21"/></svg>`;
const MIC_OFF_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="2" y1="2" x2="22" y2="22"/><path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2"/><path d="M5 10v2a7 7 0 0 0 12 5"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><line x1="12" y1="19" x2="12" y2="22"/></svg>`;
const GEAR_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;

const VOICE_CSS = `
.tk-voice-ctl{position:relative;display:inline-flex;align-items:center;gap:4px;flex-shrink:0}
.tk-voice-btn,.tk-voice-mute,.tk-voice-gear{position:relative;display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:50%;border:1px solid var(--border-strong,rgba(128,128,128,.28));background:transparent;color:var(--text-secondary,#888);cursor:pointer;padding:0;transition:border-color 140ms,color 140ms,background 140ms;flex-shrink:0}
.tk-voice-btn:hover:not([disabled]),.tk-voice-mute:hover,.tk-voice-gear:hover{border-color:var(--accent,#5b7cff);color:var(--accent-text,var(--accent,#5b7cff))}
.tk-voice-btn[disabled]{opacity:.4;cursor:default}
.tk-voice-mute[aria-pressed="true"]{color:#ef4444;border-color:#ef4444;background:rgba(239,68,68,.12)}
.tk-voice-dot{position:absolute;top:4px;right:4px;width:7px;height:7px;border-radius:50%;background:#ef4444;pointer-events:none}
.tk-voice-ring{position:absolute;inset:2px;border-radius:50%;pointer-events:none;background:conic-gradient(var(--accent,#5b7cff) calc(var(--percent,0) * 1%),color-mix(in srgb,currentColor 18%,transparent) 0);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 2.5px),#000 calc(100% - 2px));mask:radial-gradient(farthest-side,transparent calc(100% - 2.5px),#000 calc(100% - 2px))}
.tk-voice-ring[data-state="starting"]{background:var(--accent,#5b7cff);animation:tkVoiceBreathe 1.2s ease-in-out infinite}
.tk-voice-orb{--level:0;--orb:#7b8cff;display:block;width:18px;height:18px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff 0%,var(--orb) 55%,color-mix(in srgb,var(--orb) 60%,#000) 100%);box-shadow:0 0 calc(4px + var(--level) * 14px) color-mix(in srgb,var(--orb) 70%,transparent);transform:scale(calc(1 + var(--level) * .48));transition:transform 70ms linear,box-shadow 70ms linear,background 260ms}
.tk-voice-orb[data-phase="listening"]{animation:tkVoiceBreathe 2.4s ease-in-out infinite}
.tk-voice-orb[data-phase="hearing"]{--orb:#2fb36b}
.tk-voice-orb[data-phase="thinking"],.tk-voice-orb[data-phase="working"]{--orb:#e0a020;background:conic-gradient(from 0deg,var(--orb),#fff,var(--orb));animation:tkVoiceSpin 1.2s linear infinite}
.tk-voice-orb[data-phase="speaking"]{--orb:#a26bff}
.tk-voice-orb[data-phase="preparing"]{--orb:#a26bff;opacity:.62;animation:tkVoiceBreathe 1.2s ease-in-out infinite}
.tk-voice-orb[data-phase="connecting"]{opacity:.52;animation:tkVoiceBreathe 1s ease-in-out infinite}
.tk-voice-orb[data-phase="error"]{--orb:#d04040}
.tk-voice-line{font-size:11.5px;line-height:1.35;padding:4px 10px 0;color:var(--text-secondary,#888)}
.tk-voice-line.is-err{color:#ef4444}
.tk-voice-sheet-bg{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.52);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px}
.tk-voice-sheet{width:min(440px,100%);max-height:min(88dvh,640px);overflow-y:auto;background:var(--surface-solid,#16181d);color:var(--text-primary,#f3f4f6);border:1px solid var(--border-strong,rgba(255,255,255,.14));border-radius:16px;padding:18px 20px calc(18px + env(safe-area-inset-bottom,0px));box-shadow:0 24px 64px rgba(0,0,0,.45);display:flex;flex-direction:column;gap:12px;font-family:var(--font-sans,system-ui,-apple-system,sans-serif)}
.tk-voice-sheet h3{margin:0;font-size:16px;font-weight:650;display:flex;align-items:center;justify-content:space-between;gap:8px}
.tk-voice-sheet p{margin:0;font-size:13px;line-height:1.5;color:var(--text-secondary,#a1a7b3)}
.tk-voice-sheet ul{margin:0;padding-left:18px;font-size:12.5px;line-height:1.5;color:var(--text-secondary,#a1a7b3);display:flex;flex-direction:column;gap:4px}
.tk-voice-prog{height:6px;border-radius:999px;background:rgba(128,128,128,.2);overflow:hidden}
.tk-voice-prog > i{display:block;height:100%;background:var(--accent,#5b7cff);transition:width 240ms ease}
.tk-voice-acts{display:flex;gap:8px;justify-content:flex-end;margin-top:4px;flex-wrap:wrap}
.tk-voice-acts button{min-height:38px;padding:0 14px;border-radius:10px;border:1px solid var(--border-strong,rgba(255,255,255,.16));background:transparent;color:var(--text-primary,#f3f4f6);font-size:13px;font-weight:550;cursor:pointer}
.tk-voice-acts button.is-primary{background:var(--accent,#5b7cff);border-color:var(--accent,#5b7cff);color:var(--on-accent,#fff)}
.tk-voice-acts button.is-danger{color:#ef4444;border-color:rgba(239,68,68,.4)}
.tk-voice-acts button[disabled]{opacity:.5;cursor:default}
.tk-voice-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
.tk-voice-chip{min-height:38px;padding:6px 10px;border-radius:10px;border:1px solid var(--border-strong,rgba(255,255,255,.14));background:transparent;color:var(--text-primary,#f3f4f6);font-size:12.5px;text-align:left;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:6px}
.tk-voice-chip.is-active{border-color:var(--accent,#5b7cff);background:color-mix(in srgb,var(--accent,#5b7cff) 16%,transparent)}
.tk-voice-row{display:flex;flex-direction:column;gap:4px;font-size:12.5px;color:var(--text-secondary,#a1a7b3)}
.tk-voice-row select,.tk-voice-row input[type="range"]{width:100%;min-height:36px;border-radius:8px;border:1px solid var(--border-strong,rgba(255,255,255,.16));background:var(--surface,#1e2128);color:var(--text-primary,#f3f4f6);padding:0 8px;font-size:13px}
@keyframes tkVoiceBreathe{50%{transform:scale(.85);opacity:.8}}
@keyframes tkVoiceSpin{to{transform:rotate(1turn)}}
@media (pointer:coarse),(max-width:640px){
  .tk-voice-btn,.tk-voice-mute,.tk-voice-gear{width:44px;height:44px}
  .tk-voice-acts button{flex:1;min-height:44px}
  .tk-voice-chip{min-height:44px}
}
@media (prefers-reduced-motion:reduce){.tk-voice-orb,.tk-voice-ring{animation:none!important;transition:none!important}}
`;

function ensureVoiceCss(): void {
  if (typeof document === "undefined" || document.getElementById("tk-voice-css")) return;
  const st = document.createElement("style");
  st.id = "tk-voice-css";
  st.textContent = VOICE_CSS;
  document.head.appendChild(st);
}

function loadPref(): VoicePref {
  try {
    const raw = localStorage.getItem(PREF_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<VoicePref>;
      return {
        voice: typeof p.voice === "string" ? p.voice : "",
        language: typeof p.language === "string" ? p.language : "en",
        speed: typeof p.speed === "number" && p.speed >= 0.5 && p.speed <= 2 ? p.speed : 1.05,
        pause: typeof p.pause === "number" && p.pause >= 0.4 && p.pause <= 2.5 ? p.pause : 0.85,
      };
    }
  } catch {}
  return { voice: "", language: "en", speed: 1.05, pause: 0.85 };
}

function savePref(pref: VoicePref): void {
  try { localStorage.setItem(PREF_KEY, JSON.stringify(pref)); } catch {}
}

function micErrorWords(err: unknown): string {
  const name = err instanceof Error ? err.name : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Microphone access was blocked. Allow microphone permission in your browser settings and try again.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No microphone was found on this device.";
  }
  if (name === "NotReadableError") {
    return "Your microphone is busy in another app.";
  }
  return err instanceof Error ? err.message : "Could not open the microphone.";
}

// ---- Shared Status Poller ----

let cachedStatus: VoiceServiceStatus = {
  online: false,
  phase: "unasked",
  done: 0,
  total: 1_130_000_000,
  percent: 0,
};
let statusPollTimer: number | null = null;
const statusListeners = new Set<() => void>();
const waitingConvs = new Set<string>();

function notifyAll(): void {
  for (const fn of statusListeners) {
    try { fn(); } catch {}
  }
}

export async function refreshVoiceStatus(): Promise<VoiceServiceStatus> {
  try {
    const r = await fetch("/api/voice/status", { credentials: "same-origin", cache: "no-store" });
    if (r.ok) {
      const next = (await r.json()) as VoiceServiceStatus;
      const wasReady = cachedStatus.phase === "ready";
      cachedStatus = next;
      notifyAll();
      if (next.phase === "downloading" || next.phase === "starting") {
        scheduleStatusPoll();
      } else {
        stopStatusPoll();
        if (!wasReady && next.phase === "ready") {
          // Auto-start any conversation waiting on the one-time download!
          for (const conv of [...waitingConvs]) {
            waitingConvs.delete(conv);
            const sess = sessions.get(conv);
            if (sess && !sess.running) void sess.start();
          }
          closeSetupSheet();
        }
      }
      return next;
    }
  } catch {}
  return cachedStatus;
}

function scheduleStatusPoll(): void {
  if (statusPollTimer !== null) return;
  statusPollTimer = window.setInterval(() => {
    void refreshVoiceStatus();
  }, 1500);
}

function stopStatusPoll(): void {
  if (statusPollTimer !== null) {
    window.clearInterval(statusPollTimer);
    statusPollTimer = null;
  }
}

async function callVoiceControl(body: Record<string, unknown>): Promise<{ ok: boolean; error?: string; status?: VoiceServiceStatus; wavBase64?: string }> {
  const r = await fetch("/api/voice/control", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = (await r.json().catch(() => null)) as { ok?: boolean; error?: string; status?: VoiceServiceStatus; wavBase64?: string } | null;
  if (j?.status) {
    cachedStatus = j.status;
    notifyAll();
  }
  return { ok: Boolean(r.ok && j?.ok), error: j?.error, status: j?.status, wavBase64: j?.wavBase64 };
}

// ---- Per-Conversation Live Voice Session ----

class VoiceSession {
  readonly conv: string;
  #target: VoiceTarget;
  phase: VoicePhase = "off";
  level = 0;
  error: string | undefined;
  audioBlocked = false;
  muted = false;
  #running = false;
  #busy = false;
  #working = false;
  #userSpeaking = false;
  #spokeAt = 0;
  #ignoreMicUntil = 0;
  #echoCancellation = true;

  #socket: WebSocket | undefined;
  #reconnectTimer: number | undefined;
  #micStream: MediaStream | undefined;
  #micCtx: AudioContext | undefined;
  #micSource: MediaStreamAudioSourceNode | undefined;
  #micProc: ScriptProcessorNode | undefined;
  #wakeLock: { released?: boolean; release: () => Promise<void> } | undefined;

  readonly #chunkers = new Map<string, SpeechChunker>();
  readonly #skipTurns = new Set<string>();
  readonly #silencedTurns = new Set<string>();
  readonly #sentenceIndex = new Map<string, number>();
  readonly #outstanding = new Map<string, ReturnType<typeof setTimeout>>();
  readonly #unsent: Array<{ id: string; text: string }> = [];
  readonly #rates = new Map<string, number>();
  readonly #spoken: Array<{ text: string; at: number }> = [];
  #lastKnownTurnId = "";

  readonly #bargeIn: BargeInDetector;
  readonly #interruption: Interruption;
  readonly #playback: SpeechPlayback;
  readonly #onUpdate: () => void;

  readonly #onVisibility = () => {
    if (document.visibilityState === "hidden" || !this.#running) return;
    void this.#lockScreen();
    this.#checkContext(this.#micCtx);
    this.#checkContext(this.#playback.existingContext);
  };
  readonly #onPointerUnblock = () => {
    if (this.audioBlocked) this.unblock();
  };
  readonly #onDevices = () => {
    void this.#followOutput();
  };

  constructor(conv: string, target: VoiceTarget, onUpdate: () => void) {
    this.conv = conv;
    this.#target = target;
    this.#onUpdate = onUpdate;
    this.#playback = new SpeechPlayback({
      setMicInputBlockedUntil: (t) => { this.#ignoreMicUntil = t; },
      onSpeakingChange: () => {
        this.#spokeAt = Date.now();
        this.#updatePhase();
      },
      onPlaybackAudio: (samples, sr) => this.#bargeIn.handlePlaybackAudio(samples, sr),
      onLevel: (lvl) => { this.level = lvl; },
      onStalled: () => {
        if (this.#running) {
          this.audioBlocked = true;
          this.error = "Tap anywhere to resume voice playback.";
          this.#updatePhase();
        }
      },
      onContextState: (ctx) => {
        if (this.#running && ctx.state === "running" && this.audioBlocked) {
          this.audioBlocked = false;
          this.error = undefined;
          this.#updatePhase();
        }
      },
    });
    this.#bargeIn = new BargeInDetector({
      onTrigger: () => this.#interruption.trigger(),
      onAudio: (pcm) => {
        if (this.#socket?.readyState === WebSocket.OPEN && !this.muted) {
          this.#socket.send(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength));
        }
      },
    });
    this.#interruption = new Interruption({
      state: () => ({
        busy: this.#busy || this.#target.isBusy(),
        speaking: this.#isSpeaking(),
        echoing: this.#isSpeaking() || Date.now() - this.#spokeAt < ECHO_TAIL_MS,
        said: () => this.#recentSpoken(),
      }),
      cutSpeech: () => this.#muteCurrent(true),
      stopRun: () => { void this.#target.stop(); },
      dropStream: () => {
        this.#bargeIn.resetStreaming();
        this.#send({ type: "reset" });
        this.#updatePhase();
      },
    });
  }

  setTarget(target: VoiceTarget): void {
    this.#target = target;
  }

  get running(): boolean {
    return this.#running;
  }

  get reading(): boolean {
    return this.#running && this.#isSpeaking();
  }

  setMuted(next: boolean): void {
    if (this.muted === next) return;
    this.muted = next;
    if (next) {
      this.#send({ type: "reset" });
      this.#bargeIn.resetStreaming();
      this.#interruption.reset();
      this.#userSpeaking = false;
    }
    this.#updatePhase();
  }

  applyPref(): void {
    if (!this.#running) return;
    const p = loadPref();
    this.#send({ type: "vad", silence: p.pause });
    this.#send({
      type: "config",
      ...(p.voice ? { voice: p.voice } : {}),
      speed: p.speed,
      ...(p.language ? { language: p.language } : {}),
    });
  }

  interrupt(): void {
    if (!this.#isSpeaking()) return;
    this.#muteCurrent(false);
    this.#updatePhase();
  }

  unblock(): void {
    for (const ctx of [this.#playback.existingContext, this.#micCtx]) {
      void ctx?.resume().catch(() => {}).then(() => this.#checkContext(ctx));
    }
  }

  async start(): Promise<void> {
    if (this.#running) return;
    stopAllOtherSessions(this.conv);
    this.#running = true;
    this.error = undefined;
    this.audioBlocked = false;
    this.muted = false;
    this.#skipTurns.clear();
    if (this.#lastKnownTurnId) this.#skipTurns.add(this.#lastKnownTurnId);
    this.#setPhase("connecting");

    document.addEventListener("visibilitychange", this.#onVisibility);
    window.addEventListener("pointerdown", this.#onPointerUnblock, { capture: true });

    try {
      this.#echoCancellation = true;
      const stream = await this.#openMic(true);
      this.#micStream = stream;
      if (!this.#running) return this.#release();

      const AudioCtx = (globalThis as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
        || (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext!;
      const micCtx = new AudioCtx();
      this.#micCtx = micCtx;
      const src = micCtx.createMediaStreamSource(stream);
      const proc = micCtx.createScriptProcessor(1024, 1, 1);
      proc.onaudioprocess = (ev) => {
        if (!this.#running || this.muted) return;
        this.#interruption.tick();
        if (Date.now() < this.#ignoreMicUntil) return;
        const input = ev.inputBuffer.getChannelData(0);
        const biPhase = this.#userSpeaking ? "hearing" : this.#isSpeaking() ? "speaking" : "listening";
        const lvl = this.#bargeIn.processMicFrame(input, ev.inputBuffer.sampleRate, biPhase);
        if (!this.#playback.speaking) this.level = lvl;
      };
      src.connect(proc);
      // Connect through a zero-gain node so Safari/Chrome keep ScriptProcessorNode alive without feeding mic to speakers.
      const zero = micCtx.createGain();
      zero.gain.value = 0;
      proc.connect(zero);
      zero.connect(micCtx.destination);
      this.#micSource = src;
      this.#micProc = proc;

      // Critical iOS Safari ordering: unlock playback AudioContext AFTER getUserMedia opened PlayAndRecord!
      this.#playback.unlock();
      micCtx.onstatechange = () => this.#checkContext(micCtx);
      void this.#followOutput();
      navigator.mediaDevices?.addEventListener?.("devicechange", this.#onDevices);
      await this.#lockScreen();
    } catch (err) {
      this.#running = false;
      this.#release();
      this.error = micErrorWords(err);
      this.#setPhase("error");
      return;
    }
    if (!this.#running) return;
    this.#connect();
    this.#checkContext(this.#micCtx);
  }

  stop(): void {
    if (!this.#running) return;
    this.#running = false;
    this.#release();
    this.error = undefined;
    this.audioBlocked = false;
    this.#setPhase("off");
  }

  feedTurn(feed: VoiceTurnFeed): void {
    if (feed.turnId) this.#lastKnownTurnId = feed.turnId;
    if (!this.#running) return;
    this.#busy = feed.busy;
    this.#working = Boolean(feed.working || hasStreamingToolActivity(feed.text));
    if (feed.turnId && !this.#skipTurns.has(feed.turnId) && !this.#silencedTurns.has(feed.turnId)) {
      const cleaned = cleanStreamingTextForSpeech(feed.text);
      if (cleaned || feed.done) {
        let chunker = this.#chunkers.get(feed.turnId);
        if (!chunker) {
          chunker = new SpeechChunker();
          this.#chunkers.set(feed.turnId, chunker);
        }
        const sentences = chunker.push(cleaned, feed.done);
        for (const s of sentences) this.#enqueueSentence(feed.turnId, s);
        if (feed.done) {
          this.#chunkers.delete(feed.turnId);
          this.#sentenceIndex.delete(feed.turnId);
          this.#skipTurns.add(feed.turnId);
        }
      }
    }
    this.#updatePhase();
  }

  async #openMic(aec: boolean): Promise<MediaStream> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("This browser does not support microphone capture over this connection.");
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: aec,
        noiseSuppression: true,
        autoGainControl: false,
        channelCount: 1,
      },
    });
    const track = stream.getAudioTracks()[0];
    if (track?.applyConstraints) {
      await track.applyConstraints({ echoCancellation: aec, noiseSuppression: true, autoGainControl: false }).catch(() => {});
    }
    return stream;
  }

  async #followOutput(): Promise<void> {
    if (!this.#running || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const wantAec = echoCancellationFor(devices);
      if (wantAec === this.#echoCancellation) return;
      this.#echoCancellation = wantAec;
      const track = this.#micStream?.getAudioTracks()[0];
      if (track?.applyConstraints) {
        await track.applyConstraints({ echoCancellation: wantAec, noiseSuppression: true, autoGainControl: false }).catch(() => {});
      }
    } catch {}
  }

  async #lockScreen(): Promise<void> {
    if (this.#wakeLock && !this.#wakeLock.released) return;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ released?: boolean; release: () => Promise<void> }> } };
    const lock = await nav.wakeLock?.request("screen").catch(() => undefined);
    if (!this.#running) {
      void lock?.release().catch(() => {});
      return;
    }
    this.#wakeLock = lock;
  }

  #checkContext(ctx: AudioContext | undefined): void {
    if (!ctx || !this.#running) return;
    if (ctx.state !== "running") {
      void ctx.resume().catch(() => {});
      if ((ctx.state as string) !== "running") {
        this.audioBlocked = true;
        this.error = "Tap anywhere to resume voice audio.";
        this.#updatePhase();
      }
    }
  }

  #connect(): void {
    if (!this.#running) return;
    clearTimeout(this.#reconnectTimer);
    const url = new URL(`/api/voice/room?conv=${encodeURIComponent(this.conv)}`, location.href);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(url.toString());
    ws.binaryType = "arraybuffer";
    this.#socket = ws;

    ws.onmessage = (ev) => {
      if (this.#socket !== ws || !this.#running) return;
      if (ev.data instanceof ArrayBuffer) {
        const parsed = parseRoomFrame(new Uint8Array(ev.data));
        if (!parsed) return;
        if (parsed.kind === AGENT_AUDIO && this.#outstanding.has(parsed.id) && !this.#isSilenced(parsed.id)) {
          this.#playback.pushPcmAudio(parsed.pcm, this.#rates.get(parsed.id));
        }
        return;
      }
      if (typeof ev.data === "string") {
        try {
          this.#onRoomEvent(JSON.parse(ev.data) as RoomEvent);
        } catch {}
      }
    };

    ws.onclose = (ev) => {
      if (this.#socket !== ws || !this.#running) return;
      this.#socket = undefined;
      this.#userSpeaking = false;
      this.#bargeIn.resetStreaming();
      this.#clearSpeechTimers();
      this.#playback.cancelSpeech();
      const why = ev.reason || (ev.code === 1013 ? "Voice service is starting…" : "Reconnecting voice…");
      this.error = why;
      this.#setPhase("connecting");
      this.#reconnectTimer = window.setTimeout(() => {
        if (this.#running) this.#connect();
      }, ev.code === 1013 ? 4000 : 2000);
    };

    ws.onerror = () => {
      // onclose handles reconnect
    };
  }

  #onRoomEvent(ev: RoomEvent): void {
    if (ev.type === "welcome") {
      this.error = undefined;
      this.applyPref();
      if (ev.current) this.#onTtsStart(ev.current.id, ev.current.sampleRate);
      this.#updatePhase();
      return;
    }
    if (ev.type === "tts_start") {
      this.#onTtsStart(ev.id, ev.sampleRate);
      return;
    }
    if (ev.type === "tts_done") {
      this.#onTtsDone(ev.id);
      return;
    }
    if (ev.type === "tts_error") {
      this.error = `Speech failed: ${ev.message}`;
      this.#onTtsDone(ev.id);
      return;
    }
    if (ev.type === "speech_start") {
      this.#userSpeaking = true;
      this.#interruption.speechStart();
      this.#updatePhase();
      return;
    }
    if (ev.type === "speech_end") {
      this.#userSpeaking = false;
      this.#updatePhase();
      return;
    }
    if (ev.type === "interim") {
      this.#interruption.interim(ev.text);
      return;
    }
    if (ev.type === "final") {
      const { text } = this.#interruption.final(ev.text);
      this.#updatePhase();
      if (!text) return;
      if (isStopCommand(text)) {
        this.#muteCurrent(true);
        void this.#target.stop();
        return;
      }
      void (async () => {
        if (this.#target.isBusy()) {
          await Promise.resolve(this.#target.stop()).catch(() => {});
        }
        await Promise.resolve(this.#target.send(text)).catch(() => {});
      })();
      return;
    }
    if (ev.type === "error") {
      this.error = ev.message;
      this.#updatePhase();
    }
  }

  #onTtsStart(id: string, sampleRate: number): void {
    if (this.#isSilenced(id)) return;
    this.#rates.set(id, sampleRate);
    if (!this.#outstanding.has(id)) {
      const t = setTimeout(() => this.#onTtsDone(id), SENTENCE_TIMEOUT_MS);
      this.#outstanding.set(id, t);
    }
    if (!this.#playback.speaking) {
      this.#playback.startPcmStream(sampleRate);
    }
    this.#updatePhase();
  }

  #onTtsDone(id: string): void {
    const t = this.#outstanding.get(id);
    if (t) clearTimeout(t);
    this.#outstanding.delete(id);
    this.#rates.delete(id);
    this.#sendNextSentences();
    if (this.#outstanding.size === 0 && this.#unsent.length === 0) {
      this.#playback.finishPcmStream();
    }
    this.#updatePhase();
  }

  #enqueueSentence(turnId: string, text: string): void {
    if (this.#socket?.readyState !== WebSocket.OPEN) return;
    const idx = this.#sentenceIndex.get(turnId) ?? 0;
    this.#sentenceIndex.set(turnId, idx + 1);
    const id = `${turnId}-${idx}`;
    this.#unsent.push({ id, text: text.slice(0, 1950) });
    this.#sendNextSentences();
    this.#updatePhase();
  }

  #sendNextSentences(): void {
    while (this.#outstanding.size < MAX_IN_ROOM && this.#unsent.length > 0) {
      const next = this.#unsent.shift()!;
      const t = setTimeout(() => this.#onTtsDone(next.id), SENTENCE_TIMEOUT_MS);
      this.#outstanding.set(next.id, t);
      this.#send({ type: "speak", id: next.id, text: next.text });
      this.#spoken.push({ text: next.text, at: Date.now() });
      if (this.#spoken.length > 24) this.#spoken.splice(0, this.#spoken.length - 24);
    }
  }

  #isSilenced(utteranceId: string): boolean {
    const dash = utteranceId.lastIndexOf("-");
    return dash > 0 && this.#silencedTurns.has(utteranceId.slice(0, dash));
  }

  #isSpeaking(): boolean {
    return this.#playback.speaking || this.#outstanding.size > 0 || this.#unsent.length > 0;
  }

  #recentSpoken(): string[] {
    const since = Date.now() - SPOKEN_KEPT_MS;
    return this.#spoken.filter((s) => s.at >= since).map((s) => s.text);
  }

  #muteCurrent(bargeIn: boolean): void {
    for (const turnId of this.#chunkers.keys()) {
      this.#skipTurns.add(turnId);
      this.#silencedTurns.add(turnId);
    }
    this.#chunkers.clear();
    if (this.#lastKnownTurnId) {
      this.#skipTurns.add(this.#lastKnownTurnId);
      this.#silencedTurns.add(this.#lastKnownTurnId);
    }
    for (const id of this.#outstanding.keys()) {
      const dash = id.lastIndexOf("-");
      if (dash > 0) this.#silencedTurns.add(id.slice(0, dash));
    }
    this.#clearSpeechTimers();
    this.#send({ type: "cancel" });
    if (bargeIn) this.#playback.cancelSpeechForBargeIn();
    else this.#playback.cancelSpeech();
  }

  #clearSpeechTimers(): void {
    for (const t of this.#outstanding.values()) clearTimeout(t);
    this.#outstanding.clear();
    this.#unsent.length = 0;
    this.#rates.clear();
  }

  #send(cmd: RoomCommand): void {
    if (this.#socket?.readyState === WebSocket.OPEN) {
      try { this.#socket.send(JSON.stringify(cmd)); } catch {}
    }
  }

  #release(): void {
    clearTimeout(this.#reconnectTimer);
    try { this.#socket?.close(); } catch {}
    this.#socket = undefined;
    this.#clearSpeechTimers();
    this.#playback.close();
    try { this.#micProc?.disconnect(); } catch {}
    this.#micProc = undefined;
    try { this.#micSource?.disconnect(); } catch {}
    this.#micSource = undefined;
    for (const tr of this.#micStream?.getTracks() ?? []) tr.stop();
    this.#micStream = undefined;
    if (this.#micCtx) this.#micCtx.onstatechange = null;
    void this.#micCtx?.close().catch(() => {});
    this.#micCtx = undefined;
    void this.#wakeLock?.release().catch(() => {});
    this.#wakeLock = undefined;
    this.#chunkers.clear();
    this.#silencedTurns.clear();
    this.#sentenceIndex.clear();
    this.#bargeIn.reset();
    this.#interruption.reset();
    this.#userSpeaking = false;
    this.#busy = false;
    this.#working = false;
    this.level = 0;
    document.removeEventListener("visibilitychange", this.#onVisibility);
    window.removeEventListener("pointerdown", this.#onPointerUnblock, { capture: true });
    navigator.mediaDevices?.removeEventListener?.("devicechange", this.#onDevices);
  }

  #updatePhase(): void {
    if (!this.#running) return;
    const next: VoicePhase =
      this.#socket?.readyState !== WebSocket.OPEN
        ? "connecting"
        : this.#playback.speaking
          ? "speaking"
          : this.#userSpeaking
            ? "hearing"
            : this.#outstanding.size > 0
              ? "preparing"
              : this.#busy || this.#target.isBusy()
                ? this.#working
                  ? "working"
                  : "thinking"
                : "listening";
    if (next !== "hearing" && !this.#userSpeaking && !this.#interruption.pending) {
      this.#bargeIn.resetStreaming();
    }
    this.#setPhase(next);
  }

  #setPhase(phase: VoicePhase): void {
    this.phase = phase;
    this.#onUpdate();
  }
}

// ---- Global Registry & UI Controllers ----

const sessions = new Map<string, VoiceSession>();
let setupSheetEl: HTMLElement | null = null;
let settingsSheetEl: HTMLElement | null = null;
let orbRaf = 0;
const orbRefs = new Map<string, HTMLElement>();

function stopAllOtherSessions(keepConv: string): void {
  for (const [conv, sess] of sessions) {
    if (conv !== keepConv && sess.running) sess.stop();
  }
}

function startOrbLoop(): void {
  if (orbRaf) return;
  const draw = () => {
    let anyActive = false;
    for (const [conv, orb] of [...orbRefs]) {
      if (!orb.isConnected) {
        orbRefs.delete(conv);
        continue;
      }
      const s = sessions.get(conv);
      if (s?.running) {
        anyActive = true;
        const loud = s.phase === "hearing" || s.phase === "speaking" || s.phase === "listening";
        orb.style.setProperty("--level", (loud ? s.level : 0).toFixed(3));
      }
    }
    orbRaf = anyActive ? requestAnimationFrame(draw) : 0;
  };
  orbRaf = requestAnimationFrame(draw);
}

function getOrCreateSession(conv: string, target: VoiceTarget): VoiceSession {
  let s = sessions.get(conv);
  if (!s) {
    s = new VoiceSession(conv, target, () => notifyAll());
    sessions.set(conv, s);
  } else {
    s.setTarget(target);
  }
  return s;
}

function closeSetupSheet(): void {
  if (setupSheetEl) {
    setupSheetEl.remove();
    setupSheetEl = null;
  }
}

function closeSettingsSheet(): void {
  if (settingsSheetEl) {
    settingsSheetEl.remove();
    settingsSheetEl = null;
  }
}

function openSetupSheet(conv: string, target: VoiceTarget): void {
  ensureVoiceCss();
  closeSetupSheet();
  const bg = document.createElement("div");
  bg.className = "tk-voice-sheet-bg";
  bg.setAttribute("role", "dialog");
  bg.setAttribute("aria-modal", "true");
  bg.setAttribute("aria-label", "Set up live voice mode");

  const card = document.createElement("div");
  card.className = "tk-voice-sheet";

  const render = () => {
    const st = cachedStatus;
    const hostName = st.runnerName || "your computer";
    card.replaceChildren();
    const h3 = document.createElement("h3");
    h3.textContent = "Live Voice Conversation";
    const closeX = document.createElement("button");
    closeX.type = "button";
    closeX.textContent = "✕";
    closeX.setAttribute("aria-label", "Close");
    closeX.style.cssText = "background:none;border:none;color:inherit;cursor:pointer;font-size:15px;padding:4px 8px";
    closeX.onclick = closeSetupSheet;
    h3.appendChild(closeX);
    card.appendChild(h3);

    if (!st.online) {
      const p = document.createElement("p");
      p.textContent = "Your computer is offline. Start Tinking on your MacBook (tinking runner on) so voice recognition and speech synthesis can run privately on your machine — works from both your MacBook and iPhone.";
      card.appendChild(p);
      const acts = document.createElement("div");
      acts.className = "tk-voice-acts";
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "is-primary";
      retry.textContent = "Check again";
      retry.onclick = () => { void refreshVoiceStatus(); };
      acts.appendChild(retry);
      card.appendChild(acts);
      return;
    }

    if (st.phase === "downloading" || st.phase === "starting") {
      const p = document.createElement("p");
      p.textContent = st.phase === "starting"
        ? `Starting pi-speech on ${hostName}…`
        : `Downloading local voice models on ${hostName} (${st.percent}% of ~1.1 GB). You can close this — voice mode will start automatically when ready.`;
      card.appendChild(p);
      const bar = document.createElement("div");
      bar.className = "tk-voice-prog";
      const fill = document.createElement("i");
      fill.style.width = `${st.phase === "starting" ? 8 : st.percent}%`;
      bar.appendChild(fill);
      card.appendChild(bar);
      const acts = document.createElement("div");
      acts.className = "tk-voice-acts";
      const hide = document.createElement("button");
      hide.type = "button";
      hide.textContent = "Keep downloading in background";
      hide.onclick = closeSetupSheet;
      acts.appendChild(hide);
      card.appendChild(acts);
      return;
    }

    const intro = document.createElement("p");
    intro.textContent = `Talk naturally back-and-forth with your AI from your MacBook or iPhone. Speech runs 100% locally on ${hostName} with pi-speech (Parakeet + Silero VAD + Supertonic 3) — nothing you say leaves your computer.`;
    card.appendChild(intro);

    const ul = document.createElement("ul");
    for (const line of [
      "One-time download of ~1.1 GB into ~/.tinking/voice/ (auto-unloads from RAM after 10 min idle).",
      "Supertonic 3 voices (© Supertone Inc., BigScience Open RAIL-M): commercial use allowed; no medical advice, no impersonation without consent, disclose AI speech if published.",
      "Parakeet TDT 0.6B v3 (© NVIDIA, CC BY 4.0) & Silero VAD 6.3 / pi-speech (MIT, © Mario Zechner).",
    ]) {
      const li = document.createElement("li");
      li.textContent = line;
      ul.appendChild(li);
    }
    card.appendChild(ul);

    if (st.phase === "failed" && st.problem) {
      const err = document.createElement("p");
      err.style.color = "#ef4444";
      err.textContent = st.problem;
      card.appendChild(err);
    }

    const acts = document.createElement("div");
    acts.className = "tk-voice-acts";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";
    cancel.onclick = closeSetupSheet;
    const accept = document.createElement("button");
    accept.type = "button";
    accept.className = "is-primary";
    accept.textContent = st.phase === "failed" ? "Try again" : "Accept & Download (1.1 GB)";
    accept.onclick = async () => {
      accept.disabled = true;
      accept.textContent = "Starting…";
      // Request mic permission immediately inside the user's tap gesture!
      try {
        const tmp = await navigator.mediaDevices.getUserMedia({ audio: true });
        for (const tr of tmp.getTracks()) tr.stop();
      } catch (err) {
        accept.disabled = false;
        accept.textContent = "Accept & Download (1.1 GB)";
        const p = document.createElement("p");
        p.style.color = "#ef4444";
        p.textContent = micErrorWords(err);
        card.appendChild(p);
        return;
      }
      getOrCreateSession(conv, target);
      waitingConvs.add(conv);
      const res = await callVoiceControl({ action: "accept" });
      if (!res.ok) {
        waitingConvs.delete(conv);
        accept.disabled = false;
        accept.textContent = "Try again";
        const p = document.createElement("p");
        p.style.color = "#ef4444";
        p.textContent = res.error || "Could not start voice setup.";
        card.appendChild(p);
        return;
      }
      scheduleStatusPoll();
      void refreshVoiceStatus();
      render();
    };
    acts.append(cancel, accept);
    card.appendChild(acts);
  };

  render();
  const unsub = () => {
    if (!setupSheetEl) { statusListeners.delete(unsub); return; }
    render();
  };
  statusListeners.add(unsub);
  bg.onclick = (e) => { if (e.target === bg) closeSetupSheet(); };
  bg.appendChild(card);
  document.body.appendChild(bg);
  setupSheetEl = bg;
}

export function openVoiceSettings(): void {
  ensureVoiceCss();
  closeSettingsSheet();
  void refreshVoiceStatus();

  const bg = document.createElement("div");
  bg.className = "tk-voice-sheet-bg";
  bg.setAttribute("role", "dialog");
  bg.setAttribute("aria-modal", "true");
  bg.setAttribute("aria-label", "Voice settings");

  const card = document.createElement("div");
  card.className = "tk-voice-sheet";
  const samplePlayback = new SpeechPlayback({
    setMicInputBlockedUntil: () => {},
    onSpeakingChange: () => {},
    onPlaybackAudio: () => {},
    onLevel: () => {},
    onStalled: () => {},
    onContextState: () => {},
  });

  const render = () => {
    const st = cachedStatus;
    const pref = loadPref();
    card.replaceChildren();

    const h3 = document.createElement("h3");
    h3.textContent = "Voice Settings";
    const closeX = document.createElement("button");
    closeX.type = "button";
    closeX.textContent = "✕";
    closeX.setAttribute("aria-label", "Close");
    closeX.style.cssText = "background:none;border:none;color:inherit;cursor:pointer;font-size:15px;padding:4px 8px";
    closeX.onclick = () => { samplePlayback.close(); closeSettingsSheet(); };
    h3.appendChild(closeX);
    card.appendChild(h3);

    const summary = document.createElement("p");
    summary.textContent = st.online
      ? st.phase === "ready"
        ? `Ready on ${st.runnerName || "your computer"} (pi-speech · Supertonic 3 + Parakeet). Tap a voice to preview.`
        : `Status on ${st.runnerName || "your computer"}: ${st.phase}${st.phase === "downloading" ? ` (${st.percent}%)` : ""}`
      : "Your computer is offline.";
    card.appendChild(summary);

    const voices = st.voices?.length ? st.voices : [
      { id: "supertonic-M1", name: "M1" },
      { id: "supertonic-F1", name: "F1" },
    ];
    const grid = document.createElement("div");
    grid.className = "tk-voice-grid";
    const activeVoice = pref.voice || st.defaultVoice || voices[0]?.id || "";
    for (const v of voices) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `tk-voice-chip${v.id === activeVoice ? " is-active" : ""}`;
      b.innerHTML = `<span>${v.name}</span><span style="opacity:.6;font-size:11px">▶</span>`;
      b.onclick = async () => {
        const next = { ...loadPref(), voice: v.id };
        savePref(next);
        for (const s of sessions.values()) s.applyPref();
        render();
        if (cachedStatus.phase === "ready") {
          samplePlayback.unlock();
          const res = await callVoiceControl({ action: "sample", voice: v.id, language: next.language, speed: next.speed });
          if (res.ok && res.wavBase64) {
            await samplePlayback.playWavBase64(res.wavBase64).catch(() => {});
          }
        }
      };
      grid.appendChild(b);
    }
    card.appendChild(grid);

    const langRow = document.createElement("label");
    langRow.className = "tk-voice-row";
    langRow.textContent = "Language";
    const langSel = document.createElement("select");
    const langs = st.languages?.length ? st.languages : [{ id: "en", name: "English" }];
    for (const l of langs) {
      const opt = document.createElement("option");
      opt.value = l.id;
      opt.textContent = l.name;
      if (l.id === (pref.language || st.defaultLanguage || "en")) opt.selected = true;
      langSel.appendChild(opt);
    }
    langSel.onchange = () => {
      savePref({ ...loadPref(), language: langSel.value });
      for (const s of sessions.values()) s.applyPref();
    };
    langRow.appendChild(langSel);
    card.appendChild(langRow);

    const speedRow = document.createElement("label");
    speedRow.className = "tk-voice-row";
    const speedLbl = document.createElement("span");
    speedLbl.textContent = `Speed: ${pref.speed.toFixed(2)}×`;
    const speedIn = document.createElement("input");
    speedIn.type = "range";
    speedIn.min = "0.75";
    speedIn.max = "1.5";
    speedIn.step = "0.05";
    speedIn.value = String(pref.speed);
    speedIn.oninput = () => {
      const v = Number(speedIn.value);
      speedLbl.textContent = `Speed: ${v.toFixed(2)}×`;
      savePref({ ...loadPref(), speed: v });
      for (const s of sessions.values()) s.applyPref();
    };
    speedRow.append(speedLbl, speedIn);
    card.appendChild(speedRow);

    const pauseRow = document.createElement("label");
    pauseRow.className = "tk-voice-row";
    const pauseLbl = document.createElement("span");
    pauseLbl.textContent = `Pause before sending: ${pref.pause.toFixed(2)}s`;
    const pauseIn = document.createElement("input");
    pauseIn.type = "range";
    pauseIn.min = "0.5";
    pauseIn.max = "1.6";
    pauseIn.step = "0.05";
    pauseIn.value = String(pref.pause);
    pauseIn.oninput = () => {
      const v = Number(pauseIn.value);
      pauseLbl.textContent = `Pause before sending: ${v.toFixed(2)}s`;
      savePref({ ...loadPref(), pause: v });
      for (const s of sessions.values()) s.applyPref();
    };
    pauseRow.append(pauseLbl, pauseIn);
    card.appendChild(pauseRow);

    const acts = document.createElement("div");
    acts.className = "tk-voice-acts";
    if (st.online && st.phase !== "unasked" && st.phase !== "downloading") {
      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "is-danger";
      rm.textContent = "Remove models";
      rm.onclick = async () => {
        rm.disabled = true;
        for (const s of sessions.values()) s.stop();
        await callVoiceControl({ action: "remove" });
        void refreshVoiceStatus();
        closeSettingsSheet();
      };
      acts.appendChild(rm);
    }
    const done = document.createElement("button");
    done.type = "button";
    done.className = "is-primary";
    done.textContent = "Done";
    done.onclick = () => { samplePlayback.close(); closeSettingsSheet(); };
    acts.appendChild(done);
    card.appendChild(acts);
  };

  render();
  bg.onclick = (e) => { if (e.target === bg) { samplePlayback.close(); closeSettingsSheet(); } };
  bg.appendChild(card);
  document.body.appendChild(bg);
  settingsSheetEl = bg;
}

export async function tapVoice(conv: string, target: VoiceTarget): Promise<void> {
  ensureVoiceCss();
  const sess = getOrCreateSession(conv, target);
  if (sess.running) {
    if (sess.audioBlocked) { sess.unblock(); return; }
    if (sess.reading) { sess.interrupt(); return; }
    sess.stop();
    return;
  }
  const st = cachedStatus.phase === "ready" && cachedStatus.online ? cachedStatus : await refreshVoiceStatus();
  if (!st.online || st.phase !== "ready") {
    openSetupSheet(conv, target);
    return;
  }
  await sess.start();
  startOrbLoop();
}

export function isVoiceOn(conv: string): boolean {
  return Boolean(sessions.get(conv)?.running);
}

export function getVoiceLang(): string {
  return loadPref().language || "en";
}

export function feedVoiceTurn(conv: string, feed: VoiceTurnFeed): void {
  sessions.get(conv)?.feedTurn(feed);
}

export function mountVoiceControl(
  container: HTMLElement,
  opts: { conv: string; target: VoiceTarget; disabled?: boolean; statusEl?: HTMLElement | null },
): () => void {
  ensureVoiceCss();
  const { conv, target } = opts;
  const sess = getOrCreateSession(conv, target);
  if (cachedStatus.phase === "unasked" && !cachedStatus.online) {
    void refreshVoiceStatus();
  }

  const paint = () => {
    if (!container.isConnected) return;
    const on = sess.running;
    const st = cachedStatus;
    container.className = "tk-voice-ctl";
    container.replaceChildren();

    if (on) {
      const muteBtn = document.createElement("button");
      muteBtn.type = "button";
      muteBtn.className = "tk-voice-mute";
      muteBtn.setAttribute("aria-pressed", String(sess.muted));
      muteBtn.setAttribute("aria-label", sess.muted ? "Unmute microphone" : "Mute microphone");
      muteBtn.title = sess.muted ? "Unmute microphone" : "Mute microphone";
      muteBtn.innerHTML = sess.muted ? MIC_OFF_SVG : MIC_SVG;
      muteBtn.onpointerdown = (e) => e.stopPropagation();
      muteBtn.onclick = (e) => { e.stopPropagation(); sess.setMuted(!sess.muted); };
      container.appendChild(muteBtn);

      const gearBtn = document.createElement("button");
      gearBtn.type = "button";
      gearBtn.className = "tk-voice-gear";
      gearBtn.setAttribute("aria-label", "Voice settings");
      gearBtn.title = "Voice settings";
      gearBtn.innerHTML = GEAR_SVG;
      gearBtn.onpointerdown = (e) => e.stopPropagation();
      gearBtn.onclick = (e) => { e.stopPropagation(); openVoiceSettings(); };
      container.appendChild(gearBtn);
    }

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tk-voice-btn";
    btn.disabled = Boolean(opts.disabled);
    btn.setAttribute("aria-pressed", String(on));
    const phaseLabel =
      !on
        ? st.phase === "downloading"
          ? `Downloading voice models (${st.percent}%)`
          : "Start live voice conversation"
        : sess.audioBlocked
          ? "Tap to resume voice playback"
          : sess.reading
            ? "Speaking — tap to interrupt"
            : `Voice mode (${sess.phase}) — tap to turn off`;
    btn.title = sess.error ? `${phaseLabel}: ${sess.error}` : phaseLabel;
    btn.setAttribute("aria-label", btn.title);
    btn.onpointerdown = (e) => e.stopPropagation();
    btn.onclick = (e) => {
      e.stopPropagation();
      void tapVoice(conv, target);
    };

    if (on) {
      const orb = document.createElement("span");
      orb.className = "tk-voice-orb";
      orb.dataset.phase = sess.phase;
      orbRefs.set(conv, orb);
      btn.appendChild(orb);
      startOrbLoop();
    } else {
      btn.innerHTML = MIC_SVG;
      if (st.phase === "downloading" || st.phase === "starting") {
        const ring = document.createElement("span");
        ring.className = "tk-voice-ring";
        ring.dataset.state = st.phase;
        ring.style.setProperty("--percent", String(st.percent));
        btn.appendChild(ring);
      }
    }
    if (sess.error || (!on && st.phase === "failed")) {
      const dot = document.createElement("span");
      dot.className = "tk-voice-dot";
      btn.appendChild(dot);
    }
    container.appendChild(btn);

    if (opts.statusEl) {
      const errText = sess.error;
      const dlText = !on && (st.phase === "downloading" || st.phase === "starting") && waitingConvs.has(conv)
        ? st.phase === "starting" ? "Starting local voice server…" : `Downloading voice models… ${st.percent}%`
        : "";
      const line = errText || dlText;
      opts.statusEl.textContent = line;
      opts.statusEl.className = `tk-voice-line${errText ? " is-err" : ""}`;
      opts.statusEl.hidden = !line;
    }
  };

  paint();
  statusListeners.add(paint);
  return () => {
    statusListeners.delete(paint);
  };
}

// Register fast synchronous hooks on window so render.ts (in index.html) can interact with 0 bundle bloat.
if (typeof window !== "undefined") {
  const w = window as unknown as Record<string, unknown>;
  w.__tinkVoiceMount = mountVoiceControl;
  w.__tinkVoiceTap = tapVoice;
  w.__tinkVoiceFeed = feedVoiceTurn;
  w.__tinkVoiceIsOn = isVoiceOn;
  w.__tinkVoiceSettings = openVoiceSettings;
}
