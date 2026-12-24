#!/usr/bin/env node
/** Runs one of the TypeScript files here, bundled with what it takes from src: node scripts/place-search/run.mjs build <folder> */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { build } from "esbuild";

const [name, ...rest] = process.argv.slice(2);
const dir = mkdtempSync(path.join(tmpdir(), "place-search-"));
try {
  const out = path.join(dir, `${name}.mjs`);
  await build({ entryPoints: [path.join(import.meta.dirname, `${name}.ts`)], bundle: true, platform: "node", format: "esm", target: "node22", outfile: out, logLevel: "warning", external: ["next", "next/*"], alias: { "server-only": path.join(import.meta.dirname, "../../node_modules/server-only/empty.js") }, define: { "import.meta.dirname": JSON.stringify(import.meta.dirname) } });
  process.exitCode = spawnSync(process.execPath, ["--max-old-space-size=8192", ...(process.env.PROF ? ["--cpu-prof", "--cpu-prof-dir=" + process.env.PROF] : []), out, ...rest], { stdio: "inherit" }).status ?? 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
