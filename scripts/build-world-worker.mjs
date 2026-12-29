#!/usr/bin/env node
/**
 * Builds src/lib/server/data/world-worker.mjs from src/lib/server/world/worker.ts: what loads and reads other countries'
 * warnings, in a process of its own beside the app. Runs on postinstall, so every build has the one that belongs to its
 * code. Without it the app says that it can't get those warnings, and all else goes on.
 */
import path from "node:path";

let build;
try {
  ({ build } = await import("esbuild"));
} catch {
  console.warn("! esbuild not installed; skipping the reader of other countries' warnings");
  process.exit(0);
}

const root = path.resolve(import.meta.dirname, "..");
await build({
  entryPoints: [path.join(root, "src/lib/server/world/worker.ts")],
  outfile: path.join(root, "src/lib/server/data/world-worker.mjs"),
  bundle: true,
  format: "esm",
  platform: "node",
  target: ["node22"],
  logLevel: "warning",
});
