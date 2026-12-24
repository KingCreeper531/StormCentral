/**
 * The weather service's own velocity of a scan (Level III, unfolded by the
 * radar's computer), as a guide for the folds of the Level II one
 * (`guidedSweep` in dealias.ts). Its file is named after the moment the volume
 * began, so it's asked for straight away, without a list. How soon it's there
 * depends on how the radar scans: for the lowest tilt mostly one to two minutes
 * after that moment, for the highest one three and a half to ten. There are
 * some since May 2020.
 */
import { parseLevel3 } from "./level3";
import type { Sweep } from "./sweep";

const BUCKET = "https://unidata-nexrad-level3.s3.amazonaws.com";

/**
 * The tilts that have one: up to which angle, the two letters of its product, and between how many seconds after the
 * volume's start it comes (fast scan patterns and slow ones; 14 volumes each of 12 radars in December 2026). NZ is
 * for the dozen radars whose lowest tilt is 0.3 or 0.4 degrees.
 */
const TILTS = [
  { upTo: 0.44, code: "NZ", from: 50, to: 300 },
  { upTo: 0.7, code: "N0", from: 50, to: 300 },
  { upTo: 1.1, code: "NA", from: 90, to: 420 },
  { upTo: 1.6, code: "N1", from: 125, to: 540 },
  { upTo: 2.1, code: "NB", from: 180, to: 720 },
  { upTo: 2.8, code: "N2", from: 195, to: 780 },
  { upTo: 3.8, code: "N3", from: 210, to: 780 },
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

/** Waits between one request and the next (seconds), the last one again and again: for a scan whose guide may still come, */
const AGAIN = [10, 15, 25, 40, 60];
/** and so many of them when it couldn't be asked for: no signal, or half a file. */
const TRIES = 3;
/** A request that takes longer (ms) is given up. The file has about 150 kB. */
const PATIENCE = 30_000;

/** Seconds from the volume's start on, of a tilt that has a guide. */
const comes = (elevation: number) => TILTS.find((t) => elevation <= t.upTo)!;

/** Whether a tilt's guide may be up by now. */
export const guideIsUp = (volume: string, tilt: Pick<Sweep, "time" | "elevation">, now = Date.now()) =>
  guideUrls(volume, tilt).length > 0 && now >= tilt.time + comes(tilt.elevation).from * 1000;

export interface Web {
  get: (url: string) => Promise<Response>;
  now: () => number;
  wait: (ms: number) => Promise<void>;
}
const WEB: Web = { get: (url) => fetch(url, { signal: AbortSignal.timeout(PATIENCE) }), now: () => Date.now(), wait: (ms) => new Promise((done) => setTimeout(done, ms)) };

/**
 * The guide for a tilt of a volume, waited for when the scan has only just been made; null when there's none. Fails
 * when that couldn't be found out, so whoever needs it later may ask again.
 */
export async function loadGuide(volume: string, tilt: Pick<Sweep, "time" | "elevation">, web: Web = WEB): Promise<Sweep | null> {
  const urls = guideUrls(volume, tilt);
  if (!urls.length) return null;
  const { from, to } = comes(tilt.elevation);
  // From now, at the most: the device's clock may be wrong.
  const early = Math.min(tilt.time + from * 1000 - web.now(), from * 1000);
  const last = Math.min(tilt.time, web.now()) + to * 1000;
  if (early > 0) await web.wait(early);
  for (let n = 0; ; n++) {
    let failed: unknown;
    for (const url of urls) {
      try {
        const res = await web.get(url);
        if (res.ok) return parseLevel3(new Uint8Array(await res.arrayBuffer()));
        // The bucket says 404 (or 403) for a file that isn't there.
        if (res.status >= 500 || res.status === 429) failed = new Error(`HTTP ${res.status}`);
      } catch (err) {
        failed = err;
      }
    }
    const wait = AGAIN[Math.min(n, AGAIN.length - 1)]! * 1000;
    if (web.now() + wait > last && !(failed && n < TRIES)) {
      if (failed) throw failed;
      return null;
    }
    await web.wait(wait);
  }
}
