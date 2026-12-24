declare const __SITE__: boolean;

export interface TriggerSpec {
  raw: string;
  kind: "interval" | "daily" | "weekly" | "cron";
  intervalMs?: number;
  hour?: number;
  minute?: number;
  /** 0 = Sunday .. 6 = Saturday, or -1 for weekdays (Mon-Fri). */
  weekday?: number;
  cronExpr?: string;
  paused?: boolean;
  label: string;
  error?: string;
}

const MIN_INTERVAL_MS = 30_000;

/**
 * Parses a human duration string such as `500ms`, `30s`, `15m`, `2h`, `1d`, or plain ms integer.
 * Returns null if invalid or non-positive.
 */
export function parseDurationMs(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const plain = s.match(/^(\d+)$/);
  if (plain) {
    const ms = Number(plain[1]);
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  }
  const m = s.match(/^(\d+(?:\.\d+)?)\s*(ms|s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days)$/i);
  if (!m) return null;
  const n = Number(m[1]);
  const u = m[2]!.toLowerCase();
  const mult =
    u === "ms"
      ? 1
      : u.startsWith("s")
        ? 1000
        : u.startsWith("m")
          ? 60_000
          : u.startsWith("h")
            ? 3_600_000
            : 86_400_000;
  const ms = Math.round(n * mult);
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}

function parseClock(s: string): { hour: number; minute: number } | null {
  const m = s.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = m[2] !== undefined ? Number(m[2]) : 0;
  const ap = m[3]?.toLowerCase();
  if (minute < 0 || minute > 59) return null;
  if (ap) {
    if (hour < 1 || hour > 12) return null;
    if (ap === "pm" && hour !== 12) hour += 12;
    if (ap === "am" && hour === 12) hour = 0;
  } else if (hour < 0 || hour > 23) {
    return null;
  }
  return { hour, minute };
}

