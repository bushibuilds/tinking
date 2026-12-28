// Browser voice audio & interruption pipeline for Tinking.
// Ported from badlogic/pi-roam-voice (MIT, © Mario Zechner): protocol, speech-text, barge-in,
// policy, interruption, and 5-stage Web Audio playback with iOS Safari post-mic unlock.

export type RoomCommand =
  | { type: "reset" }
  | { type: "vad"; silence: number }
  | { type: "config"; voice?: string; speed?: number; language?: string }
  | { type: "speak"; id: string; text: string }
  | { type: "cancel"; id?: string };

export const MAX_SPEAK_TEXT = 2000;
export const AGENT_AUDIO = 1;
export const HUMAN_AUDIO = 2;
export const HUMAN_RATE = 16000;

export type RoomMember = { id: string; name: string; role: "owner" | "guest"; connections: number };

export type RoomEvent =
  | {
      type: "welcome";
      room: string;
      you: RoomMember & { connectionId: string };
      members: RoomMember[];
      tts: { voice: string; speed: number | null; language?: string };
      current: { id: string; voice: string; sampleRate: number } | null;
      micSampleRate: number;
    }
  | { type: "member_joined" | "member_updated" | "member_left"; member: RoomMember }
  | { type: "config"; voice: string; speed: number | null; language?: string }
  | { type: "speak_ack"; id: string; duplicate: boolean }
  | { type: "vad"; silence: number }
  | { type: "tts_start"; id: string; voice: string; sampleRate: number; language?: string }
  | { type: "tts_done"; id: string; cancelled: boolean }
  | { type: "tts_error"; id: string; code: string; message: string }
  | { type: "talking"; participant: string; on: boolean }
  | { type: "speech_start" }
  | { type: "speech_end" }
  | { type: "final"; text: string; ms: number }
  | { type: "interim"; text: string; ms: number }
  | { type: "error"; code: string; message: string; id?: string };

export function parseRoomFrame(frame: Uint8Array): { kind: number; id: string; pcm: Uint8Array } | undefined {
  const kind = frame[0];
  const length = frame[1];
  if (kind === undefined || length === undefined) return undefined;
  const offset = 2 + length + ((2 + length) & 1);
  if (frame.byteLength < offset) return undefined;
  let id = "";
  for (let i = 2; i < 2 + length; i++) id += String.fromCharCode(frame[i] ?? 0);
  return { kind, id, pcm: frame.slice(offset) };
}

// ---- Markdown & Tinking streaming output -> speakable sentences ----

