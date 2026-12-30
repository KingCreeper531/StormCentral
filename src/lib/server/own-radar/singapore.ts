import "server-only";
import { HttpError } from "@/lib/api/http-error";
import { CLEAR, levelOf, UNSEEN } from "@/lib/radar/own/levels";
import { BLIND, BLIND_FROM_KM, SEES_KM, SG_NEAR, SG_PIXELS, SG_RADAR, SG_SIZE, SG_WIDE, toSingapore } from "@/lib/radar/own/singapore";
import { OWN_BOXES, STEP_MS } from "@/lib/radar/own/tiles";
import { decodePng, type Pixels } from "../png";
import { turn } from "./hdf5";
import type { Get, OwnSource } from "./source";

/** Singapore's radar from data.gov.sg (radar/own/singapore.ts has whose it is, the terms, and what was counted). */

const API = "https://api-open.data.gov.sg/v2/real-time/api/weather-radar-images";
/** Where the pictures themselves lie. An answer that names another place is refused: our server goes nowhere it's told to. */
const PICTURES = /^dgs-backend-app-assets-production\.s3[a-z0-9.-]*\.amazonaws\.com$/;
const RANGES = ["240km", "480km"] as const;
type Range = (typeof RANGES)[number];

const HOUR = 3_600_000;
/** Six questions in ten seconds are allowed. */
const AT_MOST = 5;
const PER_MS = 10_000;
const ASK_MS = 8_000;
/** A page has 25 pictures, two hours. With fewer than this (just after midnight there) the day before is asked for at once. */
const ENOUGH = 14;
/** An address holds for 20 minutes; one this close to its end isn't used. */
const SPARE_MS = 60_000;

interface Page {
  records: { timestamp: string; image: { url: string; urlExpiresAt: string } }[];
  paginationToken: string | null;
}

/** The addresses there are, by range and time. */
let known: Record<Range, Map<number, { url: string; until: number }>> = { "240km": new Map(), "480km": new Map() };
let asked: number[] = [];
/** Older pages were asked for last then. They come behind the first answer, a loop of an hour doesn't need them; not again soon, also when one was missing. */
let dug = -Infinity;
const DIG_MS = 5 * 60_000;

/** For tests. */
export function forgetSingapore() {
  known = { "240km": new Map(), "480km": new Map() };
  asked = [];
  dug = -Infinity;
}

const localTime = (time: number) => new Date(time + 8 * HOUR).toISOString();

async function ask(range: Range, query: string, get: Get): Promise<Page> {
  for (;;) {
    const now = Date.now();
    asked = asked.filter((t) => now - t < PER_MS && t <= now);
    if (asked.length < AT_MOST) break;
    await new Promise((r) => setTimeout(r, PER_MS - (now - asked[0]!) + 50));
  }
  asked.push(Date.now());
  const answer = await get(`${API}/${range}?${query}`, ASK_MS).catch((err: unknown) => {
    // They say so while there's no picture yet of a day: in its first minute, and for as long as the radar is silent then.
    if (err instanceof HttpError && err.status === 404) return null;
    throw err;
  });
  if (!answer) return { records: [], paginationToken: null };
  const said = JSON.parse(new TextDecoder().decode(answer)) as { data?: Partial<Page> | null };
  if (!Array.isArray(said.data?.records)) throw new Error("not a list of pictures");
  const page = { records: said.data.records, paginationToken: said.data.paginationToken ?? null };
  for (const { timestamp, image } of page.records) {
    const time = Date.parse(timestamp);
    const until = Date.parse(image?.urlExpiresAt);
    if (Number.isFinite(time) && Number.isFinite(until) && URL.canParse(image.url)) {
      const { protocol, hostname } = new URL(image.url);
      if (protocol === "https:" && PICTURES.test(hostname)) known[range].set(time, { url: image.url, until });
    }
  }
  return page;
}

/** From the first page of a day there on back to `from`, page by page, and day by day; no further than to what's known already. */
async function dig(range: Range, page: Page, day: string, from: number, get: Get) {
  for (let n = 0; n < 6; n++) {
    // (A day that has none yet: the one before.)
    if (page.records.length) {
      let oldest = Math.min(...page.records.map((r) => Date.parse(r.timestamp)));
      while (known[range].has(oldest - STEP_MS)) oldest -= STEP_MS;
      if (oldest - STEP_MS < from) return;
    } else if (n) return;
    if (page.paginationToken) page = await ask(range, `date=${day}&paginationToken=${encodeURIComponent(page.paginationToken)}`, get);
    else page = await ask(range, `date=${(day = localTime(Date.parse(`${day}T00:00:00+08:00`) - HOUR).slice(0, 10))}`, get);
  }
}

/** The level of a pixel. A color is a step of 1 dB in the rain rate and the ninth 1 mm/h; as reflectivity by Z = 200 R^1.6, as Canada's (canada-colors.ts). */
// prettier-ignore
const COLORS = [0x00ffff, 0x00efef, 0x00d1d5, 0x00babf, 0x00979a, 0x00837d, 0x008045, 0x008938, 0x00a235, 0x00b729, 0x00ca11, 0x00da0d, 0x00f507, 0x00ff00, 0x43ff41, 0x48ff46, 0xffff3b, 0xffff00, 0xfff000, 0xffdc00, 0xffc600, 0xffb200, 0xffa500, 0xff8a00, 0xff7200, 0xff4900, 0xff1f00, 0xe50000, 0xc10000, 0xb6006a, 0xd200a5, 0xd400aa, 0xff00ff];
const LEVELS = new Map(COLORS.map((c, i) => [c, levelOf(10 * Math.log10(200) + 1.6 * (i + 1 - 9))]));

