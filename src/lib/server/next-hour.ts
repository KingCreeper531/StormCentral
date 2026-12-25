import "server-only";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { NEXT_HOUR_FILE, readNextHourList, type NextHourList } from "@/lib/next-hour/next-hour";

/** Where research/next-hour/country.py puts the chance for the next hour. Not there: this server doesn't have it, and the app says so. */
const FOLDER = process.env.NEXT_HOUR_DIR || "/var/lib/stormcentral/next-hour";

/** The newest one's time and file, or null when there's none. */
export function nextHourList(): NextHourList | null {
  try {
    return readNextHourList(JSON.parse(readFileSync(/* turbopackIgnore: true */ `${FOLDER}/latest.json`, "utf8")));
  } catch {
    return null;
  }
}

/** For the health page: the newest scan it has a chance from. Nothing where it isn't installed. */
export const nextHourHealth = () => {
  const newest = new Date(nextHourList()?.time ?? NaN);
  // A number that is no time mustn't take the health page down: an update would count as broken.
  return Number.isNaN(newest.getTime()) ? undefined : { newest: newest.toISOString() };
};

/** A file, gzipped as it is on the disk. Null: no such file, or not a name one can have. */
export async function nextHourFile(file: string): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!NEXT_HOUR_FILE.test(file)) return null;
  try {
    return new Uint8Array(await readFile(/* turbopackIgnore: true */ `${FOLDER}/${file}`));
  } catch {
    return null;
  }
}
