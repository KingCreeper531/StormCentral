/**
 * What a browser shows for a message from our server. It must always be something: Apple takes the permission away from a
 * web app that is woken and shows nothing. So this never comes back empty, and never fails.
 *
 * It goes by the same rules as the page's own check (alerting/told.ts and engine.ts) and by the same list of what was
 * told. What isn't news is said again without a sound, in place of what was shown before:
 *
 *   for a place here, and news        the warning, with a sound
 *   for a place here, told before     the same notification, as it is now, silently
 *   only close to a place             that it's close, and that the place isn't in it, silently; with a sound the first
 *                                     time a tornado warning is that close
 *   too late, or not listed any more  until when it was, silently
 *
 * It never says that a warning is over: what says so can be about another part of it. Each notification names its end.
 */
import { alertCategory, idOf, isWanted, warningNotification } from "../alerting/engine";
import { clockBy, clockOf, hashId } from "../alerting/format";
import { dangerLevel, endOf, eventOf, isOver, LEVELS, newsFor, remember, type Spots, type Told } from "../alerting/told";
import { forget } from "../alerting/told-more";
import type { SavedPlace, WatchConfig } from "../alerting/types";
import { heardAlready, isLookedAt, spotFor, takeOverTold, watchedPlaces } from "../alerting/watch";
import { readAlerts, type RawAlertFeature } from "../alerts";
import type { WeatherAlert } from "../api/types";
import { translator, type Translator } from "../i18n/core";
import { alertName } from "../i18n/alert-name";
import { isMilder } from "../alerting/said";
import { hasRisen, noteSurge } from "../alerting/surge-again";
import { floodRang, isQuietFlood, noteRang } from "../alerting/quiet-floods";
import { covers, kmToEdge, LATE_MS, readPush, type PushMessage } from "./message";
import type { Heard, PushConfig, Store } from "./store";
import { zoneKey, zonesFor } from "./zones";
import { midnightWords } from "../midnight";

export interface NoteData {
  /** Safari has no tags: those with the same one are closed before it is shown again. */
  tag: string;
  at: number;
  /** When what it says is out of date (ms). */
  ends?: number;
  place?: Pick<SavedPlace, "name" | "lat" | "lon" | "country" | "example">;
}
export interface Note {
  title: string;
  body: string;
  silent: boolean;
  /** Stays until somebody has seen to it, where the browser can do that. */
  stay?: boolean;
  data: NoteData;
  /** Notifications this one takes the place of, besides one with its own tag. */
  instead?: string[];
}

export interface TellIO {
  now(): number;
  /** The time by our server's clock; null without an answer. This device's may be wrong. */
  serverTime(): Promise<number | null>;
  store: Store;
  /** What's listed for a point right now, asked of the National Weather Service itself, at `now` (this device's own clock may be wrong); null without an answer. */
  alertsAt(p: SavedPlace, now: number): Promise<WeatherAlert[] | null>;
  /** The tags of the notifications that are still there, with what they say. */
  showing(): Promise<{ tag: string; title: string; body: string }[]>;
}

/** The alerts in the weather service's answer that are on at `now`; null with one in it that can't be read, for that may be the one looked for. */
export const listedIn = (answer: { features: RawAlertFeature[] }, now: number): WeatherAlert[] | null => {
  const { alerts, unread } = readAlerts(answer.features, now);
  return unread.length ? null : alerts;
};

/** As the page names them (alerting/notify-web.ts). */
export const tagOf = (id: number) => `stormcentral-${id}`;
const tagFor = (event: string, level: number, spot: string) => tagOf(hashId(idOf({ event, level }, spot)));
const nearTag = (event: string) => tagOf(hashId(`near:${event}`));
/** In what was heard, beside the places: that it's close to one. */
const nearKey = (event: string) => `${event}@ near`;

type Warn = Extract<PushMessage, { kind: "warn" }>;

const engineConfig = (cfg: PushConfig): WatchConfig => ({ ...cfg, rules: [], drone: { altitudeM: 0, profileId: "" } });

/** The example's name when it's the only place there is: it isn't called theirs (alerting/named-place.ts). */
function onlyExample(cfg?: PushConfig): string | null {
  const [place, ...more] = cfg ? watchedPlaces(cfg) : [];
  return place?.example && !more.length ? place.name : null;
}

