// Text from a Field shown where a person decides on it (the runner's pending list, in a terminal and on
// the local page): every control character and every invisible or direction mark is made visible, so
// what is shown is what would run. Pure; used by src/cli/runner.ts and src/ui/runner.ts.

/** C0 and C1 controls and DEL (a newline is kept: callers show text line by line). */
const CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g;
/** Marks that change how text reads without showing: direction marks and overrides, zero-width marks, BOM. */
const INVISIBLE = /[؜​-‏‪-‮⁠-⁩﻿]/g;

const hex = (c: string, n: number) => c.charCodeAt(0).toString(16).padStart(n, "0");

/** The text with each control as \xNN and each invisible mark as \u{NNNN}. */
export function visibleText(s: string): string {
  return String(s)
    .replace(CONTROL, (c) => `\\x${hex(c, 2)}`)
    .replace(INVISIBLE, (c) => `\\u{${hex(c, 4)}}`);
}

/** True when the text holds a character that would not show as itself (a tab and a newline do not count). */
export function hasHiddenChars(s: string): boolean {
  return /[\u0000-\u0008\u000b-\u001f\u007f-\u009f؜​-‏‪-‮⁠-⁩﻿]/.test(String(s));
}

export const HIDDEN_LINE = "This text has hidden characters (shown here as \\x.. and \\u{..}).";
