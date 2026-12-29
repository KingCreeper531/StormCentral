/**
 * Alert engine: warnings and custom alerts for saved places.
 *
 * One implementation, two hosts. The page runs it on the web and in the
 * Windows app (`components/alerts/alert-watcher.tsx`). The Android background
 * runner runs it while the app is closed (`native/runner/background.ts`).
 * Everything host-specific is injected through `EngineIO`, and nothing here
 * uses Intl, the DOM or AbortSignal, which the runner's engine lacks.
 */
import type { WidgetNote } from "../widget-note";
import type { AirQuality, Forecast } from "../api/open-meteo";
import { endAfter, openEnded, startsAt } from "../alert-when";
import { begunFirst } from "../alert-when-line";
import type { WeatherAlert } from "../api/types";
import { translate, translatePlural, translator, type Lang } from "../i18n/core";
import { hasEnded, tagLabel } from "../alerts";
import { alertName, tagsBeside } from "../i18n/alert-name";
import { nameAlone } from "../i18n/name-alone";
import { eventName } from "../i18n/nws-events";
import { actionFor, BOTH_ADVICE, byDanger, dangerRank, isTornadoNow, slabLevel, warningKind } from "../warning-advice";
import { floodLead, floodOf, NOT_THROUGH } from "../rivers";
import { describeCode } from "../weather/wmo";
import { fallsIn, hourCode } from "../weather/hour-row";
import { currentHourIndex } from "../weather/view";
import { todayIndex } from "../weather/day-view";
import { danger, isStorm } from "../day-chance";
import { advisedBetween, isGaleAtSea, warnedBetween, type Care } from "../warned-hours";
import type { LatLon } from "../geo";
import { warnedByCanada } from "../canada";
import { canadaNotification } from "./canada-words";
import { clockAround, clockBy, clockOf, dayKeyAt, endBy, formatTemp, hashId, untilBy } from "./format";
import { knownList, type WarnedList } from "./known-list";
import { describeRule, firstHit, formatMetric, metricDef, metricSeries } from "./metrics";
import { ownLine } from "../own-advice";
import { zoneInUS } from "../us-clocks";
import { floodSays, withCause } from "./flood-cause";
import { cutTo, detailOf, floodLine, isMilder, nearAt, surgeIn, surgeSays } from "./said";
import { DO_SO, newestTells } from "../hurricane-says";
import { hasRisen, noteSurge } from "./surge-again";
import { isQuietFlood, noteRang } from "./quiet-floods";
import { ASK, namedAction, namedTitle } from "./named-place";
import type { AlertCategory, AlertRule, AppNotification, SavedPlace, Shown, WatchConfig } from "./types";
import { CURRENT_PLACE_ID } from "./types";
import { LISTED_TO_THE_END, dangerLevel, eventOf, floodLevel, isOver, LEVELS, newsFor, remember, type Down, type Missing, type News, type Runs, type Spots, type Told } from "./told";
import { forgetDown, wasTakenDown } from "./told-down";
import { forget, goneForGood, sinceTold, spotTold, noteRuns, stillListed } from "./told-more";
import { isAnothers, isAt, leftBehind, spotFor, spotOf, takeOverTold, untell, watchedPlaces, heardAlready, isLookedAt } from "./watch";

export interface EngineIO {
  now(): number;
  /** Active NWS alerts covering a point, normalised (lib/alerts). */
  fetchAlerts(lat: number, lon: number): Promise<WeatherAlert[]>;
  /** The same, by whoever warns there (Canada's list too), and whether some may be missing in it. An error with 400: nobody does. */
  fetchWarned?(lat: number, lon: number): Promise<WarnedList>;
  /** What is out for the sea or the Great Lake beside a place on land (feeds/water-alerts); an error when nobody can say. Left out where there's no server to ask. */
  fetchAtSea?(lat: number, lon: number): Promise<{ alerts: readonly WeatherAlert[]; canada?: boolean | null; partial?: true }>;
  /** Whether there is such water near a place (lib/sea-near). Its map of the coasts is 8 KB, so it's the caller's to bring; where it can't be had the place counts as near, and is asked about. */
  nearSea?(p: LatLon): boolean | Promise<boolean>;
  /** The country's warnings, where they're here anyway: one right beside a place counts against a good hour there. Not in Android's check while the app is closed. */
  country?(): readonly WeatherAlert[];
  fetchForecast(lat: number, lon: number): Promise<Forecast>;
  fetchAir(lat: number, lon: number): Promise<AirQuality>;
  /** What gauges near the place say, for the bite index: the water's temperature (°C) and how the river's flow changed in a day. Not in Android's check while the app is closed. */
  fetchWater?(place: SavedPlace): Promise<{ tempC: number | null; flowChange24h: number | null }>;
  /** Small persistent key-value store (localStorage, or the runner's KV). */
  kvGet(key: string): string | null;
  kvSet(key: string, value: string): void;
  /** Shows it. False when the device won't, where that can be told. */
  notify(n: AppNotification): Shown | Promise<Shown>;
  /**
   * The notification with this id, if it's still showing, says this from now on, without a sound, or goes away (null).
   * Only by a list for the `place` that changed after it was shown: one of the NWS's servers can be behind, and there an
   * emergency is still the warning it was. Without a place it goes whatever any list says. False: it's still up, so it's to be tried again.
   */
  replace?(id: number, n: AppNotification | null, place: SavedPlace | null): void | boolean | Promise<void | boolean>;
  /**
   * What reads and writes the warnings told about, and shows them, runs in here where something else on this device may
   * be telling too: one at a time, each with what the other has just told (lib/push/told-here.ts).
   */
  turn?<T>(tell: () => Promise<T>): Promise<T>;
  /** When the place's list last changed, by the NWS's time; NaN when that isn't known, or it isn't the whole list. */
  listAt?(place: SavedPlace): number;
  log?(message: string): void;
}

