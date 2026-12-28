import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  AGENT_AUDIO,
  BargeInDetector,
  HUMAN_AUDIO,
  Interruption,
  Pcm16kResampler,
  SpeechChunker,
  cleanStreamingTextForSpeech,
  echoCancellationFor,
  hasStreamingToolActivity,
  isEcho,
  isStopCommand,
  meaningful,
  parseRoomFrame,
  speakable,
} from "../src/ui/voice-audio.js";
import { buildVoicePrompt } from "../src/engine/voice-prompt.js";
import { SpeechManager } from "../src/cli/speech-process.js";

function makeRoomFrame(kind: number, id: string, pcm: Uint8Array): Uint8Array {
  const idBytes = Buffer.from(id, "utf8");
  const headerLen = 2 + idBytes.length + ((2 + idBytes.length) & 1);
  const out = new Uint8Array(headerLen + pcm.length);
  out[0] = kind;
  out[1] = idBytes.length;
  out.set(idBytes, 2);
  out.set(pcm, headerLen);
  return out;
}

describe("voice-audio pure helpers", () => {
  it("strips Tinking progress lines, XML blocks, code fences, and markdown", () => {
    const raw = [
      "▸ Searching field...",
      "✓ Found 3 cards",
      "Here is **the summary** for [your board](https://example.com/a).",
      "```ts",
      "const x = 1;",
      "```",
      "<field-ops>{\"put\":[]}</field-ops>",
      "<tinks>hidden</tinks>",
      "It looks ready to ship!",
    ].join("\n");
    assert.equal(hasStreamingToolActivity(raw), true);
    const cleaned = cleanStreamingTextForSpeech(raw);
    assert.ok(cleaned.includes("Here is **the summary** for [your board](https://example.com/a)."));
    assert.ok(cleaned.includes("It looks ready to ship!"));
    assert.ok(!cleaned.includes("Searching field"));
    assert.ok(!cleaned.includes("field-ops"));
    assert.ok(!cleaned.includes("hidden"));
    assert.ok(speakable(cleaned).includes("Here is the summary for your board."));
  });

  it("streams sentences incrementally via SpeechChunker without duplicating on flush", () => {
    const chunker = new SpeechChunker();
    const s1 = chunker.push("Hello there! This is a streaming reply that keeps going", false);
    assert.deepEqual(s1, ["Hello there!"]);
    const s2 = chunker.push(
      "Hello there! This is a streaming reply that keeps going. Second sentence arrives cleanly! And a tail",
      false,
    );
    assert.deepEqual(s2, [
      "This is a streaming reply that keeps going.",
      "Second sentence arrives cleanly!",
    ]);
    const s3 = chunker.push(
      "Hello there! This is a streaming reply that keeps going. Second sentence arrives cleanly! And a tail.",
      true,
    );
    assert.deepEqual(s3, ["And a tail."]);
    assert.deepEqual(chunker.push("anything", true), []);
  });

  it("detects stop commands, echo overlap, meaningful text, and headphones", () => {
    assert.equal(isStopCommand("Stop."), true);
    assert.equal(isStopCommand("cancel"), true);
    assert.equal(isStopCommand("please stop talking about cats"), false);

    assert.equal(isEcho("the quick brown fox jumps over", ["The quick brown fox jumps over the lazy dog."]), true);
    assert.equal(isEcho("actually switch to dark mode please", ["The quick brown fox jumps over the lazy dog."]), false);

    assert.equal(meaningful("um"), false);
    assert.equal(meaningful("check the build"), true);
    assert.equal(speakable("### **Hello** `world`"), "Hello world");

    assert.equal(echoCancellationFor([{ kind: "audiooutput", label: "AirPods Pro" }]), false);
    assert.equal(echoCancellationFor([{ kind: "audiooutput", label: "MacBook Pro Speakers" }]), true);
  });

  it("handles Interruption echo filtering vs real barge-in", () => {
    let muted = 0;
    let stopped = 0;
    let speaking = true;
    const inter = new Interruption({
      state: () => ({
        busy: true,
        speaking,
        echoing: speaking,
        said: () => ["The build finished cleanly and tests passed."],
      }),
      cutSpeech: () => {
        muted++;
        speaking = false;
      },
      stopRun: () => {
        stopped++;
      },
      dropStream: () => {},
    });
    inter.speechStart();
    // Echo interim should not mute or stop
    inter.interim("the build finished cleanly");
    assert.equal(muted, 0);
    assert.equal(stopped, 0);
    // Real user speech mutes and stops immediately
    inter.interim("wait can you check the mobile layout");
    assert.equal(muted, 1);
    assert.equal(stopped, 1);
    const fin = inter.final("wait can you check the mobile layout");
    assert.equal(fin.text, "wait can you check the mobile layout");
    assert.equal(fin.stopped, true);
  });

  it("resamples 48 kHz audio down to 16 kHz PCM16 and parses room frames", () => {
    const resampler = new Pcm16kResampler();
    const input = new Float32Array(480);
    for (let i = 0; i < input.length; i++) input[i] = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.5;
    const pcm = resampler.push(input, 48000);
    assert.ok(pcm.length >= 158 && pcm.length <= 162);

    const pcmBytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
    const aFrame = makeRoomFrame(AGENT_AUDIO, "turn_1-0", pcmBytes);
    const aParsed = parseRoomFrame(aFrame);
    assert.ok(aParsed);
    assert.equal(aParsed.kind, AGENT_AUDIO);
    assert.equal(aParsed.id, "turn_1-0");
    assert.equal(aParsed.pcm.length, pcmBytes.length);

    const hFrame = makeRoomFrame(HUMAN_AUDIO, "u1", pcmBytes.slice(0, 16));
    const hParsed = parseRoomFrame(hFrame);
    assert.ok(hParsed);
    assert.equal(hParsed.kind, HUMAN_AUDIO);
    assert.equal(hParsed.id, "u1");
    assert.equal(hParsed.pcm.length, 16);
  });

  it("streams mic frames through BargeInDetector while listening", () => {
    const sent: Int16Array[] = [];
    const detector = new BargeInDetector({
      onTrigger: () => {},
      onAudio: (pcm) => sent.push(pcm),
    });
    const samples = new Float32Array(480).fill(0.1);
    const lvl = detector.processMicFrame(samples, 48000, "listening");
    assert.ok(lvl > 0);
    assert.equal(sent.length, 1);
    assert.ok(sent[0]!.length >= 158 && sent[0]!.length <= 162);
  });

  it("builds a concise spoken-style voice prompt", () => {
    const prompt = buildVoicePrompt("es");
    assert.ok(prompt.includes("live voice"));
    assert.ok(prompt.includes("Reply in Spanish."));
  });
});

