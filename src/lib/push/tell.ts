/**
 * What a browser shows for a message from our server. It must always be something: Apple takes the permission away from a
 * web app that is woken and shows nothing. So this never comes back empty, and never fails.
 *
 * It goes by the same rules as the page's own check (alerting/told.ts and engine.ts) and by the same list of what was
 * told. What isn't news is said again without a sound, in place of what was shown before:
 *
 *   for a place here, and news        the warning, with a sound
 *   for a place here, told before     the same notification, as it is now, silently
 *   only close to a place             that it's close, and that the place isn't in it, silently
 *   over, or it has left the place    that, silently
 */
import { idOf, isWanted, warningNotification } from "../alerting/engine";
import { hashId } from "../alerting/format";
import { forget, isOver, LEVELS, newsFor, remember, type Told } from "../alerting/told";
import type { SavedPlace, WatchConfig } from "../alerting/types";
import { watchedPlaces } from "../alerting/watch";
import { calledEvent } from "../alerts";
import type { WeatherAlert } from "../api/types";
import { translator, type Translator } from "../i18n/core";
import { eventName } from "../i18n/nws-events";
import { covers, kmToEdge, LATE_MS, readPush, type PushMessage } from "./message";
import type { Heard, PushConfig, Store } from "./store";
import { zoneKey, zonesFor } from "./zones";

export interface NoteData {
  /** Safari has no tags: those with the same one are closed before it is shown again. */
  tag: string;
  at: number;
  /** When what it says is out of date (ms). */
  ends?: number;
  place?: Pick<SavedPlace, "name" | "lat" | "lon">;
}
export interface Note {
  title: string;
  body: string;
  silent: boolean;
  data: NoteData;
  /** Notifications this one takes the place of, besides one with its own tag. */
  instead?: string[];
}

export interface TellIO {
  now(): number;
  store: Store;
  /** What's listed for a point right now, asked of the National Weather Service itself; null without an answer. */
  alertsAt(p: SavedPlace): Promise<WeatherAlert[] | null>;
  /** The tags of the notifications that are still there, with what they say. */
  showing(): Promise<{ tag: string; title: string; body: string }[]>;
}

/** As the page names them (alerting/notify-web.ts). */
export const tagOf = (id: number) => `stormcentral-${id}`;
const tagFor = (event: string, level: number, place: SavedPlace) => tagOf(hashId(idOf({ event, level }, place)));
const nearTag = (event: string) => tagOf(hashId(`near:${event}`));

type Warn = Extract<PushMessage, { kind: "warn" }>;

const engineConfig = (cfg: PushConfig): WatchConfig => ({ ...cfg, rules: [], drone: { altitudeM: 0, profileId: "" } });