function fmtClock(hour: number, minute: number): string {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function parseCronField(field: string, min: number, max: number): Set<number> | null {
  const out = new Set<number>();
  for (const part of field.split(",")) {
    const p = part.trim();
    if (!p) return null;
    const [rangeStr, stepStr] = p.split("/");
    const step = stepStr !== undefined ? Number(stepStr) : 1;
    if (!Number.isInteger(step) || step < 1) return null;
    let start = min;
    let end = max;
    if (rangeStr !== "*") {
      if (rangeStr!.includes("-")) {
        const [a, b] = rangeStr!.split("-").map(Number);
        if (!Number.isInteger(a) || !Number.isInteger(b) || a! < min || b! > max || a! > b!) return null;
        start = a!;
        end = b!;
      } else {
        const v = Number(rangeStr);
        if (!Number.isInteger(v) || v < min || v > max) return null;
        start = v;
        end = stepStr !== undefined ? max : v;
      }
    }
    for (let i = start; i <= end; i += step) out.add(i);
  }
  return out.size > 0 ? out : null;
}

function parseCron5(expr: string): {
  min: Set<number>;
  hour: Set<number>;
  dom: Set<number>;
  month: Set<number>;
  dow: Set<number>;
} | null {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const min = parseCronField(parts[0]!, 0, 59);
  const hour = parseCronField(parts[1]!, 0, 23);
  const dom = parseCronField(parts[2]!, 1, 31);
  const month = parseCronField(parts[3]!, 1, 12);
  const dowRaw = parseCronField(parts[4]!, 0, 7);
  if (!min || !hour || !dom || !month || !dowRaw) return null;
  const dow = new Set<number>();
  for (const d of dowRaw) dow.add(d === 7 ? 0 : d);
  return { min, hour, dom, month, dow };
}

/**
 * Parses `/every ...`, `/trigger ...`, or `/cron ...` first lines into a TriggerSpec.
 */
export function parseTriggerSpec(firstLine: string): TriggerSpec {
  const raw = firstLine.trim();
  const cmdMatch = raw.match(/^\/(every|trigger|cron)(?:\s+([\s\S]*))?$/i);
  const cmd = cmdMatch?.[1]?.toLowerCase() ?? "every";
  let rest = (cmdMatch?.[2] ?? "").trim();

  let paused = false;
  rest = rest.replace(/\[([^\]]+)\]/g, (_m, inner: string) => {
    if (/\bpaused\b/i.test(inner)) paused = true;
    return " ";
  }).replace(/\s+/g, " ").trim();

  if (__SITE__ && !__CLOUD__) {
    return { raw, kind: cmd === "cron" ? "cron" : "interval", paused, label: rest ? `${cmd === "cron" ? "Cron" : "Every"} ${rest}` : "Every (unset)" };
  }

  if (!rest) {
    return { raw, kind: "interval", paused, label: "Every (unset)", error: "Add a schedule, e.g. /every 15m, /every day at 09:00, or /cron 0 9 * * 1-5." };
  }

  // 1. Explicit /cron or 5-field cron expression
  const cronCandidate = rest.replace(/^cron\s+/i, "").trim();
  if (cmd === "cron" || cronCandidate.split(/\s+/).length === 5 && /^[\d*,/-]+$/.test(cronCandidate.split(/\s+/)[0]!)) {
    const parsed = parseCron5(cronCandidate);
    if (!parsed) {
      return { raw, kind: "cron", paused, label: `Cron ${cronCandidate}`, error: `Invalid 5-field cron expression: "${cronCandidate}".` };
    }
    return { raw, kind: "cron", cronExpr: cronCandidate, paused, label: `Cron ${cronCandidate}` };
  }

  // 2. Interval: "15m", "2 hours", "30s", "1 day"
  const iv = rest.match(/^(?:every\s+)?(\d+)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days)\b/i);
  if (iv) {
    const n = Number(iv[1]);
    const unit = iv[2]!.toLowerCase();
    const mult = unit.startsWith("s") ? 1000 : unit.startsWith("m") ? 60_000 : unit.startsWith("h") ? 3_600_000 : 86_400_000;
    const ms = n * mult;
    if (!Number.isFinite(ms) || ms < MIN_INTERVAL_MS) {
      return { raw, kind: "interval", paused, label: `Every ${rest}`, error: "Minimum interval is 30 seconds (e.g. /every 30s or /every 15m)." };
    }
    const shortUnit = unit.startsWith("s") ? "s" : unit.startsWith("m") ? "m" : unit.startsWith("h") ? "h" : "d";
    return { raw, kind: "interval", intervalMs: ms, paused, label: `Every ${n}${shortUnit}` };
  }

  // 3. Daily: "day at 09:00" or "daily at 9am"
  const daily = rest.match(/^(?:every\s+)?(?:day|daily)(?:\s+at)?\s+(\S+(?:\s*[ap]m)?)$/i);
  if (daily) {
    const clk = parseClock(daily[1]!);
    if (!clk) return { raw, kind: "daily", paused, label: `Every ${rest}`, error: `Could not read time "${daily[1]}". Try 09:00 or 9am.` };
    return { raw, kind: "daily", hour: clk.hour, minute: clk.minute, paused, label: `Daily at ${fmtClock(clk.hour, clk.minute)}` };
  }

  // 4. Weekly / weekdays: "mon at 08:30", "weekdays at 09:00"
  const DAY_MAP: Record<string, number> = {
    sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2,
    wed: 3, wednesday: 3, thu: 4, thur: 4, thurs: 4, thursday: 4,
    fri: 5, friday: 5, sat: 6, saturday: 6, weekday: -1, weekdays: -1,
  };
  const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const weekly = rest.match(/^(?:every\s+)?([a-z]+)(?:\s+at)?\s+(\S+(?:\s*[ap]m)?)$/i);
  if (weekly && weekly[1]!.toLowerCase() in DAY_MAP) {
    const dayKey = weekly[1]!.toLowerCase();
    const weekday = DAY_MAP[dayKey]!;
    const clk = parseClock(weekly[2]!);
    if (!clk) return { raw, kind: "weekly", paused, label: `Every ${rest}`, error: `Could not read time "${weekly[2]}". Try 09:00 or 9am.` };
    const dayLabel = weekday === -1 ? "Weekdays" : DAY_NAMES[weekday]!;
    return { raw, kind: "weekly", weekday, hour: clk.hour, minute: clk.minute, paused, label: `${dayLabel} at ${fmtClock(clk.hour, clk.minute)}` };
  }

  return {
    raw,
    kind: "interval",
    paused,
    label: `Every ${rest}`,
    error: `Unrecognized schedule "${rest}". Try /every 15m, /every day at 09:00, /every mon at 08:30, or /cron 0 9 * * 1-5.`,
  };
}

