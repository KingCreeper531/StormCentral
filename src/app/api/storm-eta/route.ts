import type { WeatherAlert } from "@/lib/api/types";
import { neighboursInReach } from "@/lib/abroad";
import { national } from "@/lib/feeds/alerts";
import { hazardsFeed } from "@/lib/feeds/hazards";
import { stormCellsFeed, type StormCell } from "@/lib/feeds/storm-cells";
import type { LatLon } from "@/lib/geo";
import { airF, freezingLevelM } from "@/lib/server/freezing-level";
import { glmNear } from "@/lib/server/glm";
import { badRequest, errorResponse, jsonResponse } from "@/lib/server/respond";
import { onlyRainAt, rainKind, allWeak } from "@/lib/only-rain";
import { lostStorm } from "@/lib/silent-radar";
import { stormWarned } from "@/lib/rotation-rule";
import { isRotating, placeNow } from "@/lib/rotation-told";
import { cellsNear, incomingStorms, passingStorms, overCells, overhead, turningStorms, type IncomingStorm, type StormEtaResponse } from "@/lib/storm-eta";
import { ECHO_F, FLASH_KM, LOW_FREEZING_M, lowLiquid, mayBeNone, STORM_FLASH_KM } from "@/lib/storm-word";
import { trueNow } from "@/lib/feeds/true-time";

/** The storms don't wait longer than this for the warnings. */
const WARNINGS_MS = 3_000;
/** A list older than this doesn't say what holds now. */
const OLD_MS = 5 * 60_000;
/** How far off a storm that comes within the hour can be. */
const COMES_KM = 160;

interface Known {
  alerts: readonly WeatherAlert[];
  known: boolean;
}
const NOT_KNOWN: Known = { alerts: [], known: false };

/** That list, or that it isn't known: it failed or takes too long. */
async function soon(list: Promise<Known>): Promise<Known> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Known>((done) => (timer = setTimeout(() => done(NOT_KNOWN), WARNINGS_MS)));
  return Promise.race([list.catch(() => NOT_KNOWN), late]).finally(() => clearTimeout(timer));
}

/** The official warnings around a place, near the border Canada's too, asked for only for a rotating storm. What isn't known is never taken for "none" (lib/rotation-rule). */
async function warnings(at: LatLon): Promise<Known> {
  const lists = [soon(national().then(({ alerts, updated }) => ({ alerts, known: trueNow() - Date.parse(updated) <= OLD_MS })))];
  if (neighboursInReach(at, COMES_KM).canada) lists.push(soon(hazardsFeed.load(new URLSearchParams("sources=eccc")).then(({ alerts, failed }) => ({ alerts, known: !failed.length }))));
  const all = await Promise.all(lists);
  return { alerts: all.flatMap((x) => x.alerts), known: all.every((x) => x.known) };
}

/** The lightning and the air are asked side by side, beside the warnings, and all of it isn't waited for longer than this. */
const ASKED_MS = 3_000;

/** What others know of the weather, or null: it isn't known, or not in time. */
function asking(at: LatLon, now: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((done) => (timer = setTimeout(() => done(null), ASKED_MS)));
  const inTime = <T,>(answer: Promise<T>) => Promise.race([answer.catch(() => null), late]);
  let air: Promise<number | null> | undefined;
  return {
    /** Whether a flash was seen near a spot in the last 15 minutes. */
    flash: (p: LatLon, km: number) => inTime(glmNear(p, km)),
    /** °F at the place. */
    air: () => (air ??= inTime(airF(at.lat, at.lon, now))),
    freezing: () => inTime(freezingLevelM(at.lat, at.lon, now)),
    done: () => clearTimeout(timer),
  };
}
type Asking = ReturnType<typeof asking>;

/** By lightning and the freezing level the strong echoes over a place are no storm (lib/storm-word). Whatever isn't known keeps the word. */
async function onlyEchoes(at: LatLon, { freezing, flash }: Asking): Promise<boolean> {
  const [height, flashed] = await Promise.all([freezing(), flash(at, FLASH_KM)]);
  return height != null && height < LOW_FREEZING_M && flashed === false;
}

const entriesOf = (s: IncomingStorm, cells: readonly StormCell[]) => cells.filter((c) => c.id === s.id || s.also?.includes(c.id));

