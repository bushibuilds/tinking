// Local pi-speech supervisor for Tinking (ported from badlogic/pi-roam-voice own-process.ts + executables.ts, MIT).
// Runs `pi-speech` (Silero VAD 6.3 + Parakeet TDT 0.6B v3 STT + Supertonic 3 TTS) on 127.0.0.1 with a fresh random
// bearer token per launch, tied to this process's stdin (`--with-parent`), downloading the SHA-256-verified executable
// and ~1.1 GB models only after the person accepts the model licenses.

import { type ChildProcess, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import * as fs from "node:fs";
import * as fsp from "node:fs/promises";
import * as path from "node:path";
import { createInterface } from "node:readline";

const START_MS = 30_000;
const ANSWER_MS = 10_000;
const STOP_MS = 3_000;
const FETCH_MS = 10 * 60_000;
const POLL_MS = 1_000;
const FIRST_RETRY_MS = 1_000;
const LAST_RETRY_MS = 60_000;
const STEADY_MS = 60_000;
const ALL_BYTES = 1_130_000_000;

/** Filtered environment passed to pi-speech: never Tinking's own tokens or secrets. */
const PASSED_ENV =
  /^(SystemRoot|windir|TEMP|TMP|TMPDIR|HOME|USERPROFILE|LOCALAPPDATA|https?_proxy|no_proxy|all_proxy|VOICE_\w+|PI_SPEECH_\w+)$/i;

/** Release commit in badlogic/pi-roam-voice holding the verified v0.2.0 pi-speech binaries. */
const RELEASE_COMMIT = "528bc0edfc2f59181224c3976e2149689a624104";

export interface SpeechDownloadSpec {
  readonly url: string;
  readonly size: number;
  readonly sha256: string;
}

const PINNED_BINARIES: Readonly<Record<string, Omit<SpeechDownloadSpec, "url">>> = {
  "pi-speech-darwin-arm64": {
    size: 5_247_520,
    sha256: "74b76deab37b8144e058fdeac2f3c0d4088d5a81a1b843e7ee05f8658fcbeaf3",
  },
  "pi-speech-darwin-x64": {
    size: 5_649_344,
    sha256: "42b932b269301e540fd4b324c54265a5ee6c5a632e4d939b41e26fc0f0647480",
  },
  "pi-speech-linux-arm64": {
    size: 5_379_536,
    sha256: "6c3f47b2f9faaf23b97d2e3728584dd264298d4d5747456c1c23720108fc9f30",
  },
  "pi-speech-linux-x64": {
    size: 6_113_256,
    sha256: "8f564fcf2f401bce6719d6d41fbcc6d463c518d79bfba6803264ad5d2e57cbfd",
  },
  "pi-speech-windows-arm64.exe": {
    size: 5_718_528,
    sha256: "5b9f9a9c8c0506c61b5864a38eccfb22b2c2d464c8e1b1bfa904d239d936177e",
  },
  "pi-speech-windows-x64.exe": {
    size: 6_457_856,
    sha256: "1c7adb445f56168467bfe8304900a56eacf7942e08e79b4cf06f583fa91537ef",
  },
};

export function speechExecutableName(
  platform: string = process.platform,
  arch: string = process.arch,
): string | undefined {
  const system = ({ linux: "linux", darwin: "darwin", win32: "windows" } as Record<string, string | undefined>)[platform];
  if (!system || (arch !== "x64" && arch !== "arm64")) return undefined;
  return `pi-speech-${system}-${arch}${platform === "win32" ? ".exe" : ""}`;
}

export function speechDownloadSpec(name: string): SpeechDownloadSpec | undefined {
  const info = Object.prototype.hasOwnProperty.call(PINNED_BINARIES, name) ? PINNED_BINARIES[name] : undefined;
  if (!info) return undefined;
  return {
    url: `https://raw.githubusercontent.com/badlogic/pi-roam-voice/${RELEASE_COMMIT}/bin/${name}`,
    ...info,
  };
}

export type SpeechPhase = "unasked" | "starting" | "downloading" | "ready" | "failed";

export interface SpeechVoiceItem {
  id: string;
  name: string;
}

export interface SpeechVoicesCatalog {
  voices: SpeechVoiceItem[];
  languages: SpeechVoiceItem[];
  defaultVoice: string;
  defaultLanguage: string;
  sampleRate: number;
}

export interface SpeechStatus {
  supported: boolean;
  phase: SpeechPhase;
  done: number;
  total: number;
  percent: number;
  problem: string | null;
  voices: SpeechVoiceItem[];
  languages: SpeechVoiceItem[];
  defaultVoice: string;
  defaultLanguage: string;
}

export interface ActiveVoiceState {
  active: boolean;
  language?: string;
}

export interface RoomUpstreamHandle {
  sendText(json: string): void;
  sendBinary(buf: Uint8Array): void;
  close(code?: number, reason?: string): void;
}

interface NodeWebSocketLike {
  readyState: number;
  binaryType: string;
  send(data: string | Uint8Array | ArrayBuffer): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: "open" | "message" | "close" | "error", fn: (ev: any) => void): void;
}