/** For when nothing more can be said. With a sound: it may be for a place here. */
const unknown = (t: Translator, now: number, a?: WeatherAlert, cfg?: PushConfig): Note => ({
  title: onlyExample(cfg) ? (a ? t("{event} near {place}", { event: alertName(t.lang, a), place: onlyExample(cfg)! }) : t("New weather alert near {place}", { place: onlyExample(cfg)! })) : a ? t("{event} near one of your places", { event: alertName(t.lang, a) }) : t("New weather alert near one of your places"),
  body: t("Open Storm Central to see whether it's for you."),
  silent: false,
  data: { tag: a ? nearTag(a.id) : tagOf(hashId("unknown")), at: now },
});

/** "about 3 miles", or "less than a mile". */
function away(km: number, miles: boolean, t: Translator): string {
  const n = Math.round(miles ? km / 1.609344 : km);
  if (n < 1) return miles ? t("less than a mile") : t("less than a kilometer");
  return miles ? t.plural(n, "about {n} mile", "about {n} miles") : t.plural(n, "about {n} kilometer", "about {n} kilometers");
}

/** "About 2 miles", as `away` says it: with a tornado warning's edge this close, what to do may change within minutes. A home hears that about once in six years. */
const TORNADO_KM = 4;

/** It touches the map square of a place, and the place isn't in it. True, and mostly nothing to be afraid of. */
function closeBy(m: Warn, places: SavedPlace[], cfg: PushConfig, t: Translator, first: boolean): Note {
  const far = places.map((place) => ({ place, km: m.rings ? kmToEdge(m.rings, place) : 0 })).sort((a, b) => a.km - b.km)[0]!;
  const vars = { place: far.place.name, event: alertName(t.lang, m.alert) };
  const tornado = !!m.rings && far.km <= TORNADO_KM && alertCategory(m.alert.event) === "tornado" && isWanted(m.alert, cfg.settings);
  return {
    title: t("{event} near {place}", vars),
    body: [
      m.rings ? t("{place} isn't in it. Its edge is {distance} away.", { ...vars, distance: away(far.km, cfg.units.distance !== "km", t) }) : t("This part of it is for a county or zone next door to {place}.", vars),
      tornado ? t("Storms can change course: keep an eye on it, and be ready to take shelter.") : t("Storms can change course, so keep an eye on the radar."),
    ].join(" "),
    silent: !(tornado && first),
    data: { tag: nearTag(m.event), at: m.at, ends: endOf(m.alert, m.at), place: far.place },
  };
}

