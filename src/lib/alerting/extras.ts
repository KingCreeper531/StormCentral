/**
 * The newer notifications: lightning nearby, severe spotter reports nearby,
 * the morning briefing, rain about to start, storms heading your way and
 * activity on your own reports. On the web and in the Windows app the page
 * runs these (components/alerts/alert-watcher.tsx); Android runs the same
 * checks natively (android/.../AlertsWorker.java) so they work with the app
 * closed. Keep the wording (English and Spanish) of the two in step.
 */
import type { Forecast } from "../api/open-meteo";
import type { WeatherAlert } from "../api/types";
import type { ActivityItem, PostDto } from "../community";
import { NO_CHANCE, someChance } from "../day-chance";
import { dayCourse } from "../day-course";
import { compassWord } from "../geo";
import { NWS_BONUS } from "../nws-match";
import { mayAlert } from "../report-check";
import { translate, translatePlural, type Vars } from "../i18n/core";
import { dangerWith } from "../feeds/hail-unseen";
import { isVague, maybeSoon } from "../only-rain";
import type { IncomingStorm } from "../storm-eta";
import { precipKind, rainOutlook, roundMinutes, type PrecipKind, type RainIntensity } from "../weather/rain-outlook";
import { dayFalls, maybeWet, noticeWords } from "../weather/day-rain";
import { fallsIn } from "../weather/hour-row";
import { dayAhead, isStormWatch, slabLevel, warnsOfWet } from "../warning-advice";
import { withArticle } from "../weather/say-time";
import { describeCode } from "../weather/wmo";
import { type Early, earlyNamed, earlyOf, withDay } from "./early-morning";
import { clockAt, clockAround, clockBy, dayKeyAt, formatTemp, formatWind, hashId, LONG_DAYS } from "./format";
import { isOver } from "./told";
import { knownList, type WarnedList } from "./known-list";
import type { AppNotification, SavedPlace, Shown, WatchConfig } from "./types";
import { DEFAULT_LIGHTNING, DEFAULT_RAIN, DEFAULT_SPOTTER } from "./types";
import { homePlace, lightningTold, notedAt, noteLightning, spotOf, toldOf, watchedPlaces, type Note } from "./watch";

export interface ExtrasIO {
  now(): number;
  /** The device's local clock: minutes since midnight and the calendar day ("2026-10-13"). */
  localClock(): { minutes: number; day: string };
  fetchForecast(lat: number, lon: number): Promise<Forecast>;
  /** The alerts in effect for a point. */
  fetchAlerts?(lat: number, lon: number): Promise<WeatherAlert[]>;
  /** The same with whether it may lack one. */
  fetchWarned?(lat: number, lon: number): Promise<WarnedList>;
  country?(): readonly WeatherAlert[];
  /** Distance (km) to the nearest lightning in the last 15 minutes within `radiusKm`, or null. */
  fetchLightningKm(lat: number, lon: number, radiusKm: number): Promise<number | null>;
  fetchNearbyReports(lat: number, lon: number, radiusKm: number): Promise<PostDto[]>;
  /** The next 3 hours of 15-minute precipitation (epoch s, mm) and the air temperature (°C). Optional: older callers lack it. */
  fetchNowcast?(lat: number, lon: number): Promise<{ times: number[]; precip: (number | null)[]; tempC: number | null }>;
  /** Strong radar storms heading for the point within the hour. */
  fetchIncomingStorms?(lat: number, lon: number): Promise<IncomingStorm[]>;
  /** Confirmations and comments on the signed-in person's reports since `since` (epoch ms). */
  fetchActivity?(since: number): Promise<ActivityItem[]>;
  kvGet(key: string): string | null;
  kvSet(key: string, value: string): void;
  notify(n: AppNotification): Shown | Promise<Shown>;
}