/** For when nothing more can be said. With a sound: it may be for a place here. */
const unknown = (t: Translator, now: number, a?: WeatherAlert): Note => ({
  title: a ? t("{event} near one of your places", { event: eventName(t.lang, calledEvent(a)) }) : t("New weather alert near one of your places"),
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

/** It touches the map square of a place, and the place isn't in it. True, and nothing to be afraid of. */
function closeBy(m: Warn, places: SavedPlace[], cfg: PushConfig, t: Translator): Note {
  const far = places.map((place) => ({ place, km: m.rings ? kmToEdge(m.rings, place) : 0 })).sort((a, b) => a.km - b.km)[0]!;
  const vars = { place: far.place.name, event: eventName(t.lang, calledEvent(m.alert)) };
  return {
    title: t("{event} near {place}", vars),
    body: [
      m.rings ? t("{place} isn't in it. Its edge is {distance} away.", { ...vars, distance: away(far.km, cfg.units.distance !== "km", t) }) : t("It's for a county or zone next door. {place} isn't in it.", vars),
      t("Storms can change course, so keep an eye on the radar."),
    ].join(" "),
    silent: true,
    data: { tag: nearTag(m.event), at: m.at, ends: Date.parse(m.alert.ends ?? m.alert.expires), place: far.place },
  };
}

async function decide(m: Warn | Extract<PushMessage, { kind: "over" }>, cfg: PushConfig, io: TellIO, told: Told, heard: Heard): Promise<Note[]> {
  const t = translator(cfg.lang ?? "en");
  const now = io.now();
  const places = watchedPlaces(cfg);
  const known = heard[m.event];
  if (!places.length) return [unknown(t, now, m.alert)];

  const levelAt = (p: SavedPlace) => (told.ends[`${m.event}@${p.id}`] == null ? null : (told.levels[`${m.event}@${p.id}`] ?? 0));
  const toldAt = places.filter((p) => levelAt(p) != null);
  const its = (p: SavedPlace) => LEVELS.filter((l) => l <= (levelAt(p) ?? 0)).map((l) => tagFor(m.event, l, p));
  const event = eventName(t.lang, calledEvent(m.alert));
  const warned = engineConfig(cfg);

  /** It's over: everywhere here, or only at `gone`, which it has left. */
  const ended = (gone: SavedPlace[], over: boolean): Note[] => {
    const told = gone.filter((p) => levelAt(p) != null);
    if (!told.length) {
      const place = gone[0]!;
      return [{ title: t("{event} near {place}", { event, place: place.name }), body: t("This one is no longer in effect. Others may be."), silent: true, data: { tag: nearTag(m.event), at: m.at, ends: now + LATE_MS, place } }];
    }
    return told.map((place) => ({
      title: t("{event}: {place}", { event, place: place.name }),
      body: over ? t("This one is no longer in effect. Others may be.") : t("It no longer covers {place}. Others may.", { place: place.name }),
      silent: true,
      data: { tag: its(place).at(-1)!, at: m.at, ends: now + LATE_MS, place },
      instead: [...its(place), nearTag(m.event)],
    }));
  };

  // Overtaken on the way here by a later one: what that said still goes.
  const old = !!known && Date.parse(known.alert.sent) > Date.parse(m.alert.sent);
  if (m.kind === "over") {
    if (!old) {
      delete heard[m.event];
      return ended(toldAt.length ? toldAt : places.slice(0, 1), true);
    }
  }
  let alert = old ? known.alert : m.alert;
  let inside: SavedPlace[];
  if (old) inside = places.filter((p) => known.places.includes(p.id));
  else {
    const { rings, zones } = m as Warn;
    const placeZones = rings ? {} : await zonesFor(places, io.store, now).catch((): Record<string, string[]> => ({}));
    const at = places.map((p) => ({ p, in: covers({ rings, zones }, p, placeZones[zoneKey(p)]) }));
    // Where the zones can't be asked for, it's taken to be for the place: our server only sends it to that corner of the map.
    inside = at.filter((x) => x.in !== false).map((x) => x.p);
  }

  // It waited for a device that was off, and may have been cancelled since. The list knows.
  if (inside.length && now - m.at > LATE_MS) {
    const listed = await io.alertsAt(inside[0]!).catch(() => null);
    const same = listed?.find((a) => newsFor({ ends: { ...told.ends }, levels: {} }, [a], "", now).some((n) => n.event === m.event) || a.id === alert.id);
    if (same) alert = same;
    else if (listed) return ended(inside, true);
  }
  if (isOver(alert, now)) return ended(inside.length ? inside : places.slice(0, 1), true);

  if (!old) heard[m.event] = { alert, places: inside.map((p) => p.id), ends: Date.parse(alert.ends ?? alert.expires) };
  if (!inside.length) {
    const left = toldAt.filter((p) => told.ends[`${m.event}@${p.id}`]! > now);
    if (left.length) return ended(left, false);
    return m.kind === "warn" ? [closeBy(m, places, cfg, t)] : ended(places.slice(0, 1), true);
  }

  const wanted = isWanted(alert, cfg.settings);
  const showing = await io.showing().catch(() => []);
  const loud: Note[] = [];
  const quiet: Note[] = [];
  for (const place of inside) {
    /** All that is known to be on at this place, for the advice when it's two dangers at once. */
    const listed = Object.values(heard).filter((h) => h.places.includes(place.id) && !isOver(h.alert, now)).map((h) => h.alert);
    const note = (event: string, a: WeatherAlert, level: number, silent: boolean): Note => {
      const { title, body } = warningNotification({ a, event, level }, listed, place, now, warned);
      const tags = LEVELS.filter((l) => l <= level).map((l) => tagFor(event, l, place));
      return { title, body, silent, data: { tag: tagFor(event, level, place), at: m.at, ends: Date.parse(a.ends ?? a.expires), place }, instead: [...tags, nearTag(event)] };
    };
    const news = newsFor(told, [alert], place.id, now).find(() => wanted);
    if (news) {
      remember(told, news);
      loud.push(note(news.event, alert, news.level, false));
    } else quiet.push(note(m.event, alert, levelAt(place) ?? 0, true));
    // The other one of a tornado and a flash flood warning says so too, if it's still there.
    for (const [other, h] of Object.entries(heard)) {
      if (other === m.event || !h.places.includes(place.id) || isOver(h.alert, now)) continue;
      const again = note(other, h.alert, told.levels[`${other}@${place.id}`] ?? 0, true);
      const shown = showing.find((s) => s.tag === again.data.tag);
      if (shown && (shown.title !== again.title || shown.body !== again.body)) quiet.push(again);
    }
  }
  // One sound for one warning, however many places it's for. The last one shown is on top.
  loud.slice(1).forEach((n) => (n.silent = true));
  return [...quiet, ...loud.reverse()];
}

/** Everything a message leads to, to be shown in this order. `later` notes what was told, once it has been shown. */
export async function notesFor(json: string | undefined, io: TellIO): Promise<{ notes: Note[]; later: () => Promise<void> }> {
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
      const names = cfg ? watchedPlaces(cfg).map((p) => p.name).join("; ") : "";
      return {
        notes: [{ title: t("Warnings are still on"), body: t("Nothing is happening. This only checks that this device can be reached ({places}).", { places: names }), silent: true, data: { tag: tagOf(hashId("push-check")), at: now, ends: now + 86_400_000 } }],
        later: nothing,
      };
    }
    if (m.kind === "look" || !cfg) return { notes: [unknown(t, now, m.kind === "look" ? undefined : m.alert)], later: nothing };
    const told: Told = (await io.store.get("told")) ?? { ends: {}, levels: {} };
    const heard: Heard = (await io.store.get("heard")) ?? {};
    const notes = await decide(m, cfg, io, told, heard);
    return {
      notes: notes.length ? notes : [unknown(t, now, m.alert)],
      later: async () => {
        forget(told, now);
        for (const [event, h] of Object.entries(heard)) if (h.ends < now) delete heard[event];
        await io.store.set("told", told);
        await io.store.set("heard", heard);
      },
    };
  } catch {
    return { notes: [unknown(t, now, m.kind === "warn" || m.kind === "over" ? m.alert : undefined)], later: nothing };
  }
}