async function decide(m: Warn, cfg: PushConfig, io: TellIO, now: number, told: Told, spots: Spots, heard: Heard): Promise<Note[]> {
  const t = translator(cfg.lang ?? "en");
  const late = now - m.at > LATE_MS;
  const places = watchedPlaces(cfg);
  if (!places.length) return [unknown(t, now, m.alert)];
  const config = engineConfig(cfg);
  takeOverTold(cfg, told, spots, now);
  const levelAt = (event: string, p: SavedPlace) => told.levels[`${event}@${p.id}`] ?? 0;
  const key = (p: SavedPlace) => `${m.event}@${p.id}`;

  /** The warning at a place, in place of whatever was shown of it before. */
  const note = (event: string, a: WeatherAlert, place: SavedPlace, level: number, silent: boolean): Note => {
    // All that is known to be on there, for the advice when it's two dangers at once.
    const listed = Object.entries(heard).filter(([k, h]) => k.endsWith(`@${place.id}`) && !isOver(h.alert, now)).map(([, h]) => h.alert);
    // By where the place was when it was told: "My location" moves on. Not when that is another place's by now.
    const spot = spotFor(spots, event, place, places);
    const { title, body } = warningNotification({ a, event, level }, listed.includes(a) ? listed : [...listed, a], place, spot, now, config);
    const names = [...new Set([event, a.id, ...(a.references ?? [])])];
    const before = names.flatMap((name) => LEVELS.filter((l) => l <= level).map((l) => tagFor(name, l, spot)));
    return { title, body, silent, stay: true, data: { tag: tagFor(event, level, spot), at: m.at, ends: endOf(a, now), place }, instead: [...before, nearTag(event)] };
  };

  const showing = await io.showing().catch(() => []);
  /**
   * The others that are still there, where they'd say something else by now: of a tornado and a flash flood warning each
   * names the other, and says what goes for both only while both are on. No message comes when one of them runs out.
   */
  const also = t("{event} also in effect.", { event: "\0" }).split("\0").find((s) => s.length > 1)!;
  const others = (told: readonly Note[]): Note[] =>
    places.flatMap((place) =>
      Object.entries(heard).flatMap(([k, h]) => {
        const event = k.slice(0, -place.id.length - 1);
        if (!k.endsWith(`@${place.id}`) || isOver(h.alert, now)) return [];
        const again = note(event, h.alert, place, levelAt(event, place), true);
        const shown = !told.some((n) => n.data.tag === again.data.tag) && showing.find((x) => x.tag === again.data.tag);
        // Only for that: what the page has said since may be newer than what was sent here.
        return shown && (shown.body.includes(also) || again.body.includes(also)) && shown.body !== again.body ? [again] : [];
      }),
    );

  const zones = m.rings ? {} : await zonesFor(places, io.store, now).catch((): Record<string, string[]> => ({}));
  /** Where it is for a place here, and as the newest message about that has it: this one may have been overtaken on its way. */
  const here: { place: SavedPlace; a: WeatherAlert }[] = [];
  /** Places it was for, and that this message isn't about: another part of the same warning is, or the outline has moved on. */
  const before: typeof here = [];
  for (const place of places) {
    const known = heard[key(place)];
    if (known && Date.parse(known.alert.sent) > Date.parse(m.alert.sent)) here.push({ place, a: known.alert });
    // Where the zones can't be asked for, it's taken to be for the place: our server only sends it to that corner of the map.
    else if (covers(m, place, zones[zoneKey(place)]) !== false) here.push({ place, a: m.alert });
    else if (known) before.push({ place, a: known.alert });
  }

  if (!here.length) {
    // Nothing new for them. It isn't said that it's over there, or has left: that would take more than this to be sure.
    const on = before.filter((x) => !isOver(x.a, now));
    if (on.length) {
      const kept = on.map((x) => note(m.event, x.a, x.place, levelAt(m.event, x.place), true));
      return [...others(kept), ...kept];
    }
    const first = !heard[nearKey(m.event)];
    heard[nearKey(m.event)] = { alert: m.alert, ends: endOf(m.alert, now) };
    return [...others([]), closeBy(m, places, cfg, t, first)];
  }

  const names = here.map((x) => x.place.name).join("; ");
  const event = alertName(t.lang, m.alert);
  const past = (body: string): Note[] => [{ title: t("Came late: {event} for {places}", { event, places: names }), body, silent: true, data: { tag: nearTag(m.event), at: m.at, ends: now + 12 * 3_600_000, place: here[0]!.place } }];
  // It waited for a device that was off, and may have been cancelled or extended since. The list knows.
  if (late) {
    const listed = await io.alertsAt(here[0]!.place, now).catch(() => null);
    const same = listed?.find((a) => a.id === m.alert.id || eventOf(a, (name) => told.ends[`${name}@${here[0]!.place.id}`]) === m.event || a.references?.includes(m.alert.id));
    if (same) for (const x of here) if (x.a === m.alert) x.a = same;
    if (listed && !same && !isOver(m.alert, now)) return past(t("It isn't on the National Weather Service's list right now. Open Storm Central to see what is on."));
  }
  const on = here.filter((x) => !isOver(x.a, now));
  if (!on.length) {
    const ended = here[0]!.a.ends ?? here[0]!.a.expires;
    const time = clockBy(clockOf(here[0]!.place), Date.parse(ended), t.lang, cfg.clock === "24").replace(/^(12 AM|12 a\. m\.|00:00)/, midnightWords(null, t.lang));
    // "4:45 p. m.." in Spanish.
    return past(t("It was in effect until {time}. Open Storm Central to see what is on now.", { time }).replace("..", "."));
  }

  const loud: Note[] = [];
  const quiet: Note[] = [];
  /** Once the list didn't come it isn't asked for again: a warning can't wait. */
  let asks = true;
  for (const { place, a } of on) {
    heard[key(place)] = { alert: a, ends: endOf(a, now) };
    const news = isWanted(a, cfg.settings) ? newsFor(told, [a], place.id, now, dangerLevel, hasRisen)[0] : undefined;
    const heardOf = !!news && heardAlready(told, m.event, news.level, place, places, now);
    // One's own or a saved place says it. (Something always has to be shown: alone, the town on the screen does.)
    if (isLookedAt(place) && on.some((x) => !isLookedAt(x.place))) {
      if (heardOf) for (const name of [m.event, news.event]) remember(told, { ...news, event: name });
      continue;
    }
    if (news && heardOf) {
      for (const name of [m.event, news.event]) remember(told, { ...news, event: name });
      quiet.push(note(m.event, a, place, news.level, true));
      spots[key(place)] ??= spotFor(spots, m.event, place, places);
    } else if (news) {
      // By our server's name for it: a warning without a number goes on under the id of its first message.
      for (const name of [m.event, news.event]) remember(told, { ...news, event: name });
      // Without a sound only by the list: a browser isn't told of every end, and another flood warning may be over by now.
      const listed = asks && a.event === "Flood Warning" && floodRang(told, place.id, now) ? ((await io.alertsAt(place, now).catch(() => null)) ?? (asks = false, null)) : null;
      const quietly = isQuietFlood({ ...news, event: m.event }, !!m.rings, listed, told, now) || isMilder(a, told.ends, place.id);
      if (!quietly) for (const name of [m.event, news.event]) for (const rings of [noteRang, noteSurge]) rings(told, { ...news, event: name }, now);
      (quietly ? quiet : loud).push(note(m.event, a, place, news.level, quietly));
      spots[key(place)] = spotFor(spots, m.event, place, places);
    } else quiet.push(note(m.event, a, place, levelAt(m.event, place), true));
  }
  // One sound for one warning, however many places it's for. The last one shown is on top.
  loud.slice(1).forEach((n) => (n.silent = true));
  return [...others([...quiet, ...loud]), ...quiet, ...loud.reverse()];
}

