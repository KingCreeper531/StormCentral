#!/usr/bin/env node
/**
 * Asks the two outside services the search is compared with for searches.json and positions.json: one request at a
 * time with a pause between them, and nothing twice (every answer is kept in the folder given).
 *
 *   node today.mjs <folder for the answers>
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const dir = process.argv[2];
if (!dir) throw new Error("usage: node today.mjs <folder>");
mkdirSync(dir, { recursive: true });
const PAUSE_MS = 700;

async function ask(file, list, url) {
  const at = path.join(dir, file);
  const kept = existsSync(at) ? JSON.parse(readFileSync(at, "utf8")) : {};
  for (const item of list) {
    const u = url(item);
    if (kept[u]) continue;
    const begun = performance.now();
    const res = await fetch(u, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
    const text = await res.text();
    if (!res.ok) throw new Error(`${res.status} ${text.slice(0, 200)}`);
    kept[u] = { ms: Math.round(performance.now() - begun), answer: JSON.parse(text) };
    writeFileSync(at, JSON.stringify(kept));
    await new Promise((r) => setTimeout(r, PAUSE_MS));
  }
  console.log(file, Object.keys(kept).length);
}
const read = (f) => JSON.parse(readFileSync(path.join(import.meta.dirname, f), "utf8"));

export const searchUrl = (q) => `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q.trim())}&count=8&language=en&format=json`;
export const positionUrl = (p) => `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${p.lat}&longitude=${p.lon}&localityLanguage=en`;
if (process.argv[1] === import.meta.filename) {
  await ask("searches.json", read("searches.json"), (s) => searchUrl(s.q));
  await ask("positions.json", read("positions.json"), positionUrl);
}
