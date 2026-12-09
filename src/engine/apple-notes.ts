import { execFile, LOCAL_MACHINE } from "./host.js";
import {
  htmlToAppleNoteMarkdown,
  type AppleNoteFull,
  type AppleNoteSummary,
  type AppleNotesListResult,
} from "./apple-notes-format.js";

export * from "./apple-notes-format.js";

function runJxa(script: string, args: string[], timeoutMs = 9000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "/usr/bin/osascript",
      ["-l", "JavaScript", "-e", script, "--", ...args],
      { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          const msg = (stderr || err.message || "osascript failed").toString().trim();
          reject(new Error(msg));
          return;
        }
        resolve((stdout || "").toString().trim());
      },
    );
  });
}

const JXA_LIST_NOTES = `
function run(argv) {
  var q = (argv[0] || "").toLowerCase().trim();
  var lim = Math.max(1, Math.min(120, parseInt(argv[1] || "40", 10) || 40));
  var app = Application("Notes");
  var ids = [], names = [], dates = [];
  try {
    ids = app.notes.id();
    names = app.notes.name();
    dates = app.notes.modificationDate();
  } catch (e) {
    return JSON.stringify({ notes: [] });
  }
  var items = [];
  for (var i = 0; i < ids.length; i++) {
    var nm = String(names[i] || "Untitled Note");
    if (q && nm.toLowerCase().indexOf(q) === -1) continue;
    var dt = dates[i];
    var ts = dt && dt.getTime ? dt.getTime() : 0;
    items.push({ id: String(ids[i]), title: nm, ts: ts, modifiedAt: ts ? new Date(ts).toISOString() : "" });
  }
  items.sort(function(a, b) { return b.ts - a.ts; });
  var sliced = items.slice(0, lim).map(function(x) {
    return { id: x.id, title: x.title, modifiedAt: x.modifiedAt };
  });
  return JSON.stringify({ notes: sliced });
}
`;

const JXA_GET_NOTE = `
function run(argv) {
  var target = String(argv[0] || "").trim();
  if (!target) return JSON.stringify({ note: null });
  var app = Application("Notes");
  var note = null;
  if (target.indexOf("x-coredata://") === 0) {
    try { note = app.notes.byId(target); note.name(); } catch (e) { note = null; }
  }
  if (!note) {
    var q = target.toLowerCase();
    var ids = [], names = [];
    try { ids = app.notes.id(); names = app.notes.name(); } catch (e) {}
    var exactIdx = -1, partIdx = -1;
    for (var i = 0; i < names.length; i++) {
      var nm = String(names[i] || "").toLowerCase();
      if (nm === q) { exactIdx = i; break; }
      if (partIdx === -1 && nm.indexOf(q) !== -1) partIdx = i;
    }
    var pick = exactIdx !== -1 ? exactIdx : partIdx;
    if (pick !== -1 && ids[pick]) {
      try { note = app.notes.byId(ids[pick]); } catch (e) { note = null; }
    }
  }
  if (!note) return JSON.stringify({ note: null });
  var folder = "";
  try { folder = String(note.container().name() || ""); } catch (e) {}
  var dt = null;
  try { dt = note.modificationDate(); } catch (e) {}
  var iso = dt && dt.getTime ? new Date(dt.getTime()).toISOString() : "";
  return JSON.stringify({
    note: {
      id: String(note.id() || ""),
      title: String(note.name() || "Apple Note"),
      folder: folder,
      modifiedAt: iso,
      bodyHtml: String(note.body() || "")
    }
  });
}
`;

export async function listMacAppleNotes(query = "", limit = 40): Promise<AppleNotesListResult> {
  if (__SITE__) {
    return { supported: false, notes: [] };
  }
  if (!LOCAL_MACHINE || typeof process === "undefined" || process.platform !== "darwin") {
    return {
      supported: false,
      notes: [],
      error: "Direct Apple Notes sync runs on macOS. You can still paste any Apple Note or iCloud Note link below.",
    };
  }
  try {
    const raw = await runJxa(JXA_LIST_NOTES, [query, String(limit)]);
    const parsed = JSON.parse(raw || "{}") as { notes?: AppleNoteSummary[] };
    return {
      supported: true,
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isPerm = /-1743|not authorized|permission|assistive|automation/i.test(msg);
    return {
      supported: true,
      notes: [],
      error: isPerm
        ? "macOS blocked Notes access. Allow your terminal/app under System Settings → Privacy & Security → Automation → Notes, or paste your note below."
        : `Could not read Apple Notes (${msg.slice(0, 140)}). You can also paste directly from Apple Notes below.`,
    };
  }
}

export async function getMacAppleNote(idOrQuery: string): Promise<AppleNoteFull | null> {
  if (__SITE__) {
    return null;
  }
  if (!LOCAL_MACHINE || typeof process === "undefined" || process.platform !== "darwin") {
    return null;
  }
  const clean = (idOrQuery || "").trim();
  if (!clean) return null;
  const raw = await runJxa(JXA_GET_NOTE, [clean], 10_000);
  const parsed = JSON.parse(raw || "{}") as {
    note?: { id: string; title: string; folder?: string; modifiedAt?: string; bodyHtml: string } | null;
  };
  if (!parsed.note) return null;
  const converted = htmlToAppleNoteMarkdown(parsed.note.bodyHtml, parsed.note.title);
  return {
    id: parsed.note.id,
    title: converted.title || parsed.note.title,
    folder: parsed.note.folder || undefined,
    modifiedAt: parsed.note.modifiedAt || undefined,
    markdown: converted.markdown,
  };
}
