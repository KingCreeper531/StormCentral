/**
 * The one sentence above the list of storms: whether any of them comes to the place. "None" only where every storm that
 * could matter has a known course, and that course rules it out; what isn't known is never the same as none.
 */
import type { StormCell } from "./feeds/storm-cells";
import { cellEta, cellSeverity } from "./feeds/cell-path";
import { cellDanger, hailUnseen } from "./feeds/hail-unseen";
import { nearCanada } from "./abroad";
import { haversineKm, type LatLon } from "./geo";
import type { Translator } from "./i18n/core";
import type { Weather } from "./radar/reading-words";
import { maybeSoon, MINUTES_HOLD, rainKind, unwarned } from "./only-rain";
import { oneEach } from "./one-each";
import { placeNow } from "./rotation-told";
import { surelyMisses } from "./opening-tracks";
import { stormCourse, type Warned } from "./storm-course";
import { isNotableCell } from "./storm-eta";
import { lowLiquid, mayBeNone } from "./storm-word";

/** From farther than this (100 miles) no storm is here within the hour, however it moves: at 85 knots. */
const HOUR_KM = 160;
/** Nor a slow one (under 10 knots) from farther than this. */
const SLOW_HOUR_KM = 40;

const cellRainKind = (c: StormCell): boolean => rainKind({ level: cellSeverity(c), maxHailIn: c.maxHailIn, maxDbz: c.maxDbz, tvs: c.tvs, ...(hailUnseen(c) && { hailUnseen: true }) });

/** Whether a radar's entry is told for its rain alone (lib/only-rain): never while the warnings aren't known, for the place or for the storm. Canada's list isn't asked here. */
export function cellOnlyRain(place: LatLon, warnings: Parameters<typeof unwarned>[0], now: number, warned: Warned): (c: StormCell) => boolean {
  const free = unwarned(warnings, now, (at) => warned === null && !nearCanada(at));
  const here = free(place);
  return (c) => here && cellRainKind(c) && free(placeNow(c, now));
}

export type StormsNear =
  | { is: "over"; /** By its numbers none of them has to be a storm (lib/storm-word). */ low?: true }
  | { is: "later" | "close" | "near" | "none" }
  /** `n` storms arrive within the hour, the first in so many minutes. */
  | { is: "comes"; n: number; eta: number; /** The first one's minutes don't hold (lib/only-rain). */ vague?: true; /** None of them is a storm (lib/storm-word). */ echo?: true }
  /** Nobody can say of `n` near enough. */
  | { is: "unsure"; n: number };

export function stormsNear(cells: readonly StormCell[], at: LatLon, now: number, onlyRain: (c: StormCell) => boolean = () => false, echoes: readonly string[] = []): StormsNear {
  // Every storm the list has a row for (lib/storm-list), also an ordinary one on its way here, and the strong ones it leaves out.
  const counts = (c: StormCell) => isNotableCell(c) || cellSeverity(c) >= 1 || cellDanger(c) >= 2 || cellEta(c, at, { now }) != null;
  const storms = oneEach(cells.filter((c) => Math.abs(c.lat - at.lat) < 3 && counts(c)), now);
  const etas: { eta: number; vague: boolean; echo: boolean }[] = [];
  let [over, later, close, near] = [false, false, false, false];
  let low = true;
  let unsure = 0;
  for (const group of storms) {
    const seen = group.map((c) => ({ course: stormCourse(c, at, now), eta: cellEta(c, at, { now }), km: haversineKm(c, at) })).filter((x) => x.course);
    const some = (is: (x: (typeof seen)[number]) => boolean) => seen.some(is);
    if (some((x) => x.course!.kind === "over")) [over, low] = [true, low && group.every(mayBeNone)];
    else if (some((x) => x.eta != null)) {
      const eta = Math.min(...seen.map((x) => x.eta ?? Infinity));
      etas.push({ eta, vague: Math.round(eta) > MINUTES_HOLD && group.every(onlyRain), echo: group.every(onlyRain) && group.some((c) => echoes.includes(c.id)) && lowLiquid(group) === "least" });
    }
    else if (some((x) => (x.course!.kind === "unknown" || x.course!.kind === "old") && x.km <= HOUR_KM) || some((x) => x.course!.kind === "slow" && x.km <= SLOW_HOUR_KM)) unsure++;
    else if (some((x) => x.course!.kind === "toward-late")) later = true;
    else if (some((x) => x.course!.kind === "closest")) close = true;
    else if (some(({ course: c }) => (c!.kind === "pass" || c!.kind === "pass-late") && "missKm" in c! && c.minutes > 0 && !surelyMisses(c.missKm, c.minutes))) close = true;
    else if (some((x) => x.course!.kind === "near")) near = true;
  }
  if (over) return { is: "over", ...(low && { low }) };
  if (etas.length) {
    const first = etas.reduce((a, b) => (b.eta < a.eta ? b : a));
    return { is: "comes", n: etas.length, eta: Math.max(1, Math.round(first.eta)), ...(first.vague && { vague: true }), ...(etas.every((x) => x.echo) && { echo: true }) };
  }
  if (unsure) return { is: "unsure", n: unsure };
  return { is: later ? "later" : close ? "close" : near ? "near" : "none" };
}

