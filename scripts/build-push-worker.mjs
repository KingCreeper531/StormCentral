#!/usr/bin/env node
/**
 * Builds public/sw-push.js from src/lib/push/worker.ts: the part of the service worker that shows warnings our server
 * sends (public/sw.js loads it). Runs on postinstall, so every build has the one that belongs to its code. While
 * changing it: `npm run push-worker`.
 */
import path from "node:path";

let build;
try {
  ({ build } = await import("esbuild"));
} catch {
  console.warn("! esbuild not installed; skipping the push part of the service worker");
  process.exit(0);
}

const root = path.resolve(import.meta.dirname, "..");
await build({
  entryPoints: [path.join(root, "src/lib/push/worker.ts")],
  outfile: path.join(root, "public/sw-push.js"),
  bundle: true,
  format: "iife",
  platform: "browser",
  // What Safari on iOS 16.4 can read, the first that has web push.
  target: ["safari16.4", "chrome109", "firefox115"],
  minify: true,
  define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_BUILD_TARGET": '"web"' },
  logLevel: "warning",
});
