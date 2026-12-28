#!/usr/bin/env node
/**
 * Builds the background runner (alert checks and the widget while the app is closed): one self-contained script, which
 * Capacitor copies from out/ into the APK's assets. scripts/runner-engine/check.sh loads what came out as a phone does.
 *
 *   node scripts/build-runner.mjs <file>
 */
import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import path from "node:path";

/**
 * The plugin's engine (QuickJS 2025-04-26) looks ahead for arrow functions. Meeting a pattern with a letter like ’ or • there
 * ("}/•/"), it leaves an error behind that nobody threw, and the plugin takes that for the whole script's: no check of the
 * runner's ran. One that is caught clears it.
 */
export const CLEARS = "try{throw 0}catch(e){}\n";

export function buildRunner(file) {
  // Where our own forecast is (lib/own-forecast): the runner has no process.env, so the build puts it in.
  // Without an address it stays off there: "the app's own server" means nothing to it.
  const OWN_FORECAST = ["NEXT_PUBLIC_OWN_FORECAST", "NEXT_PUBLIC_OWN_FORECAST_FOR"].map((k) => `--define:process.env.${k}=${JSON.stringify((process.env.NEXT_PUBLIC_OWN_FORECAST && process.env[k]) || "")}`);
  const args = ["--no-install", "esbuild", "src/native/runner/background.ts", "--bundle", "--format=iife", "--target=es2019", "--platform=neutral", "--main-fields=module,main", ...OWN_FORECAST, "--minify", `--outfile=${file}`];
  const r = spawnSync("npx", args, { cwd: path.resolve(import.meta.dirname, ".."), stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) process.exit(r.status ?? 1);
  appendFileSync(file, CLEARS);
}

if (process.argv[1] === import.meta.filename) {
  if (!process.argv[2]) throw new Error("usage: node scripts/build-runner.mjs <file>");
  buildRunner(path.resolve(process.argv[2]));
}
