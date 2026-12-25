import "server-only";
import { readFileSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { JOINED_FILE, JOINED_SITE, maxAge, type JoinedList } from "@/lib/radar/joined";
import type { ScoreFile } from "@/lib/radar/own-map-scores";

/**
 * Where the process that makes our own radar map (mosaic/) puts it on our server (vps/setup.sh). Not there: it isn't
 * installed (a copy on Vercel, the desktop app, a server without it), and the app shows NOAA's map as ever.
 */
const FOLDER = process.env.JOINED_RADAR_DIR || "/var/lib/stormcentral/mosaic";
const inFolder = (name: string) => `${FOLDER}/${name}`;

let last: { file: string; list: JoinedList } | null = null;

/**
 * The list of pieces, or null when there's none. The same object until the file changes, so its ETag is worked out
 * once. Read on the spot (a small file, twenty times a minute at most), so the health page has nothing to wait for.
 */
export function joinedList(): JoinedList | null {
  try {
    const file = inFolder("latest.json");
    // Two lists written right after each other can have the same time: each is a file of its own, put in the last one's place.
    const { ino, size, mtimeMs } = statSync(/* turbopackIgnore: true */ file);
    const which = `${ino} ${size} ${mtimeMs}`;
    if (last?.file !== which) last = { file: which, list: JSON.parse(readFileSync(/* turbopackIgnore: true */ file, "utf8")) as JoinedList };
    return last.list;
  } catch {
    return null;
  }
}

/** One piece, gzipped as it is on the disk. Null: no such piece, or not a name one can have. */
export async function joinedPiece(site: string, file: string): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!JOINED_SITE.test(site) || !JOINED_FILE.test(file)) return null;
  try {
    return new Uint8Array(await readFile(/* turbopackIgnore: true */ inFolder(`${site}/${file}`)));
  } catch {
    return null;
  }
}

/** How the map does against the stations (mosaic/score.ts), or null where nothing was scored yet. */
export async function ownMapScores(): Promise<ScoreFile | null> {
  try {
    const file = JSON.parse(await readFile(/* turbopackIgnore: true */ inFolder("scores.json"), "utf8")) as ScoreFile;
    return Array.isArray(file.rows) ? file : null;
  } catch {
    return null;
  }
}

/**
 * For the health page: the newest scan in the map, and how many radars have one that is new enough to be drawn. Nothing
 * where it isn't installed. It can't fail: the update script takes a health page that doesn't answer for a broken version.
 */
export function joinedHealth(): { newest: string | null; radars: number } | undefined {
  const list = joinedList();
  try {
    const newest = Object.values(list!.radars).map((r) => r.scans.at(-1)?.[0] ?? 0);
    const time = Math.max(0, ...newest);
    const now = Date.now();
    const drawn = Object.values(list!.radars).filter((r) => now - (r.scans.at(-1)?.[0] ?? 0) < maxAge(r));
    return { newest: time ? new Date(time).toISOString() : null, radars: drawn.length };
  } catch {
    return undefined;
  }
}