/**
 * What each pixel says: a level, or 0 for none. Throws at a color that isn't in their legend: then they have changed it, and
 * nobody knows what it means. And at a picture without a single echo: the emptiest of 280 had 131 pixels of them, so that one
 * is broken, and would pass for a dry day.
 */
function levelsIn({ width, height, rgba }: Pixels): Uint8Array {
  if (width !== SG_PIXELS || height !== SG_PIXELS) throw new Error("another picture than we know");
  const out = new Uint8Array(width * height);
  let any = false;
  for (let i = 0; i < out.length; i++) {
    if (!rgba[i * 4 + 3]) continue;
    const level = LEVELS.get((rgba[i * 4]! << 16) | (rgba[i * 4 + 1]! << 8) | rgba[i * 4 + 2]!);
    if (!level) throw new Error("a color that isn't in the legend");
    out[i] = level;
    any = true;
  }
  if (!any) throw new Error("an empty picture");
  return out;
}

/** For each column or row of ours the one of theirs, or -1. `edge`: so many at their borders aren't used. */
const lookUp = (from: number, to: number, a: number, b: number, edge: number) =>
  Int16Array.from({ length: SG_SIZE }, (_, i) => {
    const place = from + ((i + 0.5) / SG_SIZE) * (to - from);
    const at = Math.floor(((place - a) / (b - a)) * SG_PIXELS);
    return at >= edge && at < SG_PIXELS - edge ? at : -1;
  });

const RAD = Math.PI / 180;
/** Whether the radar sees a place: how far it is, and in which direction. */
export function singaporeSees(lat: number, lon: number): boolean {
  const y = (lat - SG_RADAR.lat) * 111.2;
  const x = (lon - SG_RADAR.lon) * 111.2 * Math.cos(lat * RAD);
  const km = Math.hypot(x, y);
  if (km > SEES_KM) return false;
  const way = (Math.atan2(x, y) / RAD + 360) % 360;
  return km < BLIND_FROM_KM || !BLIND.some(([a, b]) => way >= a && way <= b);
}

/** The same for each pixel of ours, worked out once. */
let seen: Uint8Array | null = null;
function sees(pixel: number): boolean {
  if (!seen) {
    const [w, n, e, s] = SG_WIDE;
    seen = Uint8Array.from({ length: SG_SIZE * SG_SIZE }, (_, i) => +singaporeSees(n + ((Math.floor(i / SG_SIZE) + 0.5) / SG_SIZE) * (s - n), w + (((i % SG_SIZE) + 0.5) / SG_SIZE) * (e - w)));
  }
  return seen[pixel] === 1;
}

export const SINGAPORE: OwnSource = {
  id: "singapore",
  width: SG_SIZE,
  height: SG_SIZE,
  toPicture: toSingapore,
  box: OWN_BOXES.singapore,
  blind: (pixel) => !sees(pixel),
  loopMs: 10 * 60_000,
  async list(now, from, get) {
    for (const range of RANGES) for (const time of known[range].keys()) if (time < from) known[range].delete(time);
    const day = localTime(now).slice(0, 10);
    const first = await Promise.all(RANGES.map((range) => ask(range, `date=${day}`, get)));
    const more = () => Promise.all(RANGES.map((range, i) => dig(range, first[i]!, day, from, get)));
    if (Math.min(known["240km"].size, known["480km"].size) < ENOUGH) await more();
    else if (Date.now() - dug > DIG_MS) {
      dug = Date.now();
      void more().catch(() => {});
    }
    return [...known["240km"].keys()].filter((time) => known["480km"].has(time));
  },
  async read(time, px, get) {
    const [near, wide] = await Promise.all(
      RANGES.map(async (range) => {
        let at = known[range].get(time);
        if (!at || at.until - Date.now() < SPARE_MS) {
          await ask(range, `date=${localTime(time).slice(0, 19)}`, get);
          at = known[range].get(time);
        }
        if (!at) throw new Error("Singapore's radar has no picture of that time");
        return levelsIn(decodePng(await get(at.url, ASK_MS)));
      }),
    );
    const [w, n, e, s] = SG_WIDE;
    // The near one without its broken border.
    const cols = lookUp(w, e, SG_NEAR[0], SG_NEAR[2], 12);
    const rows = lookUp(n, s, SG_NEAR[1], SG_NEAR[3], 12);
    for (let y = 0; y < SG_SIZE; y++) {
      if (y % 160 === 0) await turn();
      for (let x = 0; x < SG_SIZE; x++) {
        const fine = cols[x]! >= 0 && rows[y]! >= 0;
        const level = fine ? near![rows[y]! * SG_PIXELS + cols[x]!]! : wide![(y >> 1) * SG_PIXELS + (x >> 1)]!;
        px[y * SG_SIZE + x] = level || (sees(y * SG_SIZE + x) ? CLEAR : UNSEEN);
      }
    }
    const [col, row] = toSingapore(SG_RADAR.lat, SG_RADAR.lon);
    return [[Math.round(col!), Math.round(row!)]];
  },
};