/**
 * What time it is, at least. This device's clock may be wrong, and a fast one would end a warning that goes on. So a
 * message that seems late is a reason to ask our server; without an answer it's as if it had just been sent.
 */
async function rightTime(sentAt: number, io: TellIO): Promise<number> {
  const own = io.now();
  if (own >= sentAt - LATE_MS && own - sentAt <= LATE_MS) return own;
  const server = await io.serverTime().catch(() => null);
  if (server != null) return Math.max(server, sentAt);
  return sentAt;
}

/** "December 9", or nothing where that isn't known. */
const day = (at: number, t: Translator) => new Date(at).toLocaleDateString(t.locale, { month: "long", day: "numeric" });

/**
 * Everything a message leads to, to be shown in this order. `later` notes what was told, once it has been shown. `sure`:
 * a time that has certainly come, to close by what has ended: when our server sent this, or what its clock says.
 */
export async function notesFor(json: string | undefined, io: TellIO): Promise<{ notes: Note[]; later: () => Promise<void>; sure?: number }> {
  const nothing = async () => {};
  const now = io.now();
  const cfg = await io.store.get("config").catch(() => undefined);
  const t = translator(cfg?.lang ?? "en");
  const m = readPush(json);
  try {
    if (m.kind === "test") {
      return {
        notes: [{ title: t("Storm Central: test"), body: t("This is only a test. Warnings from our server can reach this device."), silent: false, data: { tag: tagOf(hashId("push-test")), at: now } }],
        later: async () => {
          const state = await io.store.get("state");
          if (state) await io.store.set("state", { ...state, test: { at: m.at, took: Math.max(0, now - m.at) } });
        },
      };
    }
    if (m.kind === "check") {
      const state = await io.store.get("state").catch(() => undefined);
      const last = Math.max(state?.registeredAt ?? 0, state?.heardAt ?? 0);
      // Not those the NWS doesn't warn for: our server watches nobody else.
      const zones = await io.store.get("zones").catch(() => undefined);
      const names = cfg ? watchedPlaces(cfg).filter((p) => zones?.[zoneKey(p)]?.length !== 0).map((p) => p.name).join("; ") : "";
      return {
        notes: [{ title: t("Warnings are still on"), body: [t("Nothing is happening. This is only a check that this device can be reached."), last ? t("Before this, the last contact was on {day}.", { day: day(last, t) }) : "", names && t("Warnings come for {places}. Is that still right? Open Alerts in the settings to change it.", { places: names })].filter(Boolean).join(" "), silent: true, data: { tag: tagOf(hashId("push-check")), at: now, ends: now + 86_400_000 } }],
        later: nothing,
      };
    }
    if (m.kind === "look" || !cfg) return { notes: [unknown(t, now, m.kind === "look" ? undefined : m.alert, cfg)], later: nothing };
    const told: Told = (await io.store.get("told")) ?? { ends: {}, levels: {} };
    const spots: Spots = (await io.store.get("spots")) ?? {};
    const heard: Heard = (await io.store.get("heard")) ?? {};
    const right = await rightTime(m.at, io);
    const notes = await decide(m, cfg, io, right, told, spots, heard);
    return {
      sure: right - m.at > LATE_MS ? right : m.at,
      notes: notes.length ? notes : [unknown(t, now, m.alert, cfg)],
      later: async () => {
        forget(told, right, spots, told.rang ?? {});
        for (const [event, h] of Object.entries(heard)) if (h.ends < right) delete heard[event];
        await io.store.set("told", told);
        await io.store.set("spots", spots);
        await io.store.set("heard", heard);
      },
    };
  } catch {
    return { notes: [unknown(t, now, m.kind === "warn" ? m.alert : undefined, cfg)], later: nothing };
  }
}
