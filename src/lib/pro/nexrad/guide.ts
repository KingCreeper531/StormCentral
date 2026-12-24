/**
 * The weather service's own velocity of a scan (Level III, unfolded by the
 * radar's computer), as a guide for the folds of the Level II one
 * (`guidedSweep` in dealias.ts). Its file is named after the moment the volume
 * began, so it's asked for straight away, without a list. It's there about 45
 * seconds after that for the lowest tilt and up to 200 for the highest one,
 * and since May 2020.
 */
import { parseLevel3 } from "./level3";
import type { Sweep } from "./sweep";

const BUCKET = "https://unidata-nexrad-level3.s3.amazonaws.com";

/** The tilts that have one: up to which angle, the two letters of its product, and how long after the volume's start it's mostly there (seconds). */
const TILTS = [
  { upTo: 0.7, code: "N0", there: 50 },
  { upTo: 1.1, code: "NA", there: 90 },
  { upTo: 1.6, code: "N1", there: 125 },
  { upTo: 2.1, code: "NB", there: 180 },
  { upTo: 2.8, code: "N2", there: 195 },
  { upTo: 3.8, code: "N3", there: 210 },
] as const;
const SINCE = Date.UTC(2020, 4, 1);
/** The lowest three have the radar's own resolution (G) since early 2022, at one radar after the other. Before, and higher up: one degree wide (U). */
const FINE = { from: Date.UTC(2022, 0, 15), all: Date.UTC(2022, 6, 1) };

/** Where the guide of a tilt may be, the likeliest first; empty when there's none. `volume`: the volume's address, or its first chunk's. */
export function guideUrls(volume: string, { time, elevation }: Pick<Sweep, "time" | "elevation">): string[] {
  const icao = /\/([A-Z]{4})\//.exec(volume)?.[1];
  const tilt = TILTS.find((t) => elevation <= t.upTo);
  if (!icao || !tilt || !(time >= SINCE)) return [];
  const at = new Date(time).toISOString().slice(0, 19).replace(/[-T:]/g, "_");
  const letters = tilt.upTo > 1.6 || time < FINE.from ? ["U"] : time < FINE.all ? ["G", "U"] : ["G"];
  return letters.map((l) => `${BUCKET}/${icao.slice(1)}_${tilt.code}${l}_${at}`);
}

/** When a scan's guide isn't there yet, it's asked for again after so many seconds. */
const AGAIN = [10, 15, 25, 40, 60];
/** Older than this (ms), it's there or it never will be. */
const RECENT = 10 * 60_000;

/** Whether a tilt's guide should be up by now. */
export const guideIsUp = (volume: string, tilt: Pick<Sweep, "time" | "elevation">, now = Date.now()) =>
  guideUrls(volume, tilt).length > 0 && now >= tilt.time + TILTS.find((t) => tilt.elevation <= t.upTo)!.there * 1000;

export interface Web {
  get: (url: string) => Promise<Response>;
  now: () => number;
  wait: (ms: number) => Promise<void>;
}
const WEB: Web = { get: (url) => fetch(url), now: () => Date.now(), wait: (ms) => new Promise((done) => setTimeout(done, ms)) };

/** The guide for a tilt of a volume, waited for when the scan has only just been made; null when there's none. */
export async function loadGuide(volume: string, tilt: Pick<Sweep, "time" | "elevation">, web: Web = WEB): Promise<Sweep | null> {
  const urls = guideUrls(volume, tilt);
  if (!urls.length) return null;
  const recent = web.now() - tilt.time < RECENT;
  const early = tilt.time + TILTS.find((t) => tilt.elevation <= t.upTo)!.there * 1000 - web.now();
  // Never longer than that: the device's clock may be wrong.
  if (recent && early > 0) await web.wait(Math.min(early, 210_000));
  for (const seconds of [...(recent ? AGAIN : []), null]) {
    for (const url of urls) {
      try {
        const res = await web.get(url);
        if (res.ok) return parseLevel3(new Uint8Array(await res.arrayBuffer()));
      } catch {
        // No signal, or a damaged file: the picture stays as it is.
      }
    }
    if (seconds != null) await web.wait(seconds * 1000);
  }
  return null;
}
