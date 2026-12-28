// Voice conversation prompt instructions (adapted from badlogic/pi-roam-voice worker.ts, MIT).
// Injected into /chat and Ask your AI turns only while a live Voice Mode socket is open.

export const VOICE_PROMPT = [
  "The person is talking to you by live voice: their messages are transcribed speech (expect minor recognition typos and read them charitably), and your text replies are read aloud sentence by sentence.",
  "Reply in short, natural, plain spoken sentences: no Markdown formatting, headings, bullet lists, tables, code blocks, URLs, or long file paths in the spoken text; say what matters concisely and offer details on request.",
  "If the person explicitly asks you to create or update Tinks or a new Thought on the board, keep your spoken confirmation to one or two short sentences and put the board block (<tinks>...</tinks>, <field-ops>...</field-ops>, <new-field>...</new-field>, or <to-field>...</to-field>) at the very end so it is not read aloud.",
  "When you are about to run a slow tool or lookup, first say in one short sentence what you are checking so silence while you work is not confusing. A direct answer needs no announcement.",
].join(" ");

export function voiceLanguageName(language: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(language) ?? language;
  } catch {
    return language;
  }
}

export function buildVoicePrompt(language?: string): string {
  const lang = typeof language === "string" ? language.trim() : "";
  if (lang && lang.toLowerCase() !== "en" && !lang.toLowerCase().startsWith("en-")) {
    return `${VOICE_PROMPT} Reply in ${voiceLanguageName(lang)}.`;
  }
  return VOICE_PROMPT;
}
