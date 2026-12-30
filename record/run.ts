/** One run: saves today's forecasts, reads what was measured, counts. Everything it asks for comes in through `Tools`, so a test can stand in for the network. */
import type { RawForecast } from "../src/lib/api/forecast-shape";
import { addDays, countRecord, type Airport, type MeasuredDay, type RecordFile, type Said, type SavedDay } from "../src/lib/forecast-record";
import { parseNwsGrid } from "../src/lib/nws-grid";
import { MIX_FORMULA } from "../src/lib/us-mix";
import { heightAround } from "../src/lib/valley";
import { lookUrl, SAME, sameAsHrrr, some } from "./base";
import { parseReports, reportsUrl } from "./measured";
import { answers, baseUrl, BLEND_RUN_URL, nbmUrl, oursToSave, ourForecast, parseBlendRun, saidBy, unlikePlace } from "./ours";

export interface Station extends Airport {
  /** Its Weather Service grid square, and its time zone. */
  grid: string;
  tz: string;
}

export interface Store {
  saved: SavedDay[];
  measured: MeasuredDay[];
}

export interface Tools {
  json: (url: string) => Promise<unknown>;
  /** A file of the heights around a place (lib/valley). */
  heights: (name: string) => Promise<string>;
  wait: (ms: number) => Promise<unknown>;
  now: () => number;
  warn: (text: string) => void;
}

/** Open-Meteo calls a day, over all runs. One place in one request is one call: all airports take 561, the rest is for requests that failed. */
export const MOST_CALLS = 900;
/** Places in one request: five requests for all airports and five for the Blend, 561 calls. Open-Meteo allows 600 a minute; when others on GitHub's address have used them, it says so and the run waits. */
export const TOGETHER = 56;
/** Under the 4 seconds that Node keeps a connection for the next request. On December 29, 2026, with 20 seconds between them, each request made a connection of its own, and all 12 for the Blend got none. */
export const PAUSE_MS = 2_000;
/** The pauses after a request that failed. After as many in a row, or when the next would end later than this after the start, the next run goes on: the job has 45 minutes. */
const AGAIN_MS = [180_000, 360_000, 720_000];
const LONGEST_MS = 28 * 60_000;
/** No connection was made: that request asked for nothing. */
const NEVER_ASKED = /\((UND_ERR_CONNECT_TIMEOUT|ECONNREFUSED|ENOTFOUND|EAI_AGAIN)\)$/;
/** Its own answer that the allowance of the hour or the day is used up: a wait of minutes doesn't help. */
const USED_UP = /\b(hourly|daily)\b.*limit/i;
/** The Weather Service gets one request a second at most. */
const NWS_PAUSE_MS = 1_000;
/** From this UTC hour on it's the day's second run: before it, today isn't lost yet. */
const SECOND_H = 17;
/** Saving only between these UTC hours: then it's the same date, and still morning or afternoon, in every state. */
export const FROM_H = 12;
export const TO_H = 23;
/** A day is read when its reports have been corrected, and no longer than this many days after. */
const READ_AFTER = 2;
const READ_UNTIL = 10;
/** Days with nothing saved in a row before the run fails, today included. */
export const TOO_MANY = 3;
/** Ours for fewer than this share of the airports is a short day, and its file says so. */
export const ENOUGH = 0.9;

/** With the reason underneath: "fetch failed" alone doesn't say whether it was the name, the connection or the time. */
const why = (err: unknown) => {
  const cause = err instanceof Error && err.cause instanceof Error ? ((err.cause as NodeJS.ErrnoException).code ?? err.cause.message) : "";
  return `${err instanceof Error ? err.message : String(err)}${cause && ` (${cause})`}`.slice(0, 160);
};
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const any = (list: readonly Said[] | undefined) => !!list?.some(Boolean);