const sha256Hex = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

async function downloadVerifiedBinary(
  spec: SpeechDownloadSpec,
  binDir: string,
  onProgress: (done: number) => void,
  signal?: AbortSignal,
): Promise<string> {
  const exe = spec.url.endsWith(".exe");
  const name = `pi-speech-${spec.sha256.slice(0, 16)}${exe ? ".exe" : ""}`;
  const target = path.join(binDir, name);
  await fsp.mkdir(binDir, { recursive: true });
  const existing = await fsp.readFile(target).catch(() => undefined);
  if (existing && existing.byteLength === spec.size && sha256Hex(existing) === spec.sha256) {
    try { await fsp.chmod(target, 0o755); } catch {}
    return target;
  }

  const timeout = AbortSignal.timeout(FETCH_MS);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const res = await fetch(spec.url, { signal: combined });
  if (!res.ok || !res.body) throw new Error(`Could not download pi-speech (HTTP ${res.status})`);
  const chunks: Uint8Array[] = [];
  let done = 0;
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    done += chunk.byteLength;
    if (done > spec.size) throw new Error("Downloaded speech binary exceeded expected size.");
    chunks.push(chunk);
    onProgress(done);
  }
  const bytes = Buffer.concat(chunks);
  if (bytes.byteLength !== spec.size) {
    throw new Error(`Speech binary size mismatch (${bytes.byteLength} vs ${spec.size}).`);
  }
  const digest = sha256Hex(bytes);
  if (digest !== spec.sha256) {
    throw new Error("Speech binary SHA-256 verification failed.");
  }
  const part = path.join(binDir, `${name}.${randomBytes(4).toString("hex")}.part`);
  try {
    await fsp.writeFile(part, bytes, { mode: 0o755 });
    await fsp.rename(part, target);
  } finally {
    await fsp.rm(part, { force: true }).catch(() => {});
  }
  // Clean up older pinned binaries in binDir.
  for (const other of await fsp.readdir(binDir).catch(() => [] as string[])) {
    if (other !== name) await fsp.rm(path.join(binDir, other), { force: true }).catch(() => {});
  }
  return target;
}

function readListeningPort(child: ChildProcess): Promise<number> {
  return new Promise((resolve, reject) => {
    if (!child.stdout) return reject(new Error("pi-speech stdout unavailable"));
    const rl = createInterface({ input: child.stdout });
    const onLine = (line: string) => {
      rl.close();
      try {
        const parsed = JSON.parse(line) as { listening?: unknown };
        if (typeof parsed.listening === "number" && parsed.listening > 0) {
          resolve(parsed.listening);
          return;
        }
      } catch {}
      reject(new Error(`Unexpected pi-speech startup output: ${line.slice(0, 160)}`));
    };
    rl.once("line", onLine);
  });
}

export class SpeechManager {
  readonly dataDir: string;
  readonly voiceDir: string;
  readonly binDir: string;
  readonly modelsDir: string;
  readonly consentPath: string;
  readonly #log: (msg: string) => void;
  readonly #listeners = new Set<(status: SpeechStatus) => void>();
  readonly #activeConvs = new Map<string, { count: number; language?: string }>();