/** Computes the next fire timestamp (epoch ms) strictly after `afterMs`. */
export function nextTriggerAt(
  spec: TriggerSpec,
  afterMs: number,
  opts?: { ignorePaused?: boolean },
): number | null {
  if (__SITE__ && !__CLOUD__) return null;
  if (spec.error) return null;
  if (spec.paused && !opts?.ignorePaused) return null;
  if (spec.kind === "interval" && spec.intervalMs) {
    return afterMs + spec.intervalMs;
  }
  if (spec.kind === "daily" && spec.hour !== undefined && spec.minute !== undefined) {
    const d = new Date(afterMs);
    d.setSeconds(0, 0);
    d.setHours(spec.hour, spec.minute, 0, 0);
    if (d.getTime() <= afterMs) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  if (spec.kind === "weekly" && spec.weekday !== undefined && spec.hour !== undefined && spec.minute !== undefined) {
    const d = new Date(afterMs);
    d.setSeconds(0, 0);
    d.setHours(spec.hour, spec.minute, 0, 0);
    if (d.getTime() <= afterMs) d.setDate(d.getDate() + 1);
    for (let i = 0; i < 8; i++) {
      const dow = d.getDay();
      if (spec.weekday === -1 ? dow >= 1 && dow <= 5 : dow === spec.weekday) {
        return d.getTime();
      }
      d.setDate(d.getDate() + 1);
    }
    return null;
  }
  if (spec.kind === "cron" && spec.cronExpr) {
    const c = parseCron5(spec.cronExpr);
    if (!c) return null;
    const d = new Date(afterMs);
    d.setSeconds(0, 0);
    d.setMinutes(d.getMinutes() + 1);
    // Scan up to 366 days (527,040 minutes)
    const limit = afterMs + 366 * 86_400_000;
    while (d.getTime() <= limit) {
      if (!c.month.has(d.getMonth() + 1)) {
        d.setMonth(d.getMonth() + 1, 1);
        d.setHours(0, 0, 0, 0);
        continue;
      }
      if (!c.dom.has(d.getDate()) || !c.dow.has(d.getDay())) {
        d.setDate(d.getDate() + 1);
        d.setHours(0, 0, 0, 0);
        continue;
      }
      if (!c.hour.has(d.getHours())) {
        d.setHours(d.getHours() + 1, 0, 0, 0);
        continue;
      }
      if (!c.min.has(d.getMinutes())) {
        d.setMinutes(d.getMinutes() + 1, 0, 0);
        continue;
      }
      return d.getTime();
    }
  }
  return null;
}

/**
 * True when a trigger card should fire at `nowMs`, given when it last fired (or was created).
 */
export function isTriggerDue(
  spec: TriggerSpec,
  lastFiredAtIso: string | null | undefined,
  createdAtIso: string | null | undefined,
  nowMs: number,
): boolean {
  if (__SITE__ && !__CLOUD__) return false;
  if (spec.error || spec.paused) return false;
  const baseMs = lastFiredAtIso
    ? Date.parse(lastFiredAtIso)
    : createdAtIso
      ? Date.parse(createdAtIso)
      : NaN;
  if (!Number.isFinite(baseMs)) return false;
  const next = nextTriggerAt(spec, baseMs);
  return next !== null && next <= nowMs;
}