/** Our forecasts for the airports that have none yet today, within what is left of the day's calls. */
async function saveOurs(day: SavedDay, stations: readonly Station[], tools: Tools): Promise<string[]> {
  const trouble = new Set<string>();
  const missing = stations.filter((s) => !any(day.ours[s.id]));
  if (!missing.length) return [];
  let began: number | null = null;
  day.calls++;
  try {
    began = parseBlendRun(await tools.json(BLEND_RUN_URL));
  } catch {
    // Not known: the app takes the Blend as a new one then, too.
  }
  const start = tools.now();
  // `base`: the first answer, kept when only the Blend's failed.
  const batches = Array.from({ length: Math.ceil(missing.length / TOGETHER) }, (_, i): { of: Station[]; base?: RawForecast[] } => ({ of: missing.slice(i * TOGETHER, (i + 1) * TOGETHER) }));
  let inARow = 0;
  while (batches.length) {
    const next = batches.shift()!;
    const batch = next.of;
    if (day.calls + 3 * batch.length > MOST_CALLS) {
      trouble.add("The day's Open-Meteo calls were used up.");
      break;
    }
    try {
      const ask = async (url: string, of = batch.length) => {
        day.calls += of;
        const raw = await tools.json(url).catch((err: unknown) => {
          if (NEVER_ASKED.test(why(err))) day.calls -= of;
          throw err;
        });
        const got = answers(raw, of);
        await tools.wait(PAUSE_MS);
        return got;
      };
      const base = (next.base ??= await ask(baseUrl(batch)));
      const blend = await ask(nbmUrl(batch));
      const other = batch.filter((_, i) => unlikePlace(blend[i], base[i]!.elevation));
      const land = other.length ? await ask(nbmUrl(other, true), other.length) : [];
      const now = tools.now();
      const around = await Promise.all(batch.map((s) => heightAround(s.lat, s.lon, tools.heights)));
      batch.forEach((s, i) => {
        const said = oursToSave(ourForecast(s, base[i], blend[i], began, now, around[i]!, land[other.indexOf(s)]), now);
        if (said) day.ours[s.id] = said;
      });
      inARow = 0;
    } catch (err) {
      trouble.add(`Open-Meteo: ${why(err)}`);
      const pause = AGAIN_MS[inARow++];
      if (!pause || USED_UP.test(why(err)) || tools.now() + pause - start > LONGEST_MS) break;
      batches.push(next);
      await tools.wait(pause);
    }
  }
  return [...trouble];
}

/** Whether best match is still made from the HRRR: once a day, after everything else, and what goes wrong here costs nothing. */
async function lookAtBase(day: SavedDay, stations: readonly Station[], tools: Tools): Promise<void> {
  const places = some(stations);
  if (day.hrrr !== undefined || !Object.keys(day.ours).length || day.calls + places.length > MOST_CALLS) return;
  day.calls += places.length;
  try {
    const same = sameAsHrrr(await tools.json(lookUrl(places)), places.length);
    if (same !== null) day.hrrr = same;
  } catch (err) {
    // Refused as a question: that's what a model's name gets when it's gone.
    if (/^400 /.test(why(err))) day.hrrr = 0;
    tools.warn(`Which model best match is made from: ${why(err)}`);
  }
}

async function saveNws(day: SavedDay, stations: readonly Station[], tools: Tools): Promise<string[]> {
  let failed = 0;
  let last = "";
  for (const s of stations) {
    if (any(day.nws[s.id])) continue;
    // Down for everyone: no use in asking for all of them.
    if (failed >= 15 && !Object.keys(day.nws).length) break;
    try {
      const grid = await tools.json(s.grid);
      const now = tools.now();
      const said = saidBy(parseNwsGrid(grid, { lat: s.lat, lon: s.lon, timezone: s.tz }, now), now);
      if (any(said)) day.nws[s.id] = said;
      else throw new Error("no temperatures in the answer");
    } catch (err) {
      failed++;
      last = why(err);
    }
    await tools.wait(NWS_PAUSE_MS);
  }
  return failed ? [`Weather Service: ${failed} airports missing (${last})`] : [];
}