describe("SpeechManager lifecycle with mock pi-speech binary", () => {
  it("handles consent, download, ready, sample synthesis, room WS relay, voice state, and model removal", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tinking-voice-test-"));
    const mockBin = path.join(tmp, "mock-pi-speech.mjs");
    const mockScript = `#!${process.execPath}
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const portIdx = args.indexOf("--port");
const port = portIdx >= 0 ? Number(args[portIdx + 1]) : 0;
const modelDir = process.env.PI_SPEECH_MODEL_DIR || ${JSON.stringify(path.join(tmp, "models"))};
fs.mkdirSync(modelDir, { recursive: true });
let downloaded = fs.existsSync(path.join(modelDir, "ready.marker"));

function wsFrame(opcode, payload) {
  const len = payload.length;
  let header;
  if (len < 126) header = Buffer.from([0x80 | opcode, len]);
  else {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  }
  return Buffer.concat([header, payload]);
}

const server = http.createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
    return;
  }
  if (req.url === "/models") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      state: downloaded ? "ready" : "missing",
      percent: downloaded ? 100 : 0,
      bytes: downloaded ? 1000 : 0,
      total: 1000,
    }));
    return;
  }
  if (req.url === "/models/download" && req.method === "POST") {
    fs.writeFileSync(path.join(modelDir, "ready.marker"), "ok");
    downloaded = true;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ state: "ready", percent: 100 }));
    return;
  }
  if (req.url === "/voices") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      default: { voice: "supertonic-M1", language: "en" },
      engines: [{
        sampleRate: 24000,
        defaultLanguage: "en",
        voices: [{ id: "supertonic-M1", name: "M1" }, { id: "supertonic-F1", name: "F1" }],
        languages: [{ id: "en", name: "English" }],
      }],
    }));
    return;
  }
  if (req.url === "/speak" && req.method === "POST") {
    res.writeHead(200, { "content-type": "audio/wav" });
    res.end(Buffer.from("RIFF0000WAVEfmt "));
    return;
  }
  res.writeHead(404);
  res.end();
});

server.on("upgrade", (req, socket) => {
  const key = req.headers["sec-websocket-key"];
  const accept = crypto.createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  socket.write(
    "HTTP/1.1 101 Switching Protocols\\r\\n" +
    "Upgrade: websocket\\r\\n" +
    "Connection: Upgrade\\r\\n" +
    "Sec-WebSocket-Accept: " + accept + "\\r\\n\\r\\n"
  );
  socket.write(wsFrame(1, Buffer.from(JSON.stringify({ type: "welcome" }))));
  let buf = Buffer.alloc(0);
  socket.on("data", (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const opcode = buf[0] & 0x0f;
      const masked = (buf[1] & 0x80) !== 0;
      let len = buf[1] & 0x7f;
      let off = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2);
        off = 4;
      }
      const need = off + (masked ? 4 : 0) + len;
      if (buf.length < need) return;
      let payload = buf.subarray(off + (masked ? 4 : 0), need);
      if (masked) {
        const mask = buf.subarray(off, off + 4);
        const out = Buffer.alloc(len);
        for (let i = 0; i < len; i++) out[i] = payload[i] ^ mask[i & 3];
        payload = out;
      }
      buf = buf.subarray(need);
      if (opcode === 1) {
        const msg = JSON.parse(payload.toString("utf8"));
        if (msg.type === "speak") {
          socket.write(wsFrame(1, Buffer.from(JSON.stringify({ type: "tts_start", id: msg.id, sampleRate: 24000 }))));
          const idBuf = Buffer.from(msg.id, "utf8");
          const pad = (2 + idBuf.length) & 1;
          socket.write(wsFrame(2, Buffer.concat([Buffer.from([0x01, idBuf.length]), idBuf, Buffer.alloc(pad + 8)])));
          socket.write(wsFrame(1, Buffer.from(JSON.stringify({ type: "tts_done", id: msg.id }))));
        }
      } else if (opcode === 2) {
        socket.write(wsFrame(1, Buffer.from(JSON.stringify({ type: "final", text: "hello voice" }))));
      } else if (opcode === 8) {
        socket.end();
      }
    }
  });
});

server.listen(port, "127.0.0.1", () => {
  const addr = server.address();
  console.log(JSON.stringify({ listening: typeof addr === "object" && addr ? addr.port : port }));
});
`;
    fs.writeFileSync(mockBin, mockScript, { mode: 0o755 });
    const prevEnv = process.env.TINKING_SPEECH_BIN;
    process.env.TINKING_SPEECH_BIN = mockBin;
    const mgr = new SpeechManager(tmp);
    try {
      const s0 = mgr.status();
      assert.equal(s0.phase, "unasked");
      assert.equal(s0.supported, true);

      const readyPromise = new Promise<ReturnType<typeof mgr.status>>((resolve, reject) => {
        const unsub = mgr.onStatus((st) => {
          if (st.phase === "ready") { unsub(); resolve(st); }
          else if (st.phase === "failed") { unsub(); reject(new Error(st.problem || "speech failed")); }
        });
      });
      await mgr.accept();
      const s1 = await readyPromise;
      assert.equal(s1.phase, "ready");
      assert.equal(s1.defaultVoice, "supertonic-M1");
      assert.equal(s1.voices?.length, 2);

      const wav = await mgr.synthesizeSample({ voice: "supertonic-M1", language: "en", speed: 1.0 });
      assert.equal(wav.toString("utf8", 0, 4), "RIFF");

      const conv = "chat:demo:card_1";
      assert.equal(mgr.getVoiceState(conv), null);
      const events: string[] = [];
      const bins: number[] = [];
      let resolveWelcome!: () => void;
      const welcomePromise = new Promise<void>((r) => { resolveWelcome = r; });
      let resolveDone!: () => void;
      const donePromise = new Promise<void>((r) => { resolveDone = r; });

      const upstream = mgr.openRoomUpstream({
        roomId: "p2-tink-testroom1",
        conv,
        userId: "tink",
        userName: "tink",
        onText: (t) => {
          events.push(t);
          if (t.includes('"welcome"')) resolveWelcome();
          if (t.includes('"tts_done"')) resolveDone();
        },
        onBinary: (b) => {
          bins.push(b[0]!);
        },
        onClose: () => {},
      });
      assert.ok(mgr.getVoiceState(conv));
      await welcomePromise;
      upstream.sendText(JSON.stringify({ type: "config", language: "fr" }));
      assert.equal(mgr.getVoiceState(conv)?.language, "fr");
      upstream.sendBinary(new Uint8Array([0x10, 0x00, 0x20, 0x00]));
      upstream.sendText(JSON.stringify({ type: "speak", id: "t1-0", text: "Hello!" }));
      await donePromise;
      assert.ok(events.some((e) => e.includes('"welcome"')));
      assert.ok(events.some((e) => e.includes('"final"') && e.includes("hello voice")));
      assert.ok(events.some((e) => e.includes('"tts_start"')));
      assert.deepEqual(bins, [AGENT_AUDIO]);
      upstream.close();
      await new Promise((r) => setTimeout(r, 40));
      assert.equal(mgr.getVoiceState(conv), null);

      await mgr.removeModels();
      const s2 = mgr.status();
      assert.equal(s2.phase, "unasked");
    } finally {
      await mgr.stop();
      if (prevEnv === undefined) delete process.env.TINKING_SPEECH_BIN;
      else process.env.TINKING_SPEECH_BIN = prevEnv;
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
