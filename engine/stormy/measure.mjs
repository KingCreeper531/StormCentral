/**
 * What machine code brings, on real scans (needs clang, Linux or Mac):
 *
 *   node engine/stormy/measure.mjs SCAN SCAN [...]      volumes of one radar with a storm over 35.4, -97.6, oldest first
 *
 * It prints a table: plain JavaScript, WebAssembly, machine code on one core, and on all of them where a job's parts don't
 * need each other. A line says "same" when WebAssembly and machine code left the same bytes in memory after every call.
 */
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const files = process.argv.slice(2).map((f) => path.resolve(f));
if (files.length < 2) throw new Error("Give at least two scans.");
process.chdir(root);
const out = mkdtempSync(path.join(os.tmpdir(), "stormy-"));
const seconds = process.env.SECONDS_EACH ?? "1";
try {
  await build({ entryPoints: ["engine/stormy/measure.ts", "engine/stormy/native.ts"], bundle: true, platform: "node", format: "esm", outdir: out, outExtension: { ".js": ".mjs" }, alias: { "@": "./src" }, logLevel: "warning" });
  const [js, wasm, native] = ["js", "wasm", "native"].map((e) => {
    console.error(`${e}, after ${Math.round(performance.now() / 1000)} s`);
    execFileSync(process.execPath, [path.join(out, "measure.mjs"), e, out, seconds, ...files], { stdio: "inherit" });
    return JSON.parse(readFileSync(path.join(out, `${e}.json`), "utf8"));
  });
  const { replay } = await import(path.join(out, "native.mjs"));
  const cores = os.availableParallelism();
  const again = (r, threads) => JSON.parse(execFileSync(replay(), [r.file, String(threads), "7", r.code, `st_${r.kernel}`], { encoding: "utf8" }));
  const n = (x) => (x < 10 ? x.toFixed(2) : x < 100 ? x.toFixed(1) : String(Math.round(x)));
  console.log(["program", "job", "JavaScript", "WebAssembly", "native", `replayed on 1 core`, `on ${cores}`, "parts", "bytes"].join(" | "));
  native.forEach((r, i) => {
    const same = r.answer === wasm[i].answer && r.answer === js[i].answer && !r.calls.different.length;
    const [one, all] = [again(r, 1), again(r, cores)];
    if (!same) process.exitCode = 1;
    console.log([r.kernel, r.what, n(js[i].ms), n(wasm[i].ms), n(r.ms), n(one.ms), one.chains > 1 ? n(all.ms) : "can't be split", one.chains, same && !one.wrong && !all.wrong ? `same, ${r.calls.count} calls` : `DIFFERENT: ${[r.answer, wasm[i].answer, js[i].answer].join(" ")}, ${r.calls.different.length} of ${r.calls.count} calls, ${one.wrong} and ${all.wrong} when replayed. ${r.calls.different[0] ?? ""}`].join(" | "));
  });
} finally {
  rmSync(out, { recursive: true, force: true });
}
