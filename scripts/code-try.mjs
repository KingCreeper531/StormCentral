#!/usr/bin/env node
/**
 * Makes website/code-try.js, the worker behind "Try it" on the website's Stormy page, from src/lib/stormy. After a change there:
 * `npm run code:try`. A test fails when it was forgotten (scripts/code-site.test.ts). It's committed because Cloudflare builds
 * the website without the project's packages.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const WORKER = path.join(root, "website/code-try.js");

export async function worker() {
  const { outputFiles } = await build({ entryPoints: [path.join(root, "src/lib/stormy/try/worker.ts")], bundle: true, format: "iife", minify: true, target: "es2022", charset: "utf8", write: false, logLevel: "warning" });
  return `/* Made by \`npm run code:try\` from src/lib/stormy. Change that, not this. */\n${outputFiles[0].text}`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) writeFileSync(WORKER, await worker());