export interface Outcome {
  /** The files that are new or changed. */
  forecasts: SavedDay | null;
  measured: MeasuredDay[];
  record: RecordFile;
  /** No forecast saved for `TOO_MANY` days in a row. */
  failed: boolean;
  /** Best match is made from the HRRR no more, or again: only on the day it changes. */
  base: "other" | "hrrr" | null;
}

export async function runOnce(stations: readonly Station[], store: Store, tools: Tools): Promise<Outcome> {
  const start = tools.now();
  const today = dayOf(start);
  const hour = new Date(start).getUTCHours();
  const has = (day: string) => Object.keys(store.saved.find((s) => s.day === day)?.ours ?? {}).length > 0;
  // Before today's run: a push that fails every day would otherwise never show.
  const before = Array.from({ length: TOO_MANY }, (_, i) => addDays(today, -1 - i));
  const running = store.saved.some((s) => s.day <= before.at(-1)!);

  let forecasts: SavedDay | null = null;
  if (hour >= FROM_H && hour < TO_H) {
    const old = store.saved.find((s) => s.day === today);
    const day: SavedDay = old ? structuredClone(old) : { day: today, saved: [], calls: 0, formula: MIX_FORMULA, ours: {}, nws: {} };
    const whole = stations.every((s) => any(day.ours[s.id]) && any(day.nws[s.id]));
    if (!whole) {
      const had = new Set(stations.filter((s) => any(day.ours[s.id])).map((s) => s.id));
      const trouble = (await Promise.all([saveOurs(day, stations, tools), saveNws(day, stations, tools)])).flat();
      const added = stations.filter((s) => !had.has(s.id) && any(day.ours[s.id]));
      if (day.saved.length && added.length) day.later = { ...day.later, ...Object.fromEntries(added.map((s) => [s.id, day.saved.length])) };
      trouble.forEach(tools.warn);
      await lookAtBase(day, stations, tools);
      day.saved.push(new Date(start).toISOString());
      if (stations.filter((s) => any(day.ours[s.id])).length < ENOUGH * stations.length) day.short = true;
      else delete day.short;
      if (trouble.length) day.trouble = trouble;
      else delete day.trouble;
      forecasts = day;
    }
  } else tools.warn(`Nothing is saved at ${hour}:00 UTC, only between ${FROM_H}:00 and ${TO_H}:00.`);

  const saved = forecasts ? [...store.saved.filter((s) => s.day !== today), forecasts] : store.saved;
  const known = new Set(store.measured.map((m) => m.day));
  const first = saved.map((s) => s.day).sort()[0];
  const measured: MeasuredDay[] = [];
  for (let back = READ_UNTIL; back >= READ_AFTER; back--) {
    const day = addDays(today, -back);
    // Nothing was said for a day before the second one.
    if (known.has(day) || !first || day <= first) continue;
    try {
      measured.push(parseReports(await tools.json(reportsUrl(day)), day, stations, new Date(tools.now()).toISOString()));
    } catch (err) {
      tools.warn(`Climate reports for ${day}: ${why(err)}`);
    }
    await tools.wait(2_000);
  }

  const airports = stations.map(({ id, name, state, lat, lon }): Airport => ({ id, name, state, lat, lon }));
  const record = countRecord(airports, saved, [...store.measured, ...measured], today, new Date(tools.now()).toISOString());
  const savedNow = !!forecasts && Object.keys(forecasts.ours).length > 0;
  const failed = running && (before.every((d) => !has(d)) || (hour >= SECOND_H && !!forecasts && !savedNow && before.slice(0, TOO_MANY - 1).every((d) => !has(d))));
  // Against the last day that was looked at; the first look counts against the HRRR, which it was when this was written.
  const last = store.saved.filter((s) => s.day < today && s.hrrr !== undefined).sort((a, b) => a.day.localeCompare(b.day)).at(-1)?.hrrr ?? 1;
  const is = forecasts?.hrrr;
  const looked = is !== undefined && store.saved.find((s) => s.day === today)?.hrrr === undefined;
  const base = looked && is >= SAME !== last >= SAME ? (is >= SAME ? "hrrr" : "other") : null;
  return { forecasts, measured, record, failed, base };
}
