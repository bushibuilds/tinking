// What the engine needs from the machine it runs on: files, hashing, randomness, the
// process, and child processes. This is the Node host. The site build swaps in
// host-browser.ts (the same names), so one engine runs on a computer and in a page.
import { execFile, spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import dns from "node:dns";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { inflateRawSync } from "node:zlib";

export { createHash, dns, execFile, fs, inflateRawSync, net, path, randomBytes, randomUUID, spawn };
export type { ChildProcess } from "node:child_process";

/** False in the browser: no shell, no AI harness, no files outside the engine's own store. */
export const LOCAL_MACHINE: boolean = true;

export const PID: number = process.pid;
export const env: NodeJS.ProcessEnv = process.env;

export function cwd(): string {
  return process.cwd();
}

export function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // EPERM: the process exists but we may not signal it.
    return (err as NodeJS.ErrnoException)?.code === "EPERM";
  }
}

let sleepBuf: Int32Array | null = null;
export function sleepSync(ms: number): void {
  sleepBuf ??= new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(sleepBuf, 0, 0, ms);
}
