#!/usr/bin/env node
/** Runs main.ts, bundled with what it takes from the app: npm run check:sentence */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { build } from "esbuild";

const root = path.join(import.meta.dirname, "../..");
const dir = path.join(root, "node_modules/.cache/sentence-check");
const out = path.join(dir, "main.mjs");
await build({ entryPoints: [path.join(import.meta.dirname, "main.ts")], bundle: true, platform: "node", format: "esm", target: "node22", outfile: out, logLevel: "warning", tsconfig: path.join(root, "tsconfig.json") });
process.exitCode = spawnSync(process.execPath, [out, dir, ...process.argv.slice(2)], { stdio: "inherit" }).status ?? 1;
