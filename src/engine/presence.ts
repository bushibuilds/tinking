import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PRESENCE_TTL_MS } from "../constants.js";
import type { AgentPresence } from "../types.js";

const STALE_PID_CHECK_MS = 30_000;

function sanitizeSessionId(sessionId: string): string {
  const clean = sessionId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
  return clean || "session";
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    // EPERM means process exists but we don't have permission to signal it
    return code === "EPERM";
  }
}

export function touchPresence(
  dataDir: string,
  input: Omit<AgentPresence, "lastSeenAt">,
): AgentPresence {
  const presenceDir = path.join(path.resolve(dataDir), "presence");
  fs.mkdirSync(presenceDir, { recursive: true });

  const record: AgentPresence = {
    ...input,
    lastSeenAt: new Date().toISOString(),
  };

  const safeId = sanitizeSessionId(input.sessionId);
  const filePath = path.join(presenceDir, `${safeId}.json`);
  const tmpPath = `${filePath}.${process.pid}.${randomBytes(3).toString("hex")}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(record, null, 2), "utf8");
  fs.renameSync(tmpPath, filePath);

  return record;
}

const STATUS_ORDER: Record<AgentPresence["status"], number> = {
  working: 0,
  active: 1,
  idle: 2,
};

export function listActivePresence(dataDir: string): AgentPresence[] {
  const presenceDir = path.join(path.resolve(dataDir), "presence");
  if (!fs.existsSync(presenceDir)) return [];

  const now = Date.now();
  const active: AgentPresence[] = [];

  const byHarness = new Map<string, AgentPresence>();

  for (const file of fs.readdirSync(presenceDir)) {
    if (!file.endsWith(".json")) continue;
    const fullPath = path.join(presenceDir, file);
    try {
      const raw = fs.readFileSync(fullPath, "utf8");
      const entry = JSON.parse(raw) as AgentPresence;
      const seenMs = Date.parse(entry.lastSeenAt);
      const age = Number.isNaN(seenMs) ? Infinity : now - seenMs;

      if (age > PRESENCE_TTL_MS) {
        fs.unlinkSync(fullPath);
        continue;
      }

      // One-shot CLI harnesses (e.g. `claude -p`, `codex`) exit between turns;
      // keep them visible within PRESENCE_TTL_MS and mark idle if PID exited.
      if (
        age > STALE_PID_CHECK_MS &&
        typeof entry.pid === "number" &&
        !isPidAlive(entry.pid)
      ) {
        entry.status = "idle";
      }

      const key = `${entry.harness}:${entry.name}`;
      const prev = byHarness.get(key);
      if (!prev || Date.parse(entry.lastSeenAt) > Date.parse(prev.lastSeenAt)) {
        byHarness.set(key, entry);
      }
    } catch {
      // Ignore malformed or concurrently removed presence files
    }
  }

  active.push(...byHarness.values());

  active.sort((a, b) => {
    const rankDiff =
      (STATUS_ORDER[a.status] ?? 2) - (STATUS_ORDER[b.status] ?? 2);
    if (rankDiff !== 0) return rankDiff;
    return Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt);
  });

  return active;
}