  #wanted = false;
  #loopRunning = false;
  #child: ChildProcess | undefined;
  #address: { url: string; token: string } | undefined;
  #fetchAbort: AbortController | undefined;
  #wakeTimer: NodeJS.Timeout | undefined;
  #wakeResolve: (() => void) | undefined;
  #removing = false;

  #phase: SpeechPhase = "unasked";
  #done = 0;
  #total = ALL_BYTES;
  #problem: string | null = null;
  #catalog: SpeechVoicesCatalog = {
    voices: [],
    languages: [],
    defaultVoice: "supertonic-M1",
    defaultLanguage: "en",
    sampleRate: 24_000,
  };

  constructor(dataDir: string, log: (msg: string) => void = () => {}) {
    this.dataDir = path.resolve(dataDir);
    this.voiceDir = path.join(this.dataDir, "voice");
    this.binDir = path.join(this.voiceDir, "bin");
    this.modelsDir = path.join(this.voiceDir, "models");
    this.consentPath = path.join(this.voiceDir, "consent.json");
    this.#log = log;
    if (this.hasConsent() && this.isSupported()) {
      this.#wanted = true;
      void this.#ensureLoop();
    }
  }

  isSupported(): boolean {
    return Boolean(process.env.TINKING_SPEECH_BIN || speechExecutableName());
  }

  hasConsent(): boolean {
    return fs.existsSync(this.consentPath);
  }

  status(): SpeechStatus {
    const total = this.#total > 0 ? this.#total : ALL_BYTES;
    const percent =
      this.#phase === "ready"
        ? 100
        : this.#phase === "unasked"
          ? 0
          : Math.max(0, Math.min(99, Math.round((this.#done / total) * 100)));
    return {
      supported: this.isSupported(),
      phase: this.#phase,
      done: this.#done,
      total,
      percent,
      problem: this.#problem,
      voices: this.#catalog.voices,
      languages: this.#catalog.languages,
      defaultVoice: this.#catalog.defaultVoice,
      defaultLanguage: this.#catalog.defaultLanguage,
    };
  }

  onStatus(fn: (status: SpeechStatus) => void): () => void {
    this.#listeners.add(fn);
    return () => {
      this.#listeners.delete(fn);
    };
  }

  #emit(phase: SpeechPhase, extra?: { done?: number; total?: number; problem?: string | null }): void {
    this.#phase = phase;
    if (extra?.done !== undefined) this.#done = extra.done;
    if (extra?.total !== undefined && extra.total > 0) this.#total = extra.total;
    if (extra?.problem !== undefined) this.#problem = extra.problem;
    else if (phase === "ready" || phase === "unasked" || phase === "starting") this.#problem = null;
    const snap = this.status();
    for (const fn of this.#listeners) {
      try { fn(snap); } catch {}
    }
  }

  /** Called after the user explicitly accepts the Supertonic 3 / Parakeet model licenses. */
  async accept(): Promise<SpeechStatus> {
    if (!this.isSupported()) {
      throw new Error(`Voice speech server is not available for ${process.platform} ${process.arch}.`);
    }
    await fsp.mkdir(this.voiceDir, { recursive: true, mode: 0o700 });
    await fsp.writeFile(
      this.consentPath,
      JSON.stringify({ acceptedAt: new Date().toISOString() }, null, 2),
      { mode: 0o600 },
    );
    this.#wanted = true;
    this.#wake();
    void this.#ensureLoop();
    return this.status();
  }

  /** Stops pi-speech, deletes downloaded models and license consent, resetting to "unasked". */
  async removeModels(): Promise<SpeechStatus> {
    this.#removing = true;
    this.#wanted = false;
    this.#wake();
    try {
      await this.#stopChild();
      await fsp.rm(this.modelsDir, { recursive: true, force: true }).catch(() => {});
      await fsp.rm(this.consentPath, { force: true }).catch(() => {});
      this.#catalog = { ...this.#catalog, voices: [], languages: [] };
      this.#emit("unasked", { done: 0, total: ALL_BYTES, problem: null });
    } finally {
      this.#removing = false;
    }
    return this.status();
  }

  async stop(): Promise<void> {
    this.#wanted = false;
    this.#wake();
    await this.#stopChild();
  }

  getVoiceState(conv: string): ActiveVoiceState | null {
    const entry = this.#activeConvs.get(conv);
    if (!entry || entry.count <= 0) return null;
    return { active: true, ...(entry.language ? { language: entry.language } : {}) };
  }

  async synthesizeSample(opts: { voice?: string; language?: string; speed?: number; text?: string } = {}): Promise<Buffer> {
    const addr = this.#address;
    if (!addr || this.#phase !== "ready") {
      throw new Error("Voice service is not ready yet.");
    }
    const res = await fetch(`${addr.url}/speak`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${addr.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        text: (opts.text || "Hello! Ready to think through your ideas together.").slice(0, 400),
        ...(opts.voice ? { voice: opts.voice } : {}),
        ...(opts.language ? { language: opts.language } : {}),
        ...(typeof opts.speed === "number" && Number.isFinite(opts.speed) ? { speed: opts.speed } : {}),
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(errText.slice(0, 160) || `Sample failed (HTTP ${res.status})`);
    }
    return Buffer.from(await res.arrayBuffer());
  }

  openRoomUpstream(opts: {
    roomId: string;
    conv: string;
    userId: string;
    userName: string;
    onText: (json: string) => void;
    onBinary: (buf: Uint8Array) => void;
    onClose: (code: number, reason: string) => void;
  }): RoomUpstreamHandle {
    const addr = this.#address;
    if (!addr || this.#phase !== "ready") {
      throw new Error("Voice service is not ready yet.");
    }
    const safeRoom = /^p2-[A-Za-z0-9_-]{3,160}$/.test(opts.roomId)
      ? opts.roomId
      : `p2-tink-${createHash("sha256").update(opts.roomId).digest("hex").slice(0, 32)}`;
    const safeUser = opts.userId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64) || "person";
    const safeName = encodeURIComponent((opts.userName || safeUser).slice(0, 64));

    const prev = this.#activeConvs.get(opts.conv) ?? { count: 0 };
    prev.count += 1;
    this.#activeConvs.set(opts.conv, prev);

    const W = (globalThis as unknown as { WebSocket: new (url: string, init?: unknown) => NodeWebSocketLike }).WebSocket;
    const ws = new W(`${addr.url.replace(/^http/, "ws")}/room`, {
      headers: {
        Authorization: `Bearer ${addr.token}`,
        "X-Room": safeRoom,
        "X-Participant-Id": safeUser,
        "X-Participant-Name": safeName,
        "X-Participant-Role": "owner",
      },
    });
    ws.binaryType = "arraybuffer";

    const earlyText: string[] = [];
    let closed = false;
    const release = (code: number, reason: string) => {
      if (closed) return;
      closed = true;
      const cur = this.#activeConvs.get(opts.conv);
      if (cur) {
        cur.count -= 1;
        if (cur.count <= 0) this.#activeConvs.delete(opts.conv);
      }
      opts.onClose(code, reason);
    };

    ws.addEventListener("open", () => {
      for (const cmd of earlyText.splice(0)) {
        try { ws.send(cmd); } catch {}
      }
    });
    ws.addEventListener("message", (ev: { data: unknown }) => {
      if (typeof ev.data === "string") {
        opts.onText(ev.data);
      } else if (ev.data instanceof ArrayBuffer) {
        opts.onBinary(new Uint8Array(ev.data));
      } else if (ArrayBuffer.isView(ev.data)) {
        opts.onBinary(new Uint8Array(ev.data.buffer, ev.data.byteOffset, ev.data.byteLength));
      }
    });
    ws.addEventListener("close", (ev: { code?: number; reason?: string }) => {
      release(ev.code || 1000, ev.reason || "");
    });
    ws.addEventListener("error", () => {
      release(1011, "Speech server connection error");
    });

    return {
      sendText: (json: string) => {
        try {
          const parsed = JSON.parse(json) as { type?: string; language?: string };
          if (parsed?.type === "config" && typeof parsed.language === "string" && parsed.language) {
            const cur = this.#activeConvs.get(opts.conv);
            if (cur) cur.language = parsed.language;
          }
        } catch {}
        if (ws.readyState === 1) {
          try { ws.send(json); } catch {}
        } else if (ws.readyState === 0 && earlyText.length < 32) {
          earlyText.push(json);
        }
      },
      sendBinary: (buf: Uint8Array) => {
        if (ws.readyState === 1) {
          try { ws.send(buf); } catch {}
        }
      },
      close: (code = 1000, reason = "") => {
        try { ws.close(code, reason); } catch {}
        release(code, reason);
      },
    };
  }

  #wake(): void {
    if (this.#wakeTimer) {
      clearTimeout(this.#wakeTimer);
      this.#wakeTimer = undefined;
    }
    const r = this.#wakeResolve;
    this.#wakeResolve = undefined;
    r?.();
  }

  #pause(ms: number): Promise<void> {
    return new Promise((resolve) => {
      this.#wakeResolve = resolve;
      this.#wakeTimer = setTimeout(() => {
        this.#wakeTimer = undefined;
        this.#wakeResolve = undefined;
        resolve();
      }, ms);
      this.#wakeTimer.unref();
    });
  }

  async #ensureLoop(): Promise<void> {
    if (this.#loopRunning) return;
    this.#loopRunning = true;
    let wait = FIRST_RETRY_MS;
    try {
      while (this.#wanted && !this.#removing) {
        const started = Date.now();
        let problem = "";
        try {
          this.#emit("starting", { problem: null });
          problem = await this.#runOnce();
        } catch (err) {
          problem = err instanceof Error ? err.message : String(err);
        }
        await this.#stopChild();
        if (!this.#wanted || this.#removing) break;
        if (Date.now() - started > STEADY_MS) wait = FIRST_RETRY_MS;
        this.#log(`voice: pi-speech stopped (${problem}); restarting in ${Math.round(wait / 1000)}s`);
        this.#emit("failed", { problem });
        await this.#pause(wait);
        wait = Math.min(wait * 2, LAST_RETRY_MS);
      }
      if (!this.#wanted && !this.#removing && !this.hasConsent()) {
        this.#emit("unasked", { done: 0, total: ALL_BYTES, problem: null });
      }
    } finally {
      this.#loopRunning = false;
    }
  }

  async #resolveExecutable(): Promise<string> {
    const override = process.env.TINKING_SPEECH_BIN?.trim();
    if (override) return override;
    const name = speechExecutableName();
    if (!name) throw new Error(`No pi-speech executable for ${process.platform} ${process.arch}`);
    const spec = speechDownloadSpec(name);
    if (!spec) throw new Error(`No pinned pi-speech download for ${name}`);
    const ac = new AbortController();
    this.#fetchAbort = ac;
    let lastReport = 0;
    try {
      return await downloadVerifiedBinary(
        spec,
        this.binDir,
        (done) => {
          const now = Date.now();
          if (now - lastReport >= POLL_MS) {
            lastReport = now;
            this.#emit("downloading", { done, total: ALL_BYTES });
          }
        },
        ac.signal,
      );
    } finally {
      this.#fetchAbort = undefined;
    }
  }

  async #runOnce(): Promise<string> {
    const binPath = await this.#resolveExecutable();
    if (!this.#wanted) return "stopped";
    await fsp.mkdir(this.modelsDir, { recursive: true, mode: 0o700 });
    const token = randomBytes(32).toString("hex");
    const cleanEnv: Record<string, string> = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (v !== undefined && PASSED_ENV.test(k)) cleanEnv[k] = v;
    }
    const child = spawn(binPath, ["serve", "--with-parent", "--data", this.modelsDir], {
      env: { ...cleanEnv, VOICE_TOKEN: token, HOST: "127.0.0.1", PORT: "0" },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    this.#child = child;
    child.stdin?.on("error", () => {});
    let lastStderr = "";
    if (child.stderr) {
      createInterface({ input: child.stderr }).on("line", (line) => {
        lastStderr = line;
        if (line.trim()) this.#log(`pi-speech: ${line.slice(0, 200)}`);
      });
    }
    const ended = new Promise<string>((resolve) => {
      child.once("error", (err) => resolve(err.message));
      child.once("exit", (code, sig) => resolve(lastStderr || `exit ${code ?? sig ?? "unknown"}`));
    });
    const timeout = new Promise<never>((_, reject) => {
      const t = setTimeout(() => reject(new Error("pi-speech did not start listening in time")), START_MS);
      t.unref();
    });
    const port = await Promise.race([
      ended.then((why) => Promise.reject(new Error(why))),
      readListeningPort(child),
      timeout,
    ]);
    this.#address = { url: `http://127.0.0.1:${port}`, token };
    let over: string | undefined;
    void ended.then((why) => {
      over = why;
      this.#wake();
    });

    await this.#ensureModels(() => over !== undefined);
    return over ?? (await ended);
  }

  async #apiJson<T>(method: string, route: string): Promise<T> {
    const addr = this.#address;
    if (!addr) throw new Error("pi-speech is not running");
    const res = await fetch(`${addr.url}${route}`, {
      method,
      headers: { Authorization: `Bearer ${addr.token}` },
      signal: AbortSignal.timeout(ANSWER_MS),
    });
    if (!res.ok) throw new Error(`pi-speech ${route} returned HTTP ${res.status}`);
    return (await res.json()) as T;
  }

  async #ensureModels(isOver: () => boolean): Promise<void> {
    let asked = false;
    while (this.#wanted && !isOver()) {
      const report = await this.#apiJson<{ state: string; done?: number; total?: number; error?: string | null }>(
        "GET",
        "/models",
      ).catch((err) => {
        if (isOver()) return undefined;
        throw err;
      });
      if (!report) return;
      if (report.state === "ready") {
        await this.#refreshVoices();
        this.#emit("ready", { done: report.total || ALL_BYTES, total: report.total || ALL_BYTES, problem: null });
        return;
      }
      if (report.state === "failed" && asked) {
        this.#emit("failed", {
          done: report.done ?? 0,
          total: report.total ?? ALL_BYTES,
          problem: report.error || "Voice model download failed.",
        });
        await this.#pause(LAST_RETRY_MS);
        asked = false;
        continue;
      }
      this.#emit("downloading", {
        done: report.done ?? 0,
        total: report.total && report.total > 0 ? report.total : ALL_BYTES,
        problem: null,
      });
      if (report.state !== "downloading") {
        await this.#apiJson("POST", "/models/download");
        asked = true;
      }
      await this.#pause(POLL_MS);
    }
  }

  async #refreshVoices(): Promise<void> {
    try {
      const data = await this.#apiJson<{
        engines?: Array<{
          sampleRate?: number;
          voices?: SpeechVoiceItem[];
          languages?: SpeechVoiceItem[];
          defaultLanguage?: string;
        }>;
        default?: { voice?: string; language?: string };
      }>("GET", "/voices");
      const eng = data.engines?.[0];
      this.#catalog = {
        voices: Array.isArray(eng?.voices) ? eng.voices : [],
        languages: Array.isArray(eng?.languages) ? eng.languages : [],
        defaultVoice: data.default?.voice || eng?.voices?.[0]?.id || "supertonic-M1",
        defaultLanguage: data.default?.language || eng?.defaultLanguage || "en",
        sampleRate: typeof eng?.sampleRate === "number" ? eng.sampleRate : 24_000,
      };
    } catch {}
  }

  async #stopChild(): Promise<void> {
    this.#fetchAbort?.abort();
    const child = this.#child;
    this.#child = undefined;
    this.#address = undefined;
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const ended = new Promise<void>((resolve) => child.once("exit", () => resolve()));
    try { child.stdin?.end(); } catch {}
    const killTimer = setTimeout(() => {
      try { child.kill("SIGKILL"); } catch {}
    }, STOP_MS);
    killTimer.unref();
    await ended;
    clearTimeout(killTimer);
  }
}

const managers = new Map<string, SpeechManager>();

export function getSpeechManager(dataDir: string, log?: (msg: string) => void): SpeechManager {
  const key = path.resolve(dataDir);
  let mgr = managers.get(key);
  if (!mgr) {
    mgr = new SpeechManager(key, log);
    managers.set(key, mgr);
  }
  return mgr;
}
