// In the dist/test/browser/ suites, `node:fs` in a test file is the browser host's files,
// so what a test writes or inspects is what the engine sees.
import { fs } from "../../src/engine/host-browser.js";

type F = typeof fs;
export default fs;
export const existsSync = (...a: Parameters<F["existsSync"]>) => fs.existsSync(...a);
export const mkdirSync = (...a: Parameters<F["mkdirSync"]>) => fs.mkdirSync(...a);
export const mkdtempSync = (...a: Parameters<F["mkdtempSync"]>) => fs.mkdtempSync(...a);
export const readdirSync = (...a: Parameters<F["readdirSync"]>) => fs.readdirSync(...a);
export const readFileSync = (...a: Parameters<F["readFileSync"]>) => fs.readFileSync(...a);
export const writeFileSync = (...a: Parameters<F["writeFileSync"]>) => fs.writeFileSync(...a);
export const statSync = (...a: Parameters<F["statSync"]>) => fs.statSync(...a);
export const unlinkSync = (...a: Parameters<F["unlinkSync"]>) => fs.unlinkSync(...a);
export const renameSync = (...a: Parameters<F["renameSync"]>) => fs.renameSync(...a);
export const rmSync = (...a: Parameters<F["rmSync"]>) => fs.rmSync(...a);
export const realpathSync = (...a: Parameters<F["realpathSync"]>) => fs.realpathSync(...a);
export const constants = fs.constants;