/** Whether a storm told for its rain alone is `quiet`, or an `echo` (lib/storm-word). Whatever isn't known keeps the word and the notification. */
async function howSure(s: IncomingStorm, cells: readonly StormCell[], now: number, { flash, air }: Asking): Promise<Pick<IncomingStorm, "quiet" | "echo">> {
  const entries = entriesOf(s, cells);
  const low = lowLiquid(entries);
  if (!low) return {};
  const [f, ...flashes] = await Promise.all([air(), ...entries.map((c) => flash(placeNow(c, now), STORM_FLASH_KM))]);
  if (f == null || flashes.some((seen) => seen !== false)) return {};
  // In the cold too many real ones would be lost: the phone tells of all of them.
  return f >= ECHO_F ? { quiet: true } : low === "least" ? { echo: true } : {};
}

/** That many are told. Behind quiet ones as many others are, however far back: none of them keeps a storm from its notification. */
const TOLD = 5;

/**
 * GET /api/storm-eta?lat&lon → StormEtaResponse: strong radar storm cells
 * heading for the point within the hour (NEXRAD storm tracking via IEM), and
 * apart from them, rotating ones that will only pass nearby.
 */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const lat = Number(sp.get("lat"));
  const lon = Number(sp.get("lon"));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) return badRequest("lat/lon required");
  try {
    const { cells: country, updated } = await stormCellsFeed.load(new URLSearchParams());
    const now = trueNow();
    const at = { lat, lon };
    const cells = cellsNear(country, at);
    const rotating = cells.filter(isRotating);
    const all = { inside: () => true, clear: () => false };
    const spins = incomingStorms(rotating, at, now, all, 1).length + passingStorms(rotating, at, now, all, 1).length > 0;
    // For the notifications: an ordinary storm's words are smaller, but not where an official warning holds, or may.
    const { nearRain: lows, ...over } = overhead(cells, at, now);
    const low = !!over.over && overCells(cells, at, now).every(mayBeNone);
    const coming = incomingStorms(cells, at, now, all, Infinity);
    const ask = spins || low || coming.slice(0, 1).some(rainKind);
    const asked = asking(at, now);
    const echoes = low && onlyEchoes(at, asked);
    if (ask && coming.some((s) => rainKind(s) && lowLiquid(entriesOf(s, cells)))) void Promise.all([asked.air(), asked.flash(at, STORM_FLASH_KM)]);
    const { alerts, known } = ask ? await warnings(at) : NOT_KNOWN;
    const warned = stormWarned(alerts, now, known);
    const turning = turningStorms(cells, at, now, warned);
    // The notifications read `storms` alone, and call such a storm by its rain or hail: they say that it turns too.
    const onlyRain = onlyRainAt(at, alerts, now, () => known);
    const first = new Set(incomingStorms(cells, at, now, warned, TOLD).map((s) => s.id));
    const every = await Promise.all(
      incomingStorms(cells, at, now, warned, Infinity).map(async (s): Promise<IncomingStorm> => (turning.some((x) => x.id === s.id) ? { ...s, turns: true } : onlyRain(s) ? { ...s, onlyRain: true, ...(await howSure(s, cells, now, asked)) } : s)),
    );
    const loud = every.some((s) => first.has(s.id) && s.quiet) ? every.filter((s) => !s.quiet).slice(0, TOLD) : [];
    const storms = every.filter((s) => first.has(s.id) || loud.includes(s));
    const overRain = !!echoes && known && ![at, ...(over.overAt ?? [])].some(warned.inside) && (await echoes);
    const weak = allWeak(every) && every.every((s) => s.onlyRain);
    // Asked only where it decides something: beside winter rain or weak plain rain on its way.
    const nearRain = lows && (weak || storms.some((s) => s.echo)) && (await asked.flash(at, FLASH_KM)) === false;
    asked.done();
    const body: StormEtaResponse = { storms, passing: passingStorms(cells, at, now, warned), turning, ...over, ...(overRain && { overRain }), ...(nearRain && { nearRain }), ...(weak && { weak }), lost: lostStorm(country, at, now), updated };
    // One made without the warnings is only for now.
    return jsonResponse(body, ask && !known ? 15 : 120);
  } catch (err) {
    return errorResponse(err);
  }
}