/**
 * What comes down at the place itself now, by the radar picture's own sentence (lib/radar/reading-words `weather`) or by
 * a storm overhead too weak to count above. "strong": the picture has a strong one here or on its way that the list
 * doesn't know of, or freezing rain.
 */
export function fallsHere(cells: readonly StormCell[], at: LatLon, now: number, weather: Weather | null): "weak" | "strong" | null {
  if (weather === "storm" || weather === "ice") return "strong";
  if (weather === "rain" || weather === "snow" || weather === "mix") return "weak";
  return cells.some((c) => Math.abs(c.lat - at.lat) < 0.5 && stormCourse(c, at, now)?.kind === "over") ? "weak" : null;
}

/**
 * That in words, and a note under it. Null where a warning speaks: under a tornado's nothing, under another storm's, or
 * while it isn't known whether there is one, nothing that calms. `whole`: the list is recent and has every storm, not
 * only detected rotations; without that nobody says "none". `here`: what falls at the place (`fallsHere`); `rain`: what is over it is no storm (lib/storm-word). "None is coming"
 * in the rain speaks of the strong ones only, and of nothing calm beside a strong one that isn't on the list.
 */
export function stormsNearWords(s: StormsNear, t: Translator, warned: Warned, whole: boolean, here: ReturnType<typeof fallsHere> = null, rain = false): { line: string; note: string | null } | null {
  if (warned === "here" || warned === "tornado") return null;
  switch (s.is) {
    case "over":
      return { line: rain && s.low ? t("Rain or snow may be over you now, by the radar.") : t("A storm is over you or right beside you now."), note: null };
    case "comes":
      if (s.echo) return { line: s.vague ? t(maybeSoon(s.eta) ? "Rain or snow is coming toward you, by the radar, near you within the hour, maybe soon." : "Rain or snow is coming toward you, by the radar, near you within the hour.") : t("Rain or snow is coming toward you, by the radar, in about {n} min.", { n: s.eta }), note: t("Our estimate. Follow official warnings.") };
      if (s.vague && maybeSoon(s.eta)) return { line: s.n === 1 ? t("A storm is coming toward you, near you within the hour, maybe soon.") : t("{n} storms are coming toward you, the first within the hour, maybe soon.", { n: s.n }), note: t("Our estimate. Follow official warnings.") };
      if (s.vague) return { line: s.n === 1 ? t("A storm is coming toward you, near you within the hour.") : t("{n} storms are coming toward you, the first within the hour.", { n: s.n }), note: t("Our estimate. Follow official warnings.") };
      return { line: s.n === 1 ? t("A storm is coming toward you, in about {n} min.", { n: s.eta }) : t("{n} storms are coming toward you, the first in about {m} min.", { n: s.n, m: s.eta }), note: t("Our estimate. Follow official warnings.") };
    case "unsure":
      return { line: s.n === 1 ? t("Of one storm near enough to reach you it isn't known where it goes.") : t("Of {n} storms near enough to reach you it isn't known where they go.", { n: s.n }), note: null };
  }
  if (warned || !whole || here === "strong") return null;
  const note = here ? t("By their motion now. A weaker one can bring rain or snow here. Storms turn, and new ones form.") : t("By their motion now. Storms turn, and new ones form.");
  switch (s.is) {
    case "later":
      return { line: t("A storm is moving toward you, more than an hour away."), note };
    case "close":
      return { line: t("A storm may pass close by you."), note };
    case "near":
      return { line: here ? t("A strong storm is near you and moving away. None of the strong ones is coming toward you.") : t("A storm is near you and moving away. None on the list is coming toward you."), note };
    case "none":
      return { line: here ? t("None of the strong storms is coming toward you.") : t("None of the storms on the list is coming toward you."), note };
  }
}
