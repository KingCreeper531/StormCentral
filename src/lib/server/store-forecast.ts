import { forecastUrl } from "../api/forecast-shape";
import type { StoreAnswer } from "../store-forecast";

/**
 * A forecast for when Open-Meteo's own service refuses somebody: from Open-Meteo's server program, run unchanged beside
 * the app (docs/store-forecast.md), which reads the public store of their data. Only what asks it is ours: each place
 * once in half an hour, not too many at a time or a minute, nothing while it is silent, and the last answer kept.
 */
const SERVER = () => process.env.STORE_FORECAST_SERVER ?? "http://127.0.0.1:8095";
/** What it has not read yet takes it a few seconds. */
const WAIT_MS = 12_000;
/** A new run comes every six hours, and is in the store hours after it began. */
const FRESH_MS = 30 * 60_000;
/** Until this age an answer is still given when no newer one can be had. */
export const KEPT_MS = 12 * 3_600_000;
export const A_MINUTE = 200;
const AT_ONCE = 20;
/** Some 1,000 places. */
const KEEP_BYTES = 40_000_000;
const PAUSES_MIN = [1, 2, 4, 8, 16, 30];

let kept = new Map<string, StoreAnswer & { size: number }>();
let bytes = 0;
let going = new Map<string, Promise<StoreAnswer>>();
let begun: number[] = [];
let silent = 0;
let pausedUntil = 0;

/** For the tests. */
export function forgetAll() {
  [kept, bytes, going, begun, silent, pausedUntil] = [new Map(), 0, new Map(), [], 0, 0];
}

function keep(key: string, answer: StoreAnswer, size: number) {
  bytes += size - (kept.get(key)?.size ?? 0);
  kept.delete(key);
  kept.set(key, { ...answer, size });
  for (const [old, { size: s }] of kept) {
    if (bytes <= KEEP_BYTES) break;
    kept.delete(old);
    bytes -= s;
  }
}

/** Whether every hour of the next day has a temperature: a store that lacks a file gives nulls, not an error. */
function whole(raw: unknown, now: number): boolean {
  const h = (raw as { hourly?: { time?: unknown; temperature_2m?: unknown } } | null)?.hourly;
  if (!Array.isArray(h?.time) || !Array.isArray(h.temperature_2m)) return false;
  const [time, temp, s] = [h.time as number[], h.temperature_2m as (number | null)[], now / 1000];
  return time.filter((t, i) => t >= s && t < s + 86_400 && temp[i] != null).length >= 24;
}

async function ask(key: string, lat: number, lon: number): Promise<StoreAnswer> {
  const url = new URL(forecastUrl(lat, lon));
  try {
    const res = await fetch(SERVER() + url.pathname + url.search, { signal: AbortSignal.timeout(WAIT_MS), cache: "no-store" });
    const text = await res.text();
    if (!res.ok) throw new Error(`answer ${res.status}`);
    const answer = { at: Date.now(), forecast: JSON.parse(text) as unknown };
    if (!whole(answer.forecast, answer.at)) throw new Error("gaps");
    silent = 0;
    keep(key, answer, text.length);
    return answer;
  } catch (err) {
    // Several that were asked at once fail together: that is one silence, not many.
    if (Date.now() >= pausedUntil) pausedUntil = Date.now() + PAUSES_MIN[Math.min(silent++, PAUSES_MIN.length - 1)]! * 60_000;
    throw err;
  }
}

/** The forecast for a place, at most `KEPT_MS` old, or null when it can't be had right now. */
export async function storeForecast(lat: number, lon: number): Promise<StoreAnswer | null> {
  // About a kilometre: its squares are nine wide.
  const [la, lo] = [Number(lat.toFixed(2)), Number(lon.toFixed(2))];
  const key = `${la},${lo}`;
  const now = Date.now();
  const had = kept.get(key);
  const old = had && now - had.at < KEPT_MS ? { at: had.at, forecast: had.forecast } : null;
  if (old && now - old.at < FRESH_MS) return old;
  const running = going.get(key);
  if (running) return running.catch(() => old);
  begun = begun.filter((t) => now - t < 60_000);
  if (now < pausedUntil || going.size >= AT_ONCE || begun.length >= A_MINUTE) return old;
  begun.push(now);
  const asked = ask(key, la, lo).finally(() => going.delete(key));
  going.set(key, asked);
  return asked.catch(() => old);
}