const LIGHTNING_KEY = "lightning-at";
const RAIN_KEY = "rain-notified";
const RAIN_CHECKED_KEY = "rain-checked";
const STORMS_KEY = "storms-seen";
const ACTIVITY_KEY = "activity-since";
const REPORTS_KEY = "seen-reports";
const BRIEFING_KEY = "briefing-day";
export const LIGHTNING_COOLDOWN_MS = 45 * 60_000;
export const REPORT_MAX_AGE_MS = 60 * 60_000;
export const BRIEFING_WINDOW_MIN = 180;
/** Look at the rain nowcast at most this often. */
export const RAIN_EVERY_MS = 10 * 60_000;
/** One rain-soon notification per spell: none again within this long. */
export const RAIN_COOLDOWN_MS = 90 * 60_000;
/** The same storm isn't announced twice for a place within this long. */
export const STORM_REPEAT_MS = 90 * 60_000;

function readJson<T>(io: ExtrasIO, key: string, fallback: T): T {
  try {
    const raw = io.kvGet(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

const miles = (cfg: WatchConfig) => (cfg.units.distance ?? (cfg.units.temp === "F" ? "mi" : "km")) === "mi";
const inches = (cfg: WatchConfig) => (cfg.units.precip ?? (cfg.units.temp === "F" ? "in" : "mm")) === "in";
const clock = (cfg: WatchConfig, at: number, offsetSec: number) => clockAt(at, offsetSec, lang(cfg), cfg.clock === "24");
const lang = (cfg: WatchConfig) => cfg.lang ?? "en";
/** Notification text in the person's language. */
const tr = (cfg: WatchConfig, en: string, vars?: Vars) => translate(lang(cfg), en, vars);

function distanceText(cfg: WatchConfig, km: number, mi: boolean) {
  const d = mi ? km / 1.609 : km;
  if (d < 1.5) return tr(cfg, mi ? "within a mile" : "within a kilometre");
  return tr(cfg, "about {n} {unit} away", { n: Math.round(d), unit: mi ? "mi" : "km" });
}

/* ---------- Lightning ---------- */

export function lightningNotification(place: SavedPlace, km: number, mi: boolean, now: number, cfg?: WatchConfig): AppNotification {
  const c = cfg ?? ({ lang: "en" } as WatchConfig);
  return {
    id: hashId(`lightning:${spotOf(place)}:${Math.floor(now / LIGHTNING_COOLDOWN_MS)}`),
    title: tr(c, "Lightning near {place}", { place: place.name }),
    body: tr(c, "Lightning detected {distance} in the last 15 minutes. When thunder roars, go indoors.", { distance: distanceText(c, km, mi) }),
    kind: "lightning",
  };
}

/** Shows it. Only what was shown is noted as told: one the device refused comes with the next check. */
async function shown(io: ExtrasIO, n: AppNotification): Promise<boolean> {
  try {
    return (await io.notify(n)) !== false;
  } catch {
    return false;
  }
}

/** One notification per place while lightning keeps going, at most every 45 minutes; sooner on a drive from one storm into another (lightningTold). */
export async function checkLightning(cfg: WatchConfig, io: ExtrasIO): Promise<AppNotification[]> {
  const opts = cfg.settings.lightning;
  if (!cfg.settings.enabled || !opts?.enabled) return [];
  const radius = Math.min(50, Math.max(3, opts.radiusKm || DEFAULT_LIGHTNING.radiusKm));
  const now = io.now();
  const last = readJson<Record<string, Note>>(io, LIGHTNING_KEY, {});
  const sent: AppNotification[] = [];
  for (const place of watchedPlaces(cfg)) {
    const told = lightningTold(last, place, now, LIGHTNING_COOLDOWN_MS);
    if (told === "yes") continue;
    // Not knowing isn't "none".
    const km = await io.fetchLightningKm(place.lat, place.lon, radius).catch(() => undefined);
    const own = last[place.id];
    if (told === "look" && km === null && Array.isArray(own)) {
      last[place.id] = [own[0], 1, own[2]];
      io.kvSet(LIGHTNING_KEY, JSON.stringify(last));
    }
    if (told === "look" || km == null) continue;
    const n = lightningNotification(place, km, miles(cfg), now, cfg);
    if (!(await shown(io, n))) continue;
    sent.push(n);
    noteLightning(last, place, now, LIGHTNING_COOLDOWN_MS);
    io.kvSet(LIGHTNING_KEY, JSON.stringify(last));
  }
  return sent;
}

/* ---------- Spotter reports ---------- */

const SEVERE: Partial<Record<PostDto["category"], string>> = {
  tornado: "Tornado or funnel cloud",
  hail: "Hail",
  wind: "Wind damage",
  flooding: "Flooding",
};

/** Severe categories always count; anything else when marked Significant or Dangerous. */
export function isNotableReport(p: PostDto) {
  return p.category in SEVERE || p.severity >= 2;
}

export function reportNotification(p: PostDto, place: SavedPlace, mi: boolean, cfg?: WatchConfig): AppNotification {
  const c = cfg ?? ({ lang: "en" } as WatchConfig);
  const what = tr(c, SEVERE[p.category] ?? (p.severity >= 3 ? "Dangerous weather" : "Significant weather"));
  const km = p.distanceKm ?? 0;
  const d = mi ? km / 1.609 : km;
  const text = p.body.replace(/\s+/g, " ").trim();
  const said = `${p.author.displayName}: ${text.length > 140 ? `${text.slice(0, 137)}…` : text}`;
  return {
    id: hashId(`report:${p.id}`),
    title:
      d < 1
        ? tr(c, "{what} reported nearby", { what })
        : tr(c, "{what} reported {n} {unit} from {place}", { what, n: Math.round(d), unit: mi ? "mi" : "km", place: place.name }),
    body: p.unconfirmed ? `${tr(c, "Not confirmed yet.")} ${said}` : said,
    kind: "spotter",
  };
}

/**
 * New severe reports (last hour) near each watched place, from others, each announced once. One that doesn't fit the
 * radar isn't, until a person confirms it.
 */
export async function checkSpotterReports(cfg: WatchConfig, io: ExtrasIO): Promise<AppNotification[]> {
  const opts = cfg.settings.spotter;
  if (!cfg.settings.enabled || !opts?.enabled || !cfg.community) return [];
  const radius = Math.min(200, Math.max(5, opts.radiusKm || DEFAULT_SPOTTER.radiusKm));
  const now = io.now();
  const self = cfg.community.username?.toLowerCase() ?? null;
  const muted = new Set(cfg.community.muted.map((u) => u.toLowerCase()));
  const seen = readJson<Record<string, number>>(io, REPORTS_KEY, {});
  const sent: AppNotification[] = [];
  for (const place of watchedPlaces(cfg)) {
    const posts = await io.fetchNearbyReports(place.lat, place.lon, radius).catch(() => [] as PostDto[]);
    for (const p of posts) {
      if (seen[p.id] || now - p.createdAt > REPORT_MAX_AGE_MS || p.isOwn || !isNotableReport(p) || !mayAlert(p, now)) continue;
      const author = p.author.username.toLowerCase();
      if (author === self || muted.has(author)) continue;
      seen[p.id] = p.createdAt;
      const n = reportNotification(p, place, miles(cfg), cfg);
      await io.notify(n);
      sent.push(n);
    }
  }
  for (const [id, t] of Object.entries(seen)) if (now - t > 86_400_000) delete seen[id];
  io.kvSet(REPORTS_KEY, JSON.stringify(seen));
  return sent;
}

/* ---------- Morning briefing ---------- */

/** "07:30" → 450; anything unreadable → 7:00. */
export function parseBriefingTime(t: string | undefined): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t ?? "");
  const minutes = m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
  return Number.isFinite(minutes) && minutes >= 0 && minutes < 1440 ? minutes : 420;
}

/** Today's summary: conditions, high/low, rain chance and when, notable gusts and UV. `warned` (`noDry`): a warning leads the page or is of rain or snow, or a storm watch is in effect, and nothing here promises dry weather. */
export function briefingText(f: Forecast, cfg: WatchConfig, now: number, warned = false): string {
  const d = f.daily;
  const off = f.utcOffsetSeconds;
  // Today's row: the last day starting at or before now.
  let i = 0;
  for (let k = 0; k < d.time.length; k++) if (d.time[k]! * 1000 <= now) i = k;
  const parts: string[] = [];
  const pop = d.precipProbMax[i];
  const some = someChance(f);
  const unsaid = warned && pop != null && pop < some;
  const code = d.code[i];
  if (code != null && !unsaid) parts.push(`${noticeWords(code, dayCourse(f, i, now), tr(cfg, describeCode(code).label), (text, vars) => tr(cfg, text, vars), (ms) => withArticle(clock(cfg, ms, off), { lang: lang(cfg), locale: "" }), now)}.`);
  const hi = d.tMax[i];
  const lo = d.tMin[i];
  const t = (c: number) => formatTemp(c, cfg.units.temp).replace(/[FC]$/, "");
  if (hi != null && lo != null) parts.push(tr(cfg, "High {hi}, low {lo}.", { hi: t(hi), lo: t(lo) }));
  else if (hi != null) parts.push(tr(cfg, "High {hi}.", { hi: t(hi) }));

  const what = tr(cfg, dayFalls(f, i, now).kind);
  // From noon on what begins before 9 AM.
  const local = new Date(now + off * 1000);
  const hour = local.getUTCHours();
  const said = (code != null && !unsaid ? parts[0]! : "") + (pop != null && pop >= some ? what : "");
  const early = earlyNamed(earlyOf(f, dayKeyAt(now + 86_400_000, off)), hour, some, said, (x) => tr(cfg, x));
  const begins = (list: Early[]) => {
    const text = list.map((x, k) => {
      const day = withDay(hour) && k === 0 ? `${lang(cfg) === "es" ? " del" : ""} ${LONG_DAYS[lang(cfg)][(local.getUTCDay() + 1) % 7]}` : "";
      const vars = { p: x.p, what: tr(cfg, x.what), time: withArticle(clock(cfg, x.hour * 3_600_000, 0), { lang: lang(cfg), locale: "" }) + day };
      return tr(cfg, x.sure ? "{what} from {time}" : x.p >= 50 ? "{p}% chance of {what} from {time}" : x.what === "thunderstorms" ? "thunderstorms possible from {time}" : x.what === "heavy snow" ? "heavy snow possible from {time}" : "freezing rain possible from {time}", vars);
    }).join(", ");
    return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
  };
  if (pop == null) parts.push(tr(cfg, "No data on the chance of rain."));
  else if (pop >= some) {
    // The likeliest hour still ahead today.
    const end = (d.time[i + 1] ?? d.time[i]! + 86_400) * 1000;
    let best = -1;
    let bestPop = -1;
    f.hourly.time.forEach((ts, k) => {
      const ms = ts * 1000;
      const v = f.hourly.precipProb[fallsIn(f, k)];
      if (ms + 3_600_000 > now && ms < end && v != null && v > bestPop) {
        bestPop = v;
        best = ms;
      }
    });
    parts.push(
      // The Weather Service gives one chance for a block of hours: its first hour is no likelier than the rest.
      pop >= 40 && best > 0 && f.source !== "nws"
        ? tr(cfg, "{pop}% chance of {what}, most likely around {time}.", { pop, what, time: clock(cfg, best, off) })
        : tr(cfg, "{pop}% chance of {what}.", { pop, what }),
    );
  } else if (!unsaid && !early.grave.length && !early.plain) {
    // The same line as on the page (`NO_CHANCE`).
    parts.push(tr(cfg, pop < NO_CHANCE && !maybeWet(f, i, now) ? "No {what} expected." : "Little chance of {what}.", { what }));
  }
  // The dangers first: closed, a notification shows some forty letters.
  if (early.grave.length) parts.unshift(begins(early.grave));
  if (early.plain) parts.push(begins([early.plain]));
  const gust = d.gustMax[i];
  if (gust != null && gust >= 11) parts.push(tr(cfg, "Gusts to {wind}.", { wind: formatWind(gust, cfg.units.wind) }));
  const uv = d.uvMax[i];
  if (uv != null && uv >= 6) parts.push(tr(cfg, uv >= 8 ? "UV {uv} (very high)." : "UV {uv} (high).", { uv: Math.round(uv) }));
  // Spanish clock times end in a period ("3 p. m."), so a sentence ending in one mustn't get a second.
  return parts.map((p) => p.replace(/\.\.$/, ".")).join(" ");
}

/** Whether an alert keeps the briefing from promising dry weather: one that leads the page, a storm watch, or one of rain or snow for today. */
export const noDry = (a: WeatherAlert, now: number, offset: number): boolean => (!!slabLevel(a) || isStormWatch(a) || warnsOfWet(a, dayAhead(now, offset))) && !isOver(a, now);

/** The day before "2026-10-13". */
const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** Once a day, at or up to three hours after the chosen time on the device's clock, past midnight too. */
export async function checkBriefing(cfg: WatchConfig, io: ExtrasIO): Promise<AppNotification | null> {
  const opts = cfg.settings.briefing;
  if (!cfg.settings.enabled || !opts?.enabled) return null;
  const clockNow = io.localClock();
  const at = parseBriefingTime(opts.time);
  // Before today's time it can still be yesterday's turn: 11:58 PM is only noticed after midnight.
  const day = clockNow.minutes < at ? dayBefore(clockNow.day) : clockNow.day;
  const late = clockNow.minutes < at ? clockNow.minutes + 1440 - at : clockNow.minutes - at;
  if (late > BRIEFING_WINDOW_MIN || io.kvGet(BRIEFING_KEY) === day) return null;
  const place = homePlace(cfg);
  if (!place) return null;
  const f = await io.fetchForecast(place.lat, place.lon);
  // A list that can't be had, or may lack one, isn't "none". Where the weather service doesn't warn at all it says so, and the day is told as on the page.
  const alerts = await knownList(place, io);
  io.kvSet(BRIEFING_KEY, day);
  const n: AppNotification = { id: hashId(`briefing:${day}`), title: tr(cfg, "Today in {place}", { place: place.name }), body: briefingText(f, cfg, io.now(), !alerts || alerts.some((a) => noDry(a, io.now(), f.utcOffsetSeconds))), kind: "briefing" };
  await io.notify(n);
  return n;
}

/* ---------- Rain starting soon ---------- */

const RAIN_TITLE: Record<PrecipKind, [string, string]> = {
  rain: ["Rain starting in about {n} min", "Rain starting in a few minutes"],
  snow: ["Snow starting in about {n} min", "Snow starting in a few minutes"],
  mix: ["Rain or snow starting in about {n} min", "Rain or snow starting in a few minutes"],
};
const RAIN_WHAT: Record<PrecipKind, Record<RainIntensity, string>> = {
  rain: { light: "Light rain", moderate: "Moderate rain", heavy: "Heavy rain" },
  snow: { light: "Light snow", moderate: "Moderate snow", heavy: "Heavy snow" },
  mix: { light: "Light rain or snow", moderate: "Rain or snow", heavy: "Heavy rain or snow" },
};

/** "Rain starting in about 20 min" / "Light rain at Norman, OK, lasting about 45 min." */
export function rainNotification(
  cfg: WatchConfig,
  place: SavedPlace,
  o: { startsInMin: number; endsInMin: number | null; intensity: RainIntensity; horizonMin: number },
  kind: PrecipKind,
  startAt: number,
): AppNotification {
  const [soon, now] = RAIN_TITLE[kind];
  const title = o.startsInMin < 5 ? tr(cfg, now) : tr(cfg, soon, { n: roundMinutes(o.startsInMin) });
  const what = tr(cfg, RAIN_WHAT[kind][o.intensity]);
  const lasts = o.endsInMin == null ? null : o.endsInMin - o.startsInMin;
  const body =
    lasts == null
      ? tr(cfg, "{what} at {place}, lasting at least {h} hours.", { what, place: place.name, h: Math.max(1, Math.round((o.horizonMin - o.startsInMin) / 60)) })
      : tr(cfg, "{what} at {place}, lasting about {n} min.", { what, place: place.name, n: roundMinutes(Math.max(15, lasts)) });
  return { id: hashId(`rain:${place.id}:${Math.round(startAt / 900_000)}`), title, body, kind: "rain" };
}

/** At your location (homePlace): when rain is about to start, once per spell. */
export async function checkRainSoon(cfg: WatchConfig, io: ExtrasIO): Promise<AppNotification | null> {
  const opts = cfg.settings.rain;
  if (!cfg.settings.enabled || !opts?.enabled || !io.fetchNowcast) return null;
  const now = io.now();
  if (now - Number(io.kvGet(RAIN_CHECKED_KEY) ?? 0) < RAIN_EVERY_MS) return null;
  const place = homePlace(cfg);
  if (!place) return null;
  const nc = await io.fetchNowcast(place.lat, place.lon);
  io.kvSet(RAIN_CHECKED_KEY, String(now));
  const o = rainOutlook(nc.times, nc.precip, now);
  const lead = opts.leadMin || DEFAULT_RAIN.leadMin;
  if (!o || o.state !== "starting" || o.startsInMin == null || o.startsInMin > lead) return null;
  const last = readJson<{ at: number }>(io, RAIN_KEY, { at: 0 });
  if (now - last.at < RAIN_COOLDOWN_MS) return null;
  const startAt = now + o.startsInMin * 60_000;
  const n = rainNotification(cfg, place, { ...o, startsInMin: o.startsInMin }, precipKind(nc.tempC), startAt);
  io.kvSet(RAIN_KEY, JSON.stringify({ at: now }));
  await io.notify(n);
  return n;
}

/* ---------- Storms heading your way ---------- */

/** Title by what the radar sees; body with arrival time, hail and motion. `first`: one that gets here before it and wasn't told yet. */
export function stormNotification(cfg: WatchConfig, place: SavedPlace, s: IncomingStorm, first?: IncomingStorm): AppNotification {
  const when = (x: IncomingStorm) => ({ time: clockBy(clockAround(place), x.arrivesAt, lang(cfg), cfg.clock === "24"), n: roundMinutes(Math.max(1, x.etaMin)) });
  const vars = { place: place.name };
  const title = s.tvs
    ? tr(cfg, "Storm with rotation heading for {place}", vars)
    : (s.meso ?? 0) > 0 && s.level >= 3
      ? tr(cfg, "Rotating storm heading for {place}", vars)
      : (s.maxHailIn ?? 0) >= 1 || s.level === 2
        ? tr(cfg, "Hailstorm heading for {place}", vars)
        : tr(cfg, "Strong storm heading for {place}", vars);
  const parts = [isVague(s, s.etaMin) ? tr(cfg, maybeSoon(s.etaMin) ? "Near you within the hour, maybe soon." : "Near you within the hour.") : tr(cfg, "Arriving around {time} (in about {n} min).", when(s)).replace(/\.\.$/, ".")];
  const hail = (x: IncomingStorm) => {
    if (x.hailUnseen) return void parts.push(tr(cfg, "The radar is too far away to tell hail."));
    if (!x.maxHailIn || x.maxHailIn < 0.5) return;
    const size = inches(cfg) ? `${Math.round(x.maxHailIn * 100) / 100} in` : `${Math.round(x.maxHailIn * 25.4)} mm`;
    parts.push(tr(cfg, "Hail up to {size} possible.", { size }));
  };
  hail(s);
  if (s.speedKt >= 3) {
    parts.push(tr(cfg, "Moving {dir} at {speed}.", { dir: tr(cfg, compassWord(s.headingDeg)), speed: formatWind(s.speedKt / 1.943844, cfg.units.wind) }));
  }
  if (s.turns) parts.push(tr(cfg, "The radar sees it spinning."));
  if (s.tvs) parts.push(tr(cfg, "Watch for a tornado warning and be ready to take shelter."));
  // Last, with what it brings: it counts as told from here on. In between, its hail read as the other's.
  if (first) {
    const { tvs, meso, level, maxHailIn } = first;
    const line = tvs || ((meso ?? 0) > 0 && level >= 3)
      ? "A rotating storm gets here first, around {time} (in about {n} min)."
      : (maxHailIn ?? 0) >= 1 || level === 2
        ? "A hailstorm gets here first, around {time} (in about {n} min)."
        : isVague(first, first.etaMin)
          ? maybeSoon(first.etaMin) ? "A strong storm comes first, within the hour, maybe soon." : "A strong storm comes first, within the hour."
          : "A strong storm gets here first, around {time} (in about {n} min).";
    parts.push(tr(cfg, line, when(first)));
    hail(first);
    if (first.turns) parts.push(tr(cfg, "The radar sees it spinning."));
  }
  return { id: hashId(`storm:${spotOf(place)}:${s.id}`), title, body: parts.join(" "), kind: "storm" };
}

/** How dangerous the radar makes a storm look: a tornado signature over everything, then the tracker's level. */
const stormDanger = (s: IncomingStorm) => (s.tvs ? TORNADO_SIGNATURE : dangerWith(s.level, !!s.hailUnseen, s.maxDbz));

const TORNADO_SIGNATURE = 10;

/** When a storm was announced and how dangerous it looked then; only the time, from versions before that was kept. */

/**
 * The storm to tell a place about: of the soonest and those more dangerous than
 * what was announced, the most dangerous, of equal ones the first to come. The
 * next check may be 15 minutes off: an ordinary storm on its way must not keep
 * a tornado signature behind it quiet that long, nor one it develops itself. `told` is how dangerous a storm looked when it was
 * announced, null when it wasn't.
 */
export function stormToAnnounce(storms: readonly IncomingStorm[], told: (s: IncomingStorm) => number | null): IncomingStorm | undefined {
  const before = storms.map(told);
  const most = Math.max(...before.map((d) => d ?? -1));
  const news = storms.filter((s, i) => {
    const was = before[i];
    if (was != null) return was < TORNADO_SIGNATURE && stormDanger(s) >= TORNADO_SIGNATURE;
    return i === 0 || stormDanger(s) > most;
  });
  return news.sort((a, b) => stormDanger(b) - stormDanger(a))[0];
}

/** For each watched place, a strong storm arriving within the hour (see stormToAnnounce), each announced once. */
export async function checkStorms(cfg: WatchConfig, io: ExtrasIO): Promise<AppNotification[]> {
  const fetchStorms = io.fetchIncomingStorms;
  if (!cfg.settings.enabled || !cfg.settings.storms?.enabled || !fetchStorms) return [];
  const now = io.now();
  const seen = readJson<Record<string, Note>>(io, STORMS_KEY, {});
  const sent: AppNotification[] = [];
  for (const place of watchedPlaces(cfg)) {
    // Not of one that is most likely only rain, in mild weather (lib/storm-word): half of these notifications came for nothing.
    const storms: IncomingStorm[] = (await fetchStorms(place.lat, place.lon).catch(() => [])).filter((x) => !x.quiet);
    const told = (x: IncomingStorm) => {
      // Also under the name another radar gives it: which one stands for the storm can change from look to look.
      const before = [x.id, ...(x.also ?? [])].flatMap((id) => toldOf(seen, place, `:${id}`, now, STORM_REPEAT_MS));
      return before.length ? Math.max(...before.map((v) => (Array.isArray(v) ? v[1] : stormDanger(x)))) : null;
    };
    const s = stormToAnnounce(storms, told);
    if (!s) continue;
    // The soonest may be here before the next check: one notification names both.
    const first = storms[0] !== s && told(storms[0]!) == null ? storms[0] : undefined;
    const n = stormNotification(cfg, place, s, first);
    if (!(await shown(io, n))) continue;
    sent.push(n);
    for (const x of first ? [s, first] : [s]) for (const id of [x.id, ...(x.also ?? [])]) seen[`${place.id}:${id}`] = [now, stormDanger(x), spotOf(place)];
    io.kvSet(STORMS_KEY, JSON.stringify(seen));
  }
  for (const [k, v] of Object.entries(seen)) if (now - notedAt(v) > 6 * 3_600_000) delete seen[k];
  io.kvSet(STORMS_KEY, JSON.stringify(seen));
  return sent;
}

/* ---------- Activity on your reports ---------- */

export function activityNotification(cfg: WatchConfig, a: ActivityItem): AppNotification {
  const who = a.actor.displayName || a.actor.username;
  const what = a.postPreview.length > 60 ? `${a.postPreview.slice(0, 57)}…` : a.postPreview;
  if (a.kind === "confirm") {
    return {
      id: hashId(`activity:${a.id}`),
      title: tr(cfg, "{who} confirmed your report", { who }),
      body: what ? `“${what}”` : tr(cfg, "Your report is being confirmed by spotters nearby."),
      kind: "activity",
    };
  }
  if (a.kind === "nws") {
    const counts = tr(cfg, "It matches an official NWS storm report and counts as {n} confirmations.", { n: NWS_BONUS });
    return {
      id: hashId(`activity:${a.id}`),
      title: tr(cfg, "The NWS confirmed your report"),
      body: what ? `“${what}” ${counts}` : counts,
      kind: "activity",
    };
  }
  const text = (a.text ?? "").replace(/\s+/g, " ").trim();
  return {
    id: hashId(`activity:${a.id}`),
    title: tr(cfg, "{who} commented on your report", { who }),
    body: text.length > 140 ? `${text.slice(0, 137)}…` : text,
    kind: "activity",
  };
}

/** Confirmations and comments since the last check, at most 5 at once (then one summary). */
export async function checkActivity(cfg: WatchConfig, io: ExtrasIO): Promise<AppNotification[]> {
  if (!cfg.settings.enabled || !cfg.settings.activity?.enabled || !cfg.community?.username || !io.fetchActivity) return [];
  const now = io.now();
  const raw = io.kvGet(ACTIVITY_KEY);
  // First run: start from now instead of announcing old activity.
  if (!raw) {
    io.kvSet(ACTIVITY_KEY, String(now));
    return [];
  }
  const items = (await io.fetchActivity(Number(raw) || now)).sort((a, b) => a.at - b.at);
  const latest = items.reduce((m, a) => Math.max(m, a.at), Number(raw) || 0);
  io.kvSet(ACTIVITY_KEY, String(Math.max(latest, Number(raw) || 0)));
  if (!items.length) return [];
  const sent: AppNotification[] = [];
  if (items.length > 5) {
    const n: AppNotification = {
      id: hashId(`activity:batch:${latest}`),
      title: translatePlural(lang(cfg), items.length, "{n} new reaction to your reports", "{n} new reactions to your reports"),
      body: tr(cfg, "Open Storm Central to see who confirmed or commented."),
      kind: "activity",
    };
    await io.notify(n);
    return [n];
  }
  for (const a of items) {
    const n = activityNotification(cfg, a);
    await io.notify(n);
    sent.push(n);
  }
  return sent;
}