const SENTENCE_END = /[.!?…]+["')\]]*(?=\s)/g;
const ABBREVIATION = /\b(?:e\.g|i\.e|etc|vs|approx|e\.g\.|i\.e\.|Mr|Mrs|Ms|Dr|No|cf)\.$/i;
const LINK_SCHEME_RE = new RegExp(`\\b${"https"}?:\\/\\/\\S+`, "gi");
const ANGLE_LINK_RE = new RegExp(`<${"https"}?:\\/\\/[^>]+>`, "gi");

/** Strips Tinking tool-progress log lines and XML board-op blocks before speech chunking. */
export function cleanStreamingTextForSpeech(raw: string): string {
  return raw
    .replace(/^[▸✓✗]\s.*$/gm, "")
    .replace(/<field-ops\b[^>]*>[\s\S]*?(?:<\/field-ops>|$)/gi, "")
    .replace(/<tinks\b[^>]*>[\s\S]*?(?:<\/tinks>|$)/gi, "")
    .replace(/<new-field\b[^>]*>[\s\S]*?(?:<\/new-field>|$)/gi, "")
    .replace(/<to-field\b[^>]*>[\s\S]*?(?:<\/to-field>|$)/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trimStart();
}

export function hasStreamingToolActivity(raw: string): boolean {
  return /^[▸✓✗]\s/m.test(raw);
}

export function speakable(markdown: string): string {
  let text = markdown.trim();
  if (/^\|/.test(text) || /^[-*_=]{3,}$/.test(text)) return "";
  text = text
    .replace(/^#{1,6}\s+/, "")
    .replace(/^>\s?/, "")
    .replace(/^(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, "")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(ANGLE_LINK_RE, "a link")
    .replace(LINK_SCHEME_RE, "a link")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(^|[\s(])[*_]([^*_\s][^*_]*?)[*_](?=[\s).,!?:;]|$)/g, "$1$2")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/[*#`|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /[\p{L}\p{N}]/u.test(text) ? text : "";
}

export class SpeechChunker {
  #position = 0;
  #fence = false;

  push(text: string, final = false): string[] {
    const out: string[] = [];
    const emit = (raw: string) => {
      const s = speakable(raw);
      if (s) out.push(s);
    };
    while (this.#position < text.length) {
      const position = this.#position;
      const newline = text.indexOf("\n", position);
      const complete = newline !== -1;
      const lineEnd = complete ? newline : text.length;
      if (position === 0 || text[position - 1] === "\n") {
        const line = text.slice(position, lineEnd).trim();
        if (line.startsWith("```") || line.startsWith("~~~")) {
          if (!complete && !final) break;
          this.#fence = !this.#fence;
          this.#position = complete ? newline + 1 : text.length;
          continue;
        }
      }
      if (this.#fence) {
        if (!complete && !final) break;
        this.#position = complete ? newline + 1 : text.length;
        continue;
      }
      const end = this.#sentenceEnd(text, position, lineEnd);
      if (end !== undefined) {
        emit(text.slice(position, end));
        this.#position = end;
        while (this.#position < lineEnd && /\s/.test(text[this.#position]!)) this.#position++;
        continue;
      }
      if (complete) {
        emit(text.slice(position, newline));
        this.#position = newline + 1;
        continue;
      }
      if (final) {
        emit(text.slice(position));
        this.#position = text.length;
      }
      break;
    }
    return out;
  }

  #sentenceEnd(text: string, start: number, lineEnd: number): number | undefined {
    const line = text.slice(start, lineEnd);
    SENTENCE_END.lastIndex = 0;
    for (let match = SENTENCE_END.exec(line); match; match = SENTENCE_END.exec(line)) {
      const end = match.index + match[0].length;
      const before = line.slice(0, end);
      if ((before.match(/`/g)?.length ?? 0) % 2 === 1 || ABBREVIATION.test(before)) continue;
      if (start === 0 || text[start - 1] === "\n") {
        if (/^\s*\d+[.)]$/.test(before)) continue;
      }
      return start + end;
    }
    return undefined;
  }
}

const STOP_PHRASES = new Set([
  "stop",
  "stop it",
  "stop stop",
  "be quiet",
  "quiet",
  "shut up",
  "cancel",
  "never mind",
  "nevermind",
]);

export function isStopCommand(text: string): boolean {
  const normalized = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (
    STOP_PHRASES.has(normalized) ||
    /^(?:ok(?:ay)?|please|hey) stop$/.test(normalized) ||
    /^stop please$/.test(normalized)
  );
}

// ---- Echo cancellation policy ----

export type AudioOutput = { readonly kind: string; readonly deviceId: string; readonly label: string };
const WORN_RE = /head ?phones?|ear ?phones?|headset|ear ?buds?|airpods|in-ear|kopfh[oö]rer/i;

export function echoCancellationFor(devices: readonly AudioOutput[]): boolean {
  const outputs = devices.filter((d) => d.kind === "audiooutput");
  const used = outputs.find((d) => d.deviceId === "default") ?? outputs[0];
  return !(used && WORN_RE.test(used.label));
}

// ---- Stateful 16 kHz PCM16 resampler & Barge-In Detector ----

export type BargeInPhase = "inactive" | "listening" | "hearing" | "thinking" | "tool" | "speaking" | "error";

export const MARGIN = 3.5;
export const MIN_LEVEL = 0.003;
export const MAX_LEVEL = 0.018;
const FLOOR_FALL_S = 0.3;
const FLOOR_RISE_S = 8;
const RESIDUAL_RATIO_THRESHOLD = 0.42;
const CONSECUTIVE_CANDIDATES = 4;

export const speechLevel = (floor: number): number => Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, floor * MARGIN));

export class Pcm16kResampler {
  #rest = new Float32Array(0);
  #offset = 0;
  #rate = 0;

  push(input: Float32Array, rate: number): Int16Array {
    if (rate !== this.#rate) {
      this.reset();
      this.#rate = rate;
    }
    const ratio = rate / 16000;
    const samples = new Float32Array(this.#rest.length + input.length);
    samples.set(this.#rest);
    samples.set(input, this.#rest.length);
    const length = Math.max(0, Math.floor((samples.length - this.#offset) / ratio));
    const output = new Int16Array(length);
    for (let i = 0; i < length; i++) {
      const start = Math.floor(this.#offset + i * ratio);
      const end = Math.min(samples.length, Math.max(start + 1, Math.floor(this.#offset + (i + 1) * ratio)));
      let sum = 0;
      for (let at = start; at < end; at++) sum += samples[at] ?? 0;
      const s = Math.max(-1, Math.min(1, sum / (end - start)));
      output[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    const consumed = this.#offset + length * ratio;
    const whole = Math.min(samples.length, Math.floor(consumed));
    this.#offset = consumed - whole;
    this.#rest = samples.slice(whole);
    return output;
  }

  reset(): void {
    this.#rest = new Float32Array(0);
    this.#offset = 0;
  }
}

export class BargeInDetector {
  #floor = MIN_LEVEL / MARGIN;
  #consecutive = 0;
  #streaming = false;
  #preroll: Int16Array[] = [];
  #prerollSamples = 0;
  #playbackRing = new Float32Array(48000 * 2);
  #playbackSamples = 0;
  #playbackRate = 0;
  readonly #resampler = new Pcm16kResampler();
  readonly #onTrigger: () => void;
  readonly #onAudio: (pcm: Int16Array) => void;

  constructor(deps: { onTrigger: () => void; onAudio: (pcm: Int16Array) => void }) {
    this.#onTrigger = deps.onTrigger;
    this.#onAudio = deps.onAudio;
  }

  handlePlaybackAudio(samples: Float32Array, sampleRate: number): void {
    if (sampleRate !== this.#playbackRate) {
      this.#playbackRate = sampleRate;
      this.#playbackRing = new Float32Array(Math.max(sampleRate * 2, 32000));
      this.#playbackSamples = 0;
    }
    const len = this.#playbackRing.length;
    for (let i = 0; i < samples.length; i++) {
      this.#playbackRing[(this.#playbackSamples + i) % len] = samples[i] ?? 0;
    }
    this.#playbackSamples += samples.length;
  }

  resetStreaming(): void {
    this.#streaming = false;
    this.#consecutive = 0;
  }

  reset(): void {
    this.resetStreaming();
    this.#preroll = [];
    this.#prerollSamples = 0;
    this.#resampler.reset();
  }

  processMicFrame(input: Float32Array, sampleRate: number, phase: BargeInPhase): number {
    const rms = this.#micRms(input);
    const level = Math.min(1, rms * 14);
    const pcm = this.#resampler.push(input, sampleRate);
    if (phase === "listening" || phase === "hearing" || this.#streaming) {
      if (phase !== "speaking") this.#updateFloor(rms, input.length / Math.max(1, sampleRate));
      if (pcm.length > 0) this.#onAudio(pcm);
      return level;
    }
    // Agent is speaking: buffer ~1s of pre-roll and look for unexplained human energy.
    if (pcm.length > 0) {
      this.#preroll.push(pcm);
      this.#prerollSamples += pcm.length;
      while (this.#prerollSamples > 16000 && this.#preroll.length > 1) {
        const dropped = this.#preroll.shift()!;
        this.#prerollSamples -= dropped.length;
      }
    }
    const needed = speechLevel(this.#floor);
    const residual = rms >= needed ? this.#bargeResidualRatio(input, sampleRate) : 0;
    if (rms >= needed && residual >= RESIDUAL_RATIO_THRESHOLD) {
      this.#consecutive += 1;
      if (this.#consecutive >= CONSECUTIVE_CANDIDATES) {
        this.#streaming = true;
        this.#consecutive = 0;
        this.#onTrigger();
        for (const chunk of this.#preroll.splice(0)) {
          if (chunk.length > 0) this.#onAudio(chunk);
        }
        this.#prerollSamples = 0;
      }
    } else {
      this.#consecutive = 0;
    }
    return level;
  }

  #updateFloor(rms: number, seconds: number): void {
    const tau = rms < this.#floor ? FLOOR_FALL_S : FLOOR_RISE_S;
    this.#floor += (rms - this.#floor) * (1 - Math.exp(-seconds / tau));
  }

  #micRms(input: Float32Array): number {
    let e = 0;
    for (let i = 0; i < input.length; i++) e += input[i]! * input[i]!;
    return Math.sqrt(e / Math.max(1, input.length));
  }

  #bargeResidualRatio(input: Float32Array, sampleRate: number): number {
    if (this.#playbackRate !== sampleRate || this.#playbackSamples < input.length) return 1;
    let micEnergy = 0;
    for (let i = 0; i < input.length; i++) micEnergy += input[i]! * input[i]!;
    micEnergy /= Math.max(1, input.length);
    if (micEnergy < 1e-7) return 0;
    let bestCorr = 0;
    let bestRatio = 1;
    const ringLen = this.#playbackRing.length;
    for (let delayMs = 20; delayMs <= 420; delayMs += 10) {
      const delaySamples = Math.round((delayMs / 1000) * sampleRate);
      const start = this.#playbackSamples - delaySamples - input.length;
      let refEnergy = 0;
      let dot = 0;
      for (let i = 0; i < input.length; i++) {
        const idx = start + i;
        const ref = idx >= 0 && idx < this.#playbackSamples ? this.#playbackRing[idx % ringLen] ?? 0 : 0;
        refEnergy += ref * ref;
        dot += (input[i] ?? 0) * ref;
      }
      refEnergy /= Math.max(1, input.length);
      dot /= Math.max(1, input.length);
      if (refEnergy < 1e-7) continue;
      const corr = Math.abs(dot) / Math.sqrt(refEnergy * micEnergy);
      const explained = (dot * dot) / refEnergy;
      const ratio = Math.max(0, micEnergy - explained) / micEnergy;
      if (corr > bestCorr) {
        bestCorr = corr;
        bestRatio = ratio;
      }
    }
    return bestRatio;
  }
}

// ---- Interruption & Echo Filter ----

export const CANDIDATE_START_MS = 1500;
export const ECHO_TAIL_MS = 3000;
const ECHO_SHARE = 0.7;

const FILLERS = new Set([
  "uh", "uhm", "um", "umm", "hm", "hmm", "mm", "mmm", "mhm",
  "mm-hmm", "uh-huh", "ah", "oh", "eh", "er", "erm", "huh", "ha",
]);

const wordsOf = (text: string): string[] =>
  (text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).filter((w) => !FILLERS.has(w));

export function meaningful(text: string): boolean {
  return wordsOf(text).some((w) => w.length > 1 || /\p{N}/u.test(w));
}

const stem = (word: string): string => word.replace(/['’]s$/, "").replace(/(?<=\p{L}{3})s$/u, "");

export function isEcho(text: string, said: readonly string[]): boolean {
  const words = wordsOf(text).map(stem);
  if (words.length < 3) return false;
  const known = new Set(said.flatMap(wordsOf).map(stem));
  const matched = new Set<number>();
  for (const [index, word] of words.entries()) {
    if (known.has(word)) matched.add(index);
    const next = words[index + 1];
    if (next !== undefined && known.has(stem(`${word}${next}`))) {
      matched.add(index);
      matched.add(index + 1);
    }
  }
  return matched.size >= Math.ceil(words.length * ECHO_SHARE);
}

type Utterance = { candidate: boolean; cut: boolean; stopped: boolean; overlapped: boolean };

export interface InterruptionDeps {
  state: () => {
    busy: boolean;
    speaking: boolean;
    echoing?: boolean;
    said: () => readonly string[];
  };
  cutSpeech: () => void;
  stopRun: () => void;
  dropStream: () => void;
  now?: () => number;
}

export class Interruption {
  readonly #deps: InterruptionDeps;
  #candidate: { at: number } | undefined;
  readonly #utterances: Utterance[] = [];
  readonly #held: string[] = [];
  #heldStopped = false;

  constructor(deps: InterruptionDeps) {
    this.#deps = deps;
  }

  get pending(): boolean {
    return this.#candidate !== undefined;
  }

  trigger(): void {
    if (this.#candidate) return;
    this.#candidate = { at: this.#now() };
  }

  speechStart(): void {
    const st = this.#deps.state();
    this.#utterances.push({
      candidate: this.#candidate !== undefined,
      cut: false,
      stopped: false,
      overlapped: st.speaking || st.echoing === true,
    });
    this.#candidate = undefined;
  }

  tick(): void {
    const c = this.#candidate;
    if (!c || this.#now() - c.at < CANDIDATE_START_MS) return;
    this.#candidate = undefined;
    if (this.#utterances.length === 0) this.#deps.dropStream();
  }

  interim(text: string): void {
    const cur = this.#utterances.at(-1);
    if (!cur) return;
    const st = this.#deps.state();
    cur.overlapped ||= st.speaking || st.echoing === true;
    this.#consider(text, cur);
  }

  final(text: string): { text: string | undefined; stopped: boolean } {
    const u = this.#utterances.shift() ?? { candidate: false, cut: false, stopped: false, overlapped: false };
    const words = meaningful(text) && (u.cut || u.stopped || !this.#isEcho(text, u));
    if (words) this.#consider(text, u);
    else if (u.candidate && this.#utterances.length === 0 && !this.#candidate) this.#deps.dropStream();
    if (words) {
      this.#held.push(text);
      this.#heldStopped ||= u.stopped;
    }
    if (this.#utterances.length > 0) return { text: undefined, stopped: false };
    return this.#release();
  }

  reset(): { text: string | undefined; stopped: boolean } {
    this.#candidate = undefined;
    this.#utterances.length = 0;
    return this.#release();
  }

  #release(): { text: string | undefined; stopped: boolean } {
    const text = this.#held.length > 0 ? this.#held.splice(0).join(" ") : undefined;
    const stopped = this.#heldStopped;
    this.#heldStopped = false;
    return { text, stopped };
  }

  #consider(text: string, u: Utterance): void {
    if (!meaningful(text) || (!u.cut && !u.stopped && this.#isEcho(text, u))) return;
    const st = this.#deps.state();
    const cut = st.speaking && !u.cut;
    const stop = st.busy && !u.stopped && !this.#heldStopped;
    if (!cut && !stop) return;
    u.cut ||= cut;
    u.stopped ||= stop;
    if (cut) this.#deps.cutSpeech();
    if (stop) this.#deps.stopRun();
  }

  #isEcho(text: string, u: Utterance): boolean {
    const st = this.#deps.state();
    const near = st.speaking || st.echoing === true || u.candidate || u.overlapped;
    return near && isEcho(text, st.said());
  }

  #now(): number {
    return this.#deps.now?.() ?? Date.now();
  }
}

// ---- Web Audio 5-Stage Voice Playback (iOS Safari Safe) ----

const PCM_INITIAL_PREBUFFER_S = 0.4;
const PCM_SCHEDULE_LEAD_S = 0.02;
const PCM_REBUFFER_S = 0.15;
const PCM_REBUFFER_STEP_S = 0.1;
const PCM_REBUFFER_MAX_S = 0.5;
const WATCHDOG_SLACK_MS = 2000;

export interface PlaybackDeps {
  setMicInputBlockedUntil: (time: number) => void;
  onSpeakingChange: (speaking: boolean) => void;
  onPlaybackAudio: (samples: Float32Array, sampleRate: number) => void;
  onLevel: (level: number) => void;
  onStalled: (context: AudioContext) => void;
  onContextState: (context: AudioContext) => void;
}

interface ActivePcmStream {
  sampleRate: number;
  nextPlayTime: number | undefined;
  pendingSources: number;
  doneRequested: boolean;
  finishResolve: (() => void) | undefined;
  nodes: AudioNode[];
  cleanup: () => void;
  underruns: number;
  watchdog: ReturnType<typeof setTimeout> | undefined;
}

export class SpeechPlayback {
  readonly #deps: PlaybackDeps;
  #audioContext: AudioContext | undefined;
  #active: ActivePcmStream | undefined;
  #reference: AudioNode | undefined;

  constructor(deps: PlaybackDeps) {
    this.#deps = deps;
  }

  context(): AudioContext {
    if (this.#audioContext) return this.#audioContext;
    const Ctor = (globalThis as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
      || (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext!;
    const ctx = new Ctor();
    this.#audioContext = ctx;
    ctx.onstatechange = () => this.#deps.onContextState(ctx);
    const ref = ctx.createGain();
    const tap = ctx.createScriptProcessor(1024, 1, 1);
    const mute = ctx.createGain();
    mute.gain.value = 0;
    tap.onaudioprocess = (ev) => {
      this.#deps.onPlaybackAudio(ev.inputBuffer.getChannelData(0), ev.inputBuffer.sampleRate);
    };
    ref.connect(tap);
    tap.connect(mute);
    mute.connect(ctx.destination);
    this.#reference = ref;
    this.#deps.onContextState(ctx);
    return ctx;
  }

  /** Must be called inside a user gesture RIGHT AFTER getUserMedia opens (critical for iOS Safari). */
  unlock(): void {
    const ctx = this.context();
    void ctx.resume().catch(() => {});
    try {
      const silence = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = silence;
      src.connect(ctx.destination);
      src.start();
    } catch {}
  }

  get existingContext(): AudioContext | undefined {
    return this.#audioContext;
  }

  get speaking(): boolean {
    return this.#active !== undefined;
  }

  async playWavBase64(b64: string): Promise<void> {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const ctx = this.context();
    await ctx.resume().catch(() => {});
    const decoded = await ctx.decodeAudioData(bytes.buffer.slice(0));
    const src = ctx.createBufferSource();
    src.buffer = decoded;
    src.connect(ctx.destination);
    src.start();
  }

  cancelSpeech(): void {
    this.#clearStream(true);
    this.#deps.onSpeakingChange(false);
    this.#deps.setMicInputBlockedUntil(Date.now() + 500);
  }

  cancelSpeechForBargeIn(): void {
    this.#clearStream(false);
    this.#deps.onSpeakingChange(false);
    this.#deps.setMicInputBlockedUntil(0);
  }

  startPcmStream(sampleRate: number): void {
    this.#clearStream(true);
    const ctx = this.context();
    void ctx.resume().catch(() => {});
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 150;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 7200;
    const presence = ctx.createBiquadFilter();
    presence.type = "peaking";
    presence.frequency.value = 2600;
    presence.Q.value = 0.9;
    presence.gain.value = 3.5;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -24;
    comp.knee.value = 18;
    comp.ratio.value = 3;
    comp.attack.value = 0.006;
    comp.release.value = 0.12;
    const out = ctx.createGain();
    out.gain.value = 0.98;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.55;
    hp.connect(lp);
    lp.connect(presence);
    presence.connect(comp);
    comp.connect(out);
    out.connect(ctx.destination);
    if (this.#reference) out.connect(this.#reference);
    out.connect(analyser);

    this.#active = {
      sampleRate,
      nextPlayTime: undefined,
      pendingSources: 0,
      doneRequested: false,
      finishResolve: undefined,
      nodes: [hp, lp, presence, comp, out, analyser],
      cleanup: this.#startLevelLoop(analyser),
      underruns: 0,
      watchdog: undefined,
    };
    this.#deps.onSpeakingChange(true);
    this.#deps.setMicInputBlockedUntil(0);
  }

  pushPcmAudio(pcm: Uint8Array, sampleRate?: number): void {
    const stream = this.#active;
    const ctx = this.#audioContext;
    if (!stream || !ctx || pcm.byteLength < 2) return;
    const view = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
    const count = Math.floor(pcm.byteLength / 2);
    const buf = ctx.createBuffer(1, count, sampleRate ?? stream.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < count; i++) ch[i] = view.getInt16(i * 2, true) / 32768;

    stream.doneRequested = false;
    if (stream.nextPlayTime === undefined) {
      stream.nextPlayTime = ctx.currentTime + PCM_INITIAL_PREBUFFER_S;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(stream.nodes[0] ?? ctx.destination);
    stream.pendingSources += 1;
    src.onended = () => {
      try { src.disconnect(); } catch {}
      stream.pendingSources -= 1;
      this.#maybeFinish(stream);
    };
    const underrunMs = (ctx.currentTime + PCM_SCHEDULE_LEAD_S - stream.nextPlayTime) * 1000;
    let startAt = stream.nextPlayTime;
    if (underrunMs > 0) {
      stream.underruns += 1;
      const rebuffer = Math.min(PCM_REBUFFER_MAX_S, PCM_REBUFFER_S + (stream.underruns - 1) * PCM_REBUFFER_STEP_S);
      startAt = ctx.currentTime + rebuffer;
    }
    src.start(startAt);
    stream.nextPlayTime = startAt + buf.duration;
    this.#armWatchdog(stream, ctx);
  }

  finishPcmStream(): void {
    const stream = this.#active;
    if (!stream) return;
    stream.doneRequested = true;
    this.#maybeFinish(stream);
  }

  close(): void {
    this.#clearStream(true);
    this.#reference = undefined;
    if (this.#audioContext) this.#audioContext.onstatechange = null;
    void this.#audioContext?.close().catch(() => {});
    this.#audioContext = undefined;
  }

  #startLevelLoop(analyser: AnalyserNode): () => void {
    const data = new Uint8Array(analyser.fftSize);
    let smoothed = 0;
    let raf = 0;
    let stopped = false;
    const tick = () => {
      if (stopped) return;
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        const c = (data[i]! - 128) / 128;
        sum += c * c;
      }
      const amp = Math.min(1, Math.sqrt(sum / data.length) * 3.4);
      smoothed = smoothed * 0.55 + amp * 0.45;
      this.#deps.onLevel(smoothed);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      this.#deps.onLevel(0);
    };
  }

  #clearStream(resolveFinished: boolean): void {
    const s = this.#active;
    this.#active = undefined;
    if (!s) return;
    clearTimeout(s.watchdog);
    s.cleanup();
    for (const n of s.nodes) {
      try { n.disconnect(); } catch {}
    }
    if (resolveFinished) s.finishResolve?.();
  }

  #maybeFinish(s: ActivePcmStream): void {
    if (this.#active !== s || !s.doneRequested || s.pendingSources > 0) return;
    this.#clearStream(true);
    this.#deps.onSpeakingChange(false);
    this.#deps.setMicInputBlockedUntil(Date.now() + 500);
  }

  #armWatchdog(s: ActivePcmStream, ctx: AudioContext): void {
    clearTimeout(s.watchdog);
    const remMs = Math.max(0, ((s.nextPlayTime ?? ctx.currentTime) - ctx.currentTime) * 1000);
    s.watchdog = setTimeout(() => {
      if (this.#active !== s || s.pendingSources === 0) return;
      this.#clearStream(true);
      this.#deps.onSpeakingChange(false);
      this.#deps.setMicInputBlockedUntil(Date.now() + 500);
      if (ctx.state !== "running") this.#deps.onStalled(ctx);
    }, remMs + WATCHDOG_SLACK_MS);
  }
}
