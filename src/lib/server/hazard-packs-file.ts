import "server-only";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { gunzipSync, gzip } from "node:zlib";
import { restoreShapes } from "../feeds/hazards";
import { allPacks, onNewPacks, restorePacks } from "./hazard-packs";

/**
 * The hazard map's packs in a file, so that they outlive a restart. Without it each new version of the app cut them
 * anew, and every open page loaded the whole map again; and the server spent its first moments loading every shape.
 *
 * The file never says what is in effect. It holds packs, which are only shapes and the order they lie in: an alert is
 * listed when the source's own list, asked for anew, names it, and until that list is here the server answers as it
 * would without the file. Whatever is wrong with the file, the server starts with nothing, as before.
 */

/** Goes up when an alert's fields change (hazards.ts: hazard-packs-file.test.ts says so) or the packs are written another way. */
const FORMAT = 1;
const NAME = "hazard-packs.gz";
/** Older ones are of no use: most of what they hold has ended. */
const MAX_AGE_MS = 6 * 3_600_000;
/** A busy night's is a third of a megabyte. */
const MAX_BYTES = 4_000_000;
const MAX_UNPACKED = 40_000_000;
/** New packs come nearly every minute: they're written together. */
const WRITE_AFTER_MS = 20_000;

interface Saved {
  format: number;
  at: number;
  /** By source, base64. */
  packs: Record<string, string[]>;
}

/**
 * Where it lies: beside the releases of the app on our server (vps/app-deploy.sh: `app/releases/<commit>`), which belongs
 * to the app and outlives each of them, or where KEEP_DIR says. Null anywhere else (Vercel, a computer at home).
 */
export function keepDir(cwd = process.cwd(), env: Record<string, string | undefined> = process.env): string | null {
  if (env.VERCEL) return null;
  if (env.KEEP_DIR) return env.KEEP_DIR;
  const releases = path.dirname(cwd);
  return path.basename(releases) === "releases" ? path.dirname(releases) : null;
}

/** The packs in the file, or null when there's none that can be used. */
export function readPacks(dir: string, now = Date.now()): Record<string, Uint8Array<ArrayBuffer>[]> | null {
  try {
    const file = path.join(dir, NAME);
    if (statSync(file).size > MAX_BYTES) return null;
    const saved = JSON.parse(gunzipSync(readFileSync(file), { maxOutputLength: MAX_UNPACKED }).toString()) as Saved;
    // One from the future: a clock was wrong, then or now, and nobody knows how old it is.
    if (saved.format !== FORMAT || !(now - saved.at <= MAX_AGE_MS) || saved.at > now + 60_000) return null;
    return Object.fromEntries(Object.entries(saved.packs).map(([source, packs]) => [source, packs.map((p) => new Uint8Array(Buffer.from(p, "base64")))]));
  } catch {
    return null; // not there yet, half a file, or something else entirely
  }
}

let told = false;
/** Written beside it and put in its place whole. Two servers at once (one stopping, one starting) each write their own: the later one stays. */
export async function writePacks(dir: string, packs: Record<string, Uint8Array[]>, now = Date.now()): Promise<boolean> {
  const mine = path.join(dir, `${NAME}.${randomUUID()}.new`);
  try {
    const saved: Saved = { format: FORMAT, at: now, packs: Object.fromEntries(Object.entries(packs).map(([source, list]) => [source, list.map((p) => Buffer.from(p).toString("base64"))])) };
    const bytes = await promisify(gzip)(JSON.stringify(saved));
    if (bytes.length > MAX_BYTES) throw new Error(`${bytes.length} bytes are more than the ${MAX_BYTES} it may have`);
    await writeFile(mine, bytes, { mode: 0o600 });
    await rename(mine, path.join(dir, NAME));
    return true;
  } catch (err) {
    await rm(mine, { force: true }).catch(() => {});
    // A full disk, or a folder that isn't ours. It goes on without, but nobody would notice: said once, not every minute.
    if (!told) console.error(`[packs] can't keep the hazard map's packs in ${dir}, so the next start loads everything anew:`, err instanceof Error ? err.message : err);
    told = true;
    return false;
  }
}

/** Takes the packs from the last run, and keeps the file up from now on. Once, when the server starts (ready.ts). */
export function keepPacks(dir = keepDir()): void {
  if (!dir) return;
  try {
    // What a server that was stopped while writing left behind.
    for (const f of readdirSync(dir)) if (f.startsWith(`${NAME}.`) && f.endsWith(".new") && Date.now() - statSync(path.join(dir, f)).mtimeMs > 600_000) rmSync(path.join(dir, f), { force: true });
  } catch {
    /* no such folder */
  }
  const saved = readPacks(dir);
  try {
    if (saved) restoreShapes(restorePacks(saved).nws ?? []);
  } catch {
    /* a pack that can't be read: nothing of the file is used */
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  let writing = false;
  const later = () => {
    timer ??= setTimeout(async () => {
      timer = undefined;
      if (writing) return later();
      writing = true;
      await writePacks(dir, allPacks());
      writing = false;
    }, WRITE_AFTER_MS);
    timer.unref?.(); // never what keeps the process alive
  };
  onNewPacks(later);
}