/** The warnings told about (told.ts): when they end, how dangerous they were, the spots their notifications go by, since when they are missing from the list, until when their messages run, which were taken down, and which floods and storm surges made a sound. */
export const TOLD_KEYS = ["seen-alerts", "seen-alert-levels", "seen-alert-spots", "seen-alert-missing", "seen-alert-runs", "seen-alert-down", "seen-alert-rang"] as const;
const FIRED_KEY = "fired-rules";
/** At most this many warning notifications per check; one more names the rest. */
const MAX_PER_CHECK = 5;

function readJson<T>(io: EngineIO, key: string, fallback: T): T {
  try {
    const raw = io.kvGet(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Which muteable group an NWS event belongs to (first match wins). */
export function alertCategory(event: string, source?: WeatherAlert["source"]): AlertCategory {
  const e = event.toLowerCase();
  if (e.includes("tornado")) return "tornado";
  if (source === "eccc") {
    if (/^(?!freezing).*rain|storm surge|coastal flood/.test(e)) return "flood";
    if (/squall|flash freeze|arctic outflow/.test(e)) return "winter";
  }
  if (/hurricane|tropical|typhoon|storm surge/.test(e)) return "tropical";
  if (e.includes("severe thunderstorm")) return "severe";
  if (e.includes("flood")) return "flood";
  if (/fire|red flag/.test(e)) return "fire";
  if (/winter|blizzard|ice storm|snow|sleet|freez|frost|wind chill|cold/.test(e)) return "winter";
  if (e.includes("heat")) return "heat";
  if (/wind|gale|dust storm/.test(e)) return "wind";
  return "other";
}

/** Warnings, emergencies and evacuation orders; with level "all", watches, advisories and statements too. */
export function alertMatchesLevel(a: WeatherAlert, level: WatchConfig["settings"]["level"]): boolean {
  if (/test message/i.test(a.event)) return false;
  if (level === "all") return true;
  return /warning|emergency|evacuation/i.test(a.event) || a.tags.some((t) => /EMERGENCY/.test(t));
}

/** Of a kind, and of a level, that notifications are switched on for. */
export const isWanted = (a: WeatherAlert, settings: WatchConfig["settings"]) => alertMatchesLevel(a, settings.level) && settings.categories?.[alertCategory(a.event, a.source)] !== false;

/** "… 4:45 p. m.." → "… 4:45 p. m.": Spanish clock times already end in a period. */
const oneStop = (s: string) => s.replace(/\.\.$/, ".");

/** One per warning, place and danger: a warning that got worse is a new notification, which makes itself heard. */
export const idOf = ({ event, level }: Pick<News, "event" | "level">, spot: string) => `${event}@${spot}:${level}`;

/** They send people out: up a hill, away from the coast. */
const AWAY: ReadonlySet<string> = new Set(["flashFlood", "surge", "hurricane"]);
/** Of these a hurricane's bulletin says until when to leave, and when it's too late. */
const HURRICANE: ReadonlySet<string> = new Set(["surge", "hurricane"]);

/**
 * For a warning to take cover (a tornado, a hurricane's core) and one that sends people away (a flash flood, a storm
 * surge, a hurricane) that are both on: what the other one is, and what goes for both. "Go to a basement" can't be done
 * where water comes, and nobody should be on a hill or on the road in that wind. A storm that says to take cover for its
 * wind or hail and a flash flood warning only name each other. Null for any other alert.
 * On Android `WarningText.also`. `listed`: all of the place's, also those of a kind nobody asked to be told about.
 */
function alsoOn(a: WeatherAlert, listed: readonly WeatherAlert[], now: number, lang: Lang): { other: string; where: string } | null {
  const on = listed.filter((o) => !isOver(o, now) && startsAt(o, now) == null).sort((x, y) => dangerLevel(y) - dangerLevel(x));
  const first = (kind: string) => on.find((o) => slabLevel(o) && warningKind(o) === kind);
  const kind = on.includes(a) && slabLevel(a) ? warningKind(a) : null;
  const says = (event: string, where: string) => ({ other: translate(lang, "{event} also in effect.", { event: eventName(lang, event) }), where: where && translate(lang, where).replace(/([^.])$/, "$1.") });
  if (kind === "tornado" || kind === "wind") {
    const flood = first("flashFlood") ?? first("surge");
    return flood ? says(flood.tags.includes("FLASH FLOOD EMERGENCY") ? "Flash Flood Emergency" : warningKind(flood) === "surge" ? "Storm Surge Warning" : "Flash Flood Warning", BOTH_ADVICE.tornadoShort) : null;
  }
  const cover = kind && AWAY.has(kind) ? (first("tornado") ?? first("wind")) : null;
  if (!cover) {
    const flood = kind === "thunderstorm" && slabLevel(a) === "red" ? first("flashFlood") : null;
    const storm = kind === "flashFlood" && on.find((o) => slabLevel(o) === "red" && warningKind(o) === "thunderstorm");
    return flood || storm ? says(flood ? (flood.tags.includes("FLASH FLOOD EMERGENCY") ? "Flash Flood Emergency" : "Flash Flood Warning") : "Severe Thunderstorm Warning", "") : null;
  }
  return says(cover.tags.includes("TORNADO EMERGENCY") ? "Tornado Emergency" : warningKind(cover) === "wind" ? "Extreme Wind Warning" : "Tornado Warning", HURRICANE.has(kind!) && warningKind(cover) === "wind" ? DO_SO[3] : BOTH_ADVICE.floodShort);
}

const ACT_FIRST: ReadonlySet<string> = new Set(["tornado", "flashFlood", "wind", "squall", "dust", "tsunami", "surge", "hurricane", "official"]);
/**
 * What to do, for the warnings where minutes count, or where people may have to leave: the page's own words
 * (lib/warning-advice). "" for the others, among them storms without destructive wind. In a hurricane it goes by
 * the newest bulletin's own words, of all that are `listed`. On Android `WarningText.whatToDo`.
 */
function whatToDo(a: WeatherAlert, listed: readonly WeatherAlert[], now: number, lang: Lang): string {
  // Whoever sits in a car that's stuck is right to stay inside too.
  if (a.event === "Blizzard Warning") return translate(lang, "Stay inside. Don't drive.");
  const kind = warningKind(a);
  if (HURRICANE.has(kind) && !a.advice) {
    return `${translate(lang, DO_SO[newestTells(a, listed.filter((o) => !isOver(o, now)))]!)}.`;
  }
  return (ACT_FIRST.has(kind) && slabLevel(a)) || (kind === "thunderstorm" && slabLevel(a) === "red") ? `${actionFor(a, translator(lang))}.` : "";
}

/** The longest that the weather service's own words get. */
const DETAIL = 140;

export function warningNotification(news: Pick<News, "a" | "event" | "level">, listed: readonly WeatherAlert[], place: SavedPlace, spot: string, now: number, cfg: WatchConfig): AppNotification {
  const { a } = news;
  const lang = cfg.lang ?? "en";
  const h24 = cfg.clock === "24";
  if (a.said) return { id: hashId(idOf(news, spot)), ...canadaNotification(a, place.name, now, lang, h24), kind: "warning" };
  const start = startsAt(a, now);
  const end = a.ends ?? a.expires;
  const clock = clockOf(place);
  const from = start != null && untilBy(clock, start, now, lang, h24);
  const when = !from
    ? openEnded(a) ? translate(lang, "Until further notice.") : !Number.isFinite(Date.parse(end)) ? "" : translate(lang, "Until {time}.", { time: endBy(clock, Date.parse(end), now, lang, h24) })
    : openEnded(a) || endAfter(a, start!) == null
      ? translate(lang, "From {start}.", { start: from })
      : translate(lang, "From {start} until {time}.", { start: from, time: endBy(clock, Date.parse(end), now, lang, h24, start!) });
  // What the title says already isn't said again.
  // A flash flood called considerable, said once: in English with the bulletin's own line, unless that has the stronger word.
  const line = detailOf(a);
  const flash = /flood/i.test(a.event) && a.tags.includes("CONSIDERABLE");
  const said = line;
  // Put before it once it's cut, or the tag would count as a whole sentence and the place be cut off.
  const tagged = (s: string) => (flash && lang === "en" && !/life.threatening[^.]*flash flooding/i.test(line) ? s.replace(/^(flash flooding)?/i, (same) => (same ? "Considerable flash flooding" : "Considerable flash flooding. ")).trim() : s);
  const tags = tagsBeside(a).filter((t) => t !== "PDS" && !(flash && t === "CONSIDERABLE")).map(tagLabel);
  const flood = floodLead(a, now, translator(lang));
  const level = [null, "Moderate flooding", "Major flooding"][floodLevel(a)];
  if (level && !floodOf(a)) tags.push(level);
  const lead = [
    a.tags.includes("PDS") ? translate(lang, "Particularly dangerous situation.") : "",
    // English readers have the bulletin's own line for that.
    lang !== "en" && !flood && /flood/i.test(a.event) ? floodSays(floodLine(a), a.event, flash, lang) : "",
    tags.length ? `${tags.map((t) => translate(lang, t)).join(", ")}.` : "",
    flood,
  ].filter(Boolean).join(" ");
  const both = alsoOn(a, listed, now, lang);
  const action = place.example && !from ? namedAction(a, !!both?.where, lang) : "";
  // On a locked phone some forty letters are read, so what to do comes first, and where, if water is there too: never up a
  // hill and into a tornado, nor into a basement that floods. Then when.
  const act = place.example || from ? "" : [both?.where && AWAY.has(warningKind(a)) ? "" : whatToDo(a, listed, now, lang), both?.where].filter(Boolean).join(" ");
  const near = act && warningKind(a) === "tornado" ? nearAt(a, place.name, now) : null;
  const passes = near ? translate(lang, near.tornado ? "Tornado around {time} near {place}." : "Storm around {time} near {place}.", { place: place.name.split(",")[0]!.trim(), time: untilBy(clock, near.at, near.at, lang, h24) }) : "";
  // The bulletin's own words are English: to others, what to do in theirs, and only what we have none for with a word before it.
  const own = both || action || act ? " " : lang !== "en" && HURRICANE.has(warningKind(a)) && !a.advice ? whatToDo(a, listed, now, lang) : ownLine(a, translator(lang));
  const surge = surgeIn(a);
  const water = surge ? translate(lang, surgeSays(surge), surge) : "";
  const detail = (flood ? translate(lang, NOT_THROUGH) : water ? (act ? "" : `${own} ${water}`) : lang === "en" ? said : own || (said && said !== a.areaDesc ? `${translate(lang, "In English:")} ${said}` : said)).replace(/\s+/g, " ").trim();
  const words = own.trim() && lang !== "en" ? detail : flood || water ? cutTo(detail, DETAIL) : tagged(lang === "en" && /flood/i.test(a.event) ? withCause(detail, floodLine(a), a.event, DETAIL) : cutTo(detail, DETAIL));
  return {
    id: hashId(idOf(news, spot)),
    title: place.example ? namedTitle(a, place.name, lang) : translate(lang, "{event}: {place}", { event: alertName(lang, a), place: place.name }),
    body: [...(act ? [act, water, passes, oneStop(when), lead] : [lead, oneStop(when)]), action, both && (act ? both.other : `${both.other} ${both.where}`.trim()), place.example && /\w$/.test(words) ? `${words}.` : words, place.example ? translate(lang, ASK) : ""].filter(Boolean).join(" "),
    kind: "warning",
  };
}

/** The warnings past the first few of a check, by name with their places, the most dangerous first. */
function restNotification(rest: { news: News; place: SavedPlace }[], lang: Lang): AppNotification {
  const places = new Map<string, Set<string>>();
  const nameOf = (a: WeatherAlert) => a.said?.name ?? alertName(lang, a);
  for (const { news, place } of rest) places.set(nameOf(news.a), (places.get(nameOf(news.a)) ?? new Set()).add(place.name));
  return {
    id: hashId(`more:${rest.map(({ news, place }) => idOf(news, spotOf(place))).join()}`),
    title: rest.some(({ place }) => place.example) ? translatePlural(lang, rest.length, "{n} more warning", "{n} more warnings") : translatePlural(lang, rest.length, "{n} more warning for your places", "{n} more warnings for your places"),
    body: [...places].map(([event, names]) => `${event}: ${[...names].join("; ")}.`).join(" "),
    kind: "warning",
  };
}

export interface WarningCheckResult {
  sent: AppNotification[];
  /** Alerts per place id, for callers that reuse them (e.g. the widget). */
  alerts: Map<string, WeatherAlert[]>;
}

/** Whether it's on the screen: not when the device refused it. */
async function shown(io: EngineIO, n: AppNotification): Promise<boolean> {
  try {
    return (await io.notify(n)) !== false;
  } catch (err) {
    io.log?.(`notification failed: ${String(err)}`);
    return false;
  }
}

/**
 * Notify about alerts that are news since the last check (told.ts). Each is
 * shown first and noted then, so one the device refused, or an app closed in
 * between, is told about by the next check. In that second case the same
 * notification comes again, in place of the first.
 *
 * Those still showing from earlier checks then say what the warning's newest
 * message does, or go away once it's over or has left the place. A worse one
 * took the place of the one before.
 */
export async function checkWarnings(cfg: WatchConfig, io: EngineIO): Promise<WarningCheckResult> {
  const alerts = new Map<string, WeatherAlert[]>();
  const sent: AppNotification[] = [];
  for (const place of watchedPlaces(cfg)) {
    try {
      alerts.set(place.id, await io.fetchAlerts(place.lat, place.lon));
    } catch (err) {
      io.log?.(`alerts for ${place.name} failed: ${String(err)}`);
    }
  }
  if (!cfg.settings.enabled) return { sent, alerts };
  await (io.turn ?? ((tell) => tell()))(() => tellWarnings(cfg, io, alerts, sent));
  return { sent, alerts };
}

/** The second half of the check: what of these is news. `sent` gets what was shown. */
async function tellWarnings(cfg: WatchConfig, io: EngineIO, alerts: ReadonlyMap<string, WeatherAlert[]>, sent: AppNotification[]): Promise<void> {
  // Both after the downloads: they can tell what time it is, and another check may have told about some meanwhile.
  const now = io.now();
  const told: Told = { ends: readJson(io, TOLD_KEYS[0], {}), levels: readJson(io, TOLD_KEYS[1], {}), rang: readJson(io, TOLD_KEYS[6], {}) };
  const spots: Spots = readJson(io, TOLD_KEYS[2], {});
  const missing: Missing = readJson(io, TOLD_KEYS[3], {});
  const runs: Runs = readJson(io, TOLD_KEYS[4], {});
  const down: Down = readJson(io, TOLD_KEYS[5], {});
  const save = () => {
    io.kvSet(TOLD_KEYS[0], JSON.stringify(told.ends));
    io.kvSet(TOLD_KEYS[1], JSON.stringify(told.levels));
    io.kvSet(TOLD_KEYS[2], JSON.stringify(spots));
    io.kvSet(TOLD_KEYS[3], JSON.stringify(missing));
    io.kvSet(TOLD_KEYS[4], JSON.stringify(runs));
    io.kvSet(TOLD_KEYS[5], JSON.stringify(down));
    io.kvSet(TOLD_KEYS[6], JSON.stringify(told.rang ?? {}));
  };
  const wanted = (a: WeatherAlert) => isWanted(a, cfg.settings);
  takeOverTold(cfg, told, spots, now);
  const watched = watchedPlaces(cfg);
  const listAt = (place: SavedPlace) => io.listAt?.(place) ?? NaN;
  const news = watchedPlaces(cfg)
    .flatMap((place) => newsFor(told, (alerts.get(place.id) ?? []).filter(wanted), place.id, now, dangerLevel, hasRisen).map((news) => ({ news, place })))
    .filter(({ news, place }) => !wasTakenDown(down, news.event, spotOf(place), listAt(place)))
    .sort((x, y) => byDanger(x.news.a, y.news.a));
  const fresh = news.filter(({ news: n, place }) => {
    if (heardAlready(told, n.event, n.level, place, watched, now)) {
      // Without a spot: saved now, the town is told for itself (./watch `takeOverTold` goes by the spot).
      remember(told, n);
      return false;
    }
    // Told for another in this very check.
    return !(isLookedAt(place) && news.some((o) => !isLookedAt(o.place) && o.news.event === n.event && o.news.level >= n.level));
  });

  const rest = fresh.slice(MAX_PER_CHECK);
  const list = fresh.slice(0, MAX_PER_CHECK).map((f) => ({ n: warningNotification(f.news, alerts.get(f.place.id) ?? [], f.place, spotFor(spots, f.news.event, f.place, watched), now, cfg), about: [f] }));
  if (rest.length) list.push({ n: restNotification(rest, cfg.lang ?? "en"), about: rest });
  for (const { n, about } of list) {
    // The worst comes first, with a sound.
    const quiet = about.every(({ news, place }) => isQuietFlood(news, !!news.a.geometry, alerts.get(place.id) ?? null, told, now) || isMilder(news.a, told.ends, place.id));
    if (!(await shown(io, quiet ? { ...n, silent: true } : n))) continue;
    sent.push(n);
    for (const { news, place } of about) {
      remember(told, news);
      // One that several share names no flood by itself.
      if (!quiet && about.length === 1) noteRang(told, news, now);
      if (!quiet) noteSurge(told, news, now, about.length === 1);
      spots[`${news.event}@${place.id}`] = spotFor(spots, news.event, place, watched);
    }
    save();
  }
  for (const place of watchedPlaces(cfg)) {
    const listed = alerts.get(place.id);
    // Only by a list that came: a warning isn't over because it couldn't be asked about.
    if (!io.replace || !listed) continue;
    noteRuns(runs, told, listed, place.id, now);
    for (const { event, level, a, gone } of sinceTold(told, listed, place.id, now, runs, Math.max(now, listAt(place) || 0))) {
      const spot = spotTold(spots, event, place.id, spotOf(place));
      // The place has moved out of it: back in, nothing would be said again, so it stays until its end. Nor does that
      // count as missing: back at the first spot, it would go by the first list, between two messages too. What was counted
      // there isn't forgotten, though, or somebody who comes and goes would keep a cancelled one.
      const out = gone && !isAt(spot, place);
      if (!gone) stillListed(missing, event, place.id, listAt(place));
      if (out || (gone && !goneForGood(missing, event, place.id, listAt(place)))) continue;
      if (isAnothers(spots, event, place, watched)) continue;
      const latest = a && warningNotification({ a, event, level }, listed, place, spot, now, cfg);
      let done = true;
      for (const l of LEVELS.filter((l) => l <= level)) {
        try {
          if ((await io.replace(hashId(idOf({ event, level: l }, spot)), l === level ? latest : null, place)) === false) done = false;
        } catch (err) {
          done = false;
          io.log?.(`notification not replaced: ${String(err)}`);
        }
      }
      // Should it cover the place again, that's news. So is one of these that goes on after all: extended at the last
      // moment, a list that's a minute old still has it ending. Not where the new end is known here already: closed by
      // hand, it would sound each time that one of the NWS's servers is behind the other.
      const ended = LISTED_TO_THE_END.test(event) && (told.ends[`${event}@${place.id}`] ?? 0) <= now;
      if (gone && done) down[`${event}@${spotOf(place)}`] = missing[`${event}@${place.id}`]!;
      if (!a && done) untell(told, spots, event, spot, place.id, gone || ended ? undefined : { watched, now });
    }
  }
  for (const { event, id, spot } of io.replace ? leftBehind(told, spots, watched, now) : []) {
    let cleared = true;
    // Every one there may be: another place told of worse at the same spot can have left it.
    for (const l of LEVELS) {
      try {
        if ((await io.replace!(hashId(idOf({ event, level: l }, spot)), null, null)) === false) cleared = false;
      } catch (err) {
        cleared = false;
        io.log?.(`notification not taken down: ${String(err)}`);
      }
    }
    if (cleared) untell(told, spots, event, spot, id);
  }
  forget(told, now, spots, missing, runs, told.rang ?? {});
  forgetDown(down, now);
  save();
}

export interface ForecastCache {
  forecasts: Map<string, Forecast>;
  air: Map<string, AirQuality>;
}

function ruleNotification(rule: AlertRule, place: SavedPlace, hit: { t: number; v: number }, f: Forecast, cfg: WatchConfig, now: number, waterEstimated: boolean): AppNotification {
  const lang = cfg.lang ?? "en";
  const t = translator(lang);
  const def = metricDef(rule.metric);
  const off = f.utcOffsetSeconds;
  const day = dayKeyAt(hit.t, off);
  const vars = { metric: t(def.label), value: formatMetric(def.kind, hit.v, cfg.units), time: clockBy(clockAround(place, off), hit.t, lang, cfg.clock === "24") };
  const body = oneStop(
    hit.t <= now
      ? t("{metric} {value} now.", vars)
      : day === dayKeyAt(now + 86_400_000, off)
        ? t("{metric} {value} tomorrow at {time}.", vars)
        : t("{metric} {value} at {time}.", vars),
  );
  return {
    id: hashId(`rule:${rule.id}:${day}`),
    title: t("{place}: {rule}", { place: place.name, rule: describeRule(rule.metric, rule.op, rule.value, cfg.units, t) }),
    body: waterEstimated ? `${body} ${t("The water's temperature is estimated.")}` : body,
    kind: "custom",
  };
}

/** Until when Android's alarm for tornado warnings rings, by the phone's own clock (NightAlarm.java). */
export const ALARM_KEY = "night-until";
/** It rings for five minutes at most; more than that is an old note and another clock. */
const ALARM_MAX_MS = 6 * 60_000;

function alarmRings(io: EngineIO): boolean {
  const left = Number(io.kvGet(ALARM_KEY) ?? 0) - Date.now();
  return left > 0 && left < ALARM_MAX_MS;
}

/** Rules that wait for a good hour outdoors: such a notification reads like a go-ahead. */
const isGoAhead = ({ metric, op }: AlertRule) => (op === "above" ? metric === "flyability" || metric === "bite" : metric === "uavWind");

/** By the caller's map of the coasts; without an answer the place counts as beside the water. */
async function nearSea(io: EngineIO, place: LatLon): Promise<boolean> {
  try {
    return (await io.nearSea?.(place)) ?? true;
  } catch {
    return true;
  }
}

/**
 * Evaluate enabled custom alerts. Each rule notifies at most once per local
 * day of the hour that meets it.
 */
export async function checkRules(cfg: WatchConfig, io: EngineIO, cache: ForecastCache = { forecasts: new Map(), air: new Map() }) {
  const sent: AppNotification[] = [];
  const rules = cfg.rules.filter((r) => r.enabled);
  const fired = readJson<Record<string, string>>(io, FIRED_KEY, {});
  const now = io.now();
  const lists = new Map<string, WeatherAlert[] | null>();

  for (const rule of rules) {
    const place = cfg.places.find((p) => p.id === rule.placeId);
    if (!place || !cfg.settings.enabled || cfg.settings.custom === false) continue;
    try {
      let f = cache.forecasts.get(place.id);
      if (!f) {
        f = await io.fetchForecast(place.lat, place.lon);
        cache.forecasts.set(place.id, f);
      }
      // Its chances of rain are one figure for a block of hours, much higher than an hour's own: it would fire on those.
      if (rule.metric === "precipProb" && f.source === "nws") continue;
      let air: AirQuality | null = null;
      if (metricDef(rule.metric).air) {
        air = cache.air.get(place.id) ?? (await io.fetchAir(place.lat, place.lon));
        cache.air.set(place.id, air);
      }
      const water = rule.metric === "bite" ? await io.fetchWater?.(place).catch(() => null) : null;
      const series = metricSeries(rule.metric, { forecast: f, air, waterTempC: water?.tempC, flowChange24h: water?.flowChange24h, now, lat: place.lat, lon: place.lon, drone: cfg.drone }, rule.hours, rule.op === "above");
      let hit = firstHit(series, rule.op, rule.value);
      if (!hit) continue;
      if (isGoAhead(rule) && fired[rule.id] !== dayKeyAt(hit.t, f.utcOffsetSeconds)) {
        if (!lists.has(place.id)) lists.set(place.id, await knownList(place, io));
        const list = lists.get(place.id);
        // Not known: the next check asks again.
        if (!list) continue;
        const water = rule.metric === "bite";
        const thunder = (at: number) => isStorm(f.hourly.code[fallsIn(f, f.hourly.time.indexOf(at / 1000))]);
        // Nor into one with an advisory about being out there: the page says it beside the hour, a notification has no room for it.
        const about: Care[] = water ? ["water", "watch"] : ["air", "wind", "fog"];
        /** The first good hour under these. Nobody is called out while one to act on is on, not even for tonight: it's told once that's over, if it's still so. */
        const good = (all: readonly WeatherAlert[]) => {
          if (warnedBetween(all, now, now + 1, now, water)?.level === "stop") return null;
          const clear = (from: number, to: number) => !warnedBetween(all, from, to, now, water) && !about.some((x) => advisedBetween(all, x, from, to, now));
          return firstHit(series.filter((p) => !thunder(p.t) && clear(Math.max(p.t, now), p.t + 3_600_000)), rule.op, rule.value);
        };
        hit = good(list);
        // What is out for the sea beside a harbor town isn't in its own list; for flying only the gales count, as on its page. Asked only there, and when it's about to be told; without an answer the next check asks again.
        if (hit && io.fetchAtSea && fired[rule.id] !== dayKeyAt(hit.t, f.utcOffsetSeconds) && (await nearSea(io, place))) {
          const sea = await io.fetchAtSea(place.lat, place.lon).catch(() => null);
          // Off a Canadian town the weather service's silence says nothing, nor does a list that may lack one.
          hit = sea && !sea.partial && (sea.canada || !warnedByCanada(place, f.timezone)) ? good([...list, ...(water ? sea.alerts : sea.alerts.filter(isGaleAtSea))]) : null;
        }
        if (!hit) continue;
      }
      const day = dayKeyAt(hit.t, f.utcOffsetSeconds);
      if (fired[rule.id] === day) continue;
      // On Android any notification with a sound ends the alarm's. The next check tells it.
      if (alarmRings(io)) continue;
      const n = ruleNotification(rule, place, hit, f, cfg, now, rule.metric === "bite" && water?.tempC == null);
      // Refused, it comes with the next check.
      if (!(await shown(io, n))) continue;
      fired[rule.id] = day;
      sent.push(n);
    } catch (err) {
      io.log?.(`rule ${rule.id} failed: ${String(err)}`);
    }
  }
  // Drop bookkeeping for rules that no longer exist.
  for (const id of Object.keys(fired)) if (!cfg.rules.some((r) => r.id === id)) delete fired[id];
  io.kvSet(FIRED_KEY, JSON.stringify(fired));
  return { sent, cache };
}

// ─── Home-screen widget snapshot (Android) ──────────────────────────────────

/** JSON the Android widget reads (see WeatherWidgetProvider.java). */
export interface WidgetSnapshot {
  place: { name: string; lat: number; lon: number };
  unit: "F" | "C";
  now: { tempC: number; code: number | null; text: string; hiC: number | null; loC: number | null; isDay: boolean; time: string; /** An airport's word or temperature is in it, as on the page, and good until then: until then no forecast replaces it (`keepAirport`). */ until?: string } | null;
  /** `from`: when it begins, for one sent ahead of time. `fast`: how far the phone's clock was ahead, in ms, if it was: the widget goes by that clock. `open`: until further notice, in place of `until`, and shown until then: a day after the list was last read, for a phone without a network. `vague`: `open` only because nobody can read its end, so none is said. `zone`: the place's, by where it lies; without one the phone's clock. `rank` and `id` (`numberOf`) tell it from another; `at`: when Android put it there, or the time of the list it's from, in ms by the phone's clock (WidgetWarning.java). */
  alert: { event: string; zone?: string; from?: string; until?: string; open?: string; vague?: true; fast?: number; rank?: number; id?: string; at?: number } | null;
  /** When the place's list was last known in full (`at`, by the phone's clock; null for never), and whether the last answer wasn't (`unsure`): a widget without a warning says how old that is (WidgetDoubt.java). Null where nobody warns; left out while there's no answer yet. */
  warnings?: { at: string | null; unsure?: true } | null;
  /** Next days for the 5-day widget: the place's local date ("2026-10-07"). */
  days?: { date: string; code: number | null; hiC: number | null; loC: number | null }[];
  /** Next hours for the hourly widget, starting with the current hour (ISO instants). */
  hours?: { time: string; code: number | null; tempC: number }[];
  /** A one-line highlight widgets show when they have room ("Near-record high: 84°…"). */
  note?: WidgetNote | null;
  updated: string;
}

// More than the widgets show (5 days, 6 hours): the extra lets them keep a forecast when the
// next refresh is late (the phone dozing with the app closed) instead of running out.
const WIDGET_DAYS = 7;
const WIDGET_HOURS = 24;

function widgetForecast(f: Forecast, now: number): Pick<WidgetSnapshot, "days" | "hours"> {
  const days: NonNullable<WidgetSnapshot["days"]> = [];
  for (let i = todayIndex(f, now); i < f.daily.time.length && days.length < WIDGET_DAYS; i++) {
    // daily.time is the place's local midnight; shifted by the offset it's that date in UTC. Read at midday, so a
    // day after a daylight-saving change (another offset than today's) still lands on its own date.
    const date = new Date((f.daily.time[i]! + f.utcOffsetSeconds + 43_200) * 1000).toISOString().slice(0, 10);
    days.push({ date, code: f.daily.code[i] ?? null, hiC: f.daily.tMax[i] ?? null, loC: f.daily.tMin[i] ?? null });
  }
  const hours: NonNullable<WidgetSnapshot["hours"]> = [];
  for (let i = currentHourIndex(f, now); i < f.hourly.time.length && hours.length < WIDGET_HOURS; i++) {
    // The hour called "Now" has the number that stands above it.
    const tempC = (f.hourly.time[i]! * 1000 <= now ? f.current.temp : null) ?? f.hourly.temp[i];
    if (tempC == null) continue;
    hours.push({ time: new Date(f.hourly.time[i]! * 1000).toISOString(), code: hourCode(f, i, now) ?? null, tempC });
  }
  return { days, hours };
}

/** How long a widget goes on showing a warning without an end once nobody answers any more. */
const OPEN_SHOWN_MS = 24 * 3_600_000;

/** A warning's number without its year, or its message's id where it has none (WidgetWarning.number). */
const numberOf = (a: WeatherAlert) => eventOf(a, () => undefined).replace(/^\d{4}\.(?=[A-Z]{4}\.)/, "");

/** Until when the widget may show it. */
function widgetEnd(a: WeatherAlert, now: number) {
  const open = openEnded(a);
  if (!open && Number.isFinite(Date.parse(a.ends ?? a.expires))) return { until: a.ends ?? a.expires };
  return { open: new Date(now + OPEN_SHOWN_MS).toISOString(), ...(!open && { vague: true as const }) };
}

export function widgetSnapshot(
  place: SavedPlace,
  unit: "F" | "C",
  f: Forecast | null,
  alerts: WeatherAlert[] | null,
  now: number,
  note: WidgetNote | null = null,
  /** Language of the condition text (`now.text`) and the warning's name. */
  lang: Lang = "en",
  /** Until when `f` has an airport's word or temperature for now in it, epoch ms. */
  until: number | null = null,
): WidgetSnapshot {
  const top = (alerts ?? []).filter((a) => !hasEnded(a, now)).sort((a, b) => Number(isTornadoNow(b)) - Number(isTornadoNow(a)) || b.rank - a.rank || begunFirst(now)(a, b))[0];
  // By whose clock its times are said. Only the weather service's are sure to be for a place in the US.
  const zone = top && (top.source ?? "nws") === "nws" ? zoneInUS(place) : undefined;
  let current: WidgetSnapshot["now"] = null;
  if (f && f.current.temp != null) {
    const di = todayIndex(f, now);
    const code = f.current.code ?? f.hourly.code[fallsIn(f, currentHourIndex(f, now))] ?? null;
    current = {
      tempC: f.current.temp,
      code,
      text: translate(lang, code == null ? "No data" : describeCode(code).label),
      hiC: f.daily.tMax[di] ?? null,
      loC: f.daily.tMin[di] ?? null,
      isDay: (f.current.isDay ?? 1) === 1,
      time: new Date(f.current.time * 1000).toISOString(),
      ...(until != null && { until: new Date(until).toISOString() }),
    };
  }
  return {
    place: { name: place.name, lat: place.lat, lon: place.lon },
    unit,
    now: current,
    alert: top ? { event: nameAlone(top, translator(lang)), ...(zone && { zone }), ...(startsAt(top, now) != null && { from: top.onset }), ...widgetEnd(top, now), rank: dangerRank(top), id: numberOf(top) } : null,
    ...(f ? widgetForecast(f, now) : {}),
    note: note && Date.parse(note.until) > now ? note : null,
    updated: new Date(now).toISOString(),
  };
}

/**
 * A snapshot worked out by the right time (`now`), for a widget that has only the phone's clock (`own` at that moment):
 * how old it is, by that clock, and for the warning how far the clock is ahead, or one in effect would be gone. A clock
 * that is behind only shows it longer.
 */
export function forPhoneClock(s: WidgetSnapshot, now: number, own: number): WidgetSnapshot {
  const until = Date.parse(s.now?.until ?? "") + own - now;
  return { ...s, ...(until && { now: { ...s.now!, until: new Date(until).toISOString() } }), updated: new Date(own).toISOString(), alert: s.alert && own - now > 60_000 ? { ...s.alert, fast: own - now } : s.alert };
}

/** No airport's report is good for longer. One that says so was written by another clock. */
const AIRPORT_MS = 75 * 60_000;
/**
 * What it is now, for a widget: `was` for as long as its airport's word is good, not what a forecast alone says then, or
 * the widget had "Light rain, 38°" beside a page with "Light snow, 34°". Thunder and freezing rain come first, and by its
 * own newer word the page replaces it at once. StoredForecast.java has the same for its own refresh (widget-now.json).
 */
export function keepAirport<T extends NonNullable<WidgetSnapshot["now"]>>(was: T | null, next: T | null, own: number): T | null {
  const left = Date.parse(was?.until ?? "") - own;
  if (!was || !next || !(left > 0 && left <= AIRPORT_MS) || danger(next.code)) return next;
  const { tempC, code, text, time, until } = was;
  return { ...next, tempC, code, text, time, until, hiC: next.hiC == null ? null : Math.max(next.hiC, tempC), loC: next.loC == null ? null : Math.min(next.loC, tempC) };
}

/**
 * A background refresh whose forecast or warnings download failed keeps the
 * last ones it had for the same place, instead of blanking the widget ("No
 * data yet" until the app is opened). An expired warning is still dropped, by the phone's clock (`own`) as far as it's
 * known to be right. One that Android put there after this list was made (`listAt`, by the phone's clock; without it when
 * the list was last known) stays too, unless the list has a graver one: a message of our server can be quicker.
 */
export function keepLastGood(
  next: WidgetSnapshot,
  prev: WidgetSnapshot | null,
  got: { forecast: boolean; alerts: boolean; listAt?: number; /** From the open page, which has asked the airports itself. */ page?: true },
  own: number,
): WidgetSnapshot {
  if (!prev || Math.abs(prev.place.lat - next.place.lat) > 1e-4 || Math.abs(prev.place.lon - next.place.lon) > 1e-4) return next;
  let out = next;
  if (!got.forecast && prev.now) out = { ...out, now: prev.now, days: prev.days, hours: prev.hours, updated: prev.updated };
  const air = got.page ? out.now : keepAirport(prev.now, out.now, own);
  if (air !== out.now) out = { ...out, now: air };
  const { at = NaN, rank = -1 } = prev.alert ?? {};
  const lead = rank - (next.alert?.rank ?? -1);
  // Of a time still to come, the clock was wrong then.
  const newer = at <= own && at > (got.listAt ?? Date.parse(next.warnings?.at ?? "")) && lead >= 0;
  // A list that may lack some takes none away, unless it has the same one, lowered.
  const missing = !got.alerts && (!next.alert || (lead > 0 && next.alert.id !== prev.alert?.id));
  if ((newer || missing) && prev.alert && Date.parse(prev.alert.open ?? prev.alert.until ?? "") > own - (prev.alert.fast ?? 0)) out = { ...out, alert: prev.alert };
  // How long ago it was known, the new one can't say itself; without an answer yet it says nothing.
  if (prev.warnings !== undefined && (next.warnings === undefined || (next.warnings && !next.warnings.at))) out = { ...out, warnings: prev.warnings && { ...next.warnings, ...prev.warnings, ...(next.warnings?.unsure && { unsure: true }) } };
  return out;
}

/**
 * The background runner can't compute highlights (no climate or NWS text), so
 * it keeps the app's last one for the same place while it's still current.
 */
export function carryNote(prev: WidgetSnapshot | null, place: { lat: number; lon: number }, now: number): WidgetNote | null {
  const n = prev?.note;
  if (!n || !prev || Math.abs(prev.place.lat - place.lat) > 1e-4 || Math.abs(prev.place.lon - place.lon) > 1e-4) return null;
  return Date.parse(n.until) > now ? n : null;
}

/** One-line summary for logs and tests. */
export function describeSnapshot(s: WidgetSnapshot): string {
  return s.now ? `${s.place.name}: ${formatTemp(s.now.tempC, s.unit)}, ${s.now.text}` : `${s.place.name}: no data`;
}

export { CURRENT_PLACE_ID };
