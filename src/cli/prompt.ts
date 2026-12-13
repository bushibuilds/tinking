// Asking in the terminal: a line as typed, or a secret that is never shown (no echo, nothing stored).
import * as readline from "node:readline";

/** One line from the terminal, shown as typed. */
export function askLine(question: string, input: NodeJS.ReadStream = process.stdin, output: NodeJS.WriteStream = process.stderr): Promise<string> {
  const rl = readline.createInterface({ input, output, terminal: Boolean(input.isTTY) });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

/**
 * A secret from the terminal: nothing typed is shown. In a terminal it reads key by key (Backspace takes the
 * last character back, Ctrl-C stops); from a pipe it reads one line. The answer is only returned, never kept.
 */
export function askSecret(question: string, input: NodeJS.ReadStream = process.stdin, output: NodeJS.WriteStream = process.stderr): Promise<string> {
  output.write(question);
  if (!input.isTTY) {
    return new Promise((resolve) => {
      let text = "";
      const onData = (c: Buffer) => {
        text += c.toString("utf8");
        const nl = text.indexOf("\n");
        if (nl >= 0) done(text.slice(0, nl).replace(/\r$/, ""));
      };
      const onEnd = () => done(text.replace(/\r?\n$/, ""));
      const done = (v: string) => {
        input.off("data", onData);
        input.off("end", onEnd);
        input.pause();
        output.write("\n");
        resolve(v);
      };
      input.on("data", onData);
      input.on("end", onEnd);
      input.resume();
    });
  }
  return new Promise((resolve, reject) => {
    let secret = "";
    const wasRaw = input.isRaw;
    input.setRawMode(true);
    input.resume();
    const finish = () => {
      input.off("data", onData);
      input.setRawMode(wasRaw);
      input.pause();
      output.write("\n");
    };
    const onData = (c: Buffer) => {
      for (const ch of c.toString("utf8")) {
        if (ch === "\r" || ch === "\n" || ch === "\u0004") {
          finish();
          resolve(secret);
          return;
        }
        if (ch === "\u0003") {
          finish();
          reject(Object.assign(new Error("Stopped."), { code: "STOPPED" }));
          return;
        }
        if (ch === "\u007f" || ch === "\b") secret = [...secret].slice(0, -1).join("");
        else if (ch >= " ") secret += ch;
      }
    };
    input.on("data", onData);
  });
}
