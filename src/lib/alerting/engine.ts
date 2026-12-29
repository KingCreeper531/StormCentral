/**
 * Alert engine: the warnings for saved places. Custom alerts (./rules) and the other notifications (./extras) are in files
 * of their own, so that the first warning comes without them, as is what the widgets show (./widget).
 *
 * One implementation, two hosts. The page runs it on the web and in the
 * Windows app (`components/alerts/alert-watcher.tsx`). The Android background
 * runner runs it while the app is closed (`native/runner/background.ts`).
 * Everything host-specific is injected through `EngineIO`, and nothing here
 * uses Intl, the DOM or AbortSignal, which the runner's engine lacks.
 */
import type { AirQuality, Forecast } from "../api/open-meteo";
import { endAfter, openEnded, startsAt } from "../alert-when";
import type { WeatherAlert } from "../api/types";
import { translate, translatePlural, translator, type Lang } from "../i18n/core";
import { tagLabel } from "../alerts";
import { alertName, tagsBeside } from "../i18n/alert-name";
import { eventName } from "../i18n/nws-events";
import { actionFor, BOTH_ADVICE, slabLevel, urgency, warningKind } from "../warning-advice";
import { floodLead, floodOf, NOT_THROUGH } from "../rivers";
import type { LatLon } from "../geo";
import { canadaNotification } from "./canada-words";
import { clockOf, endBy, hashId, untilBy } from "./format";
import type { WarnedList } from "./known-list";
import { ownLine } from "../own-advice";
import { floodSays, withCause } from "./flood-cause";
import { cutTo, detailOf, floodLine, isMilder, nearAt, surgeIn, surgeSays } from "./said";
import { DO_SO, newestTells } from "../hurricane-says";
import { hasRisen, noteSurge } from "./surge-again";
import { isQuietFlood, noteRang } from "./quiet-floods";
import { ASK, namedAction, namedTitle } from "./named-place";
import type { AlertCategory, AppNotification, SavedPlace, Shown, WatchConfig } from "./types";
import { LISTED_TO_THE_END, dangerLevel, floodLevel, isOver, LEVELS, newsFor, remember, type Down, type Missing, type News, type Runs, type Spots, type Told } from "./told";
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
  /** What another country warns of at a place, where the page has it anyway (lib/abroad-hours): counts against a good hour there. Nobody is notified of it. */
  abroad?(p: LatLon): readonly WeatherAlert[];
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
/** Until when Android's alarm for tornado warnings rings, by the phone's own clock (NightAlarm.java). */
export const ALARM_KEY = "night-until";
/** At most this many warning notifications per check; one more names the rest. */
const MAX_PER_CHECK = 5;

export function readJson<T>(io: EngineIO, key: string, fallback: T): T {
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
export const oneStop = (s: string) => s.replace(/\.\.$/, ".");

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
export async function shown(io: EngineIO, n: AppNotification): Promise<boolean> {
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
    .sort((x, y) => urgency(y.news.a) - urgency(x.news.a));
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
