import { baseRank } from "../alerts";
import { HttpError } from "../api/http";
import type { AlertsResponse, WeatherAlert } from "../api/types";
import { warnedByCanada } from "../canada";
import { canadaAdvice, canadaRank, canadaSeverity } from "../canada-advice";
import { canadaZone, type CanadaLang } from "../canada-details";
import { geometryContains, type LatLon } from "../geo";
import { knownIn48 } from "../us-outline";
import { canadaListOrLast, holds, type CanadaList, type EcccFeature } from "./canada-list";
import { isPast, trueNow } from "./true-time";
import type { Feed } from "./types";
import { badParams, parseLatLon } from "./upstream";

/** Every watch of Canada's stands above its advisories and statements, unlike some of the weather service's (LATER in alerts.ts). */
const WATCH = 24;

const capital = (s: string) => s.replace(/^\p{L}/u, (c) => c.toUpperCase());
/** "Snow Squall Warning": English, for the rules that go by a kind's name. What people read is `said`. */
const kindOf = (name: string) => name.trim().replace(/(^|\s)(\p{L})/gu, (_, space: string, c: string) => space + c.toUpperCase());

/** An ISO time as the place's clocks show it ("2026-12-24T18:00:00-05:00"): notifications go by the offset written there. */
export function inZone(iso: string, zone: string): string {
  const t = Date.parse(iso);
  const name = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longOffset" }).formatToParts(t).find((p) => p.type === "timeZoneName")!.value;
  const [, sign = "+", h = "00", m = "00"] = /GMT([+-])(\d\d):(\d\d)/.exec(name) ?? [];
  const off = (sign === "-" ? -1 : 1) * (Number(h) * 60 + Number(m)) * 60_000;
  return `${new Date(t + off).toISOString().slice(0, 19)}${sign}${h}:${m}`;
}

function alertOf({ id, properties: p }: EcccFeature, at: LatLon, lang: CanadaLang): WeatherAlert | null {
  const [sent, end] = [Date.parse(p.publication_datetime ?? ""), Date.parse(p.event_end_datetime || p.expiration_datetime || "")];
  if (!id || !p.alert_name_en || !Number.isFinite(sent)) return null;
  const zone = canadaZone(at, p.province);
  const time = (t: number) => inZone(new Date(t).toISOString(), zone);
  const event = kindOf(p.alert_name_en);
  const begins = Date.parse(p.validity_datetime ?? "");
  const severity = canadaSeverity(p.risk_colour_en);
  const advice = canadaAdvice(event, p.alert_type, severity);
  const fr = lang === "fr";
  const pick = (en: string | null | undefined, french: string | null | undefined) => ((fr && french) || en || "").trim();
  return {
    source: "eccc",
    id: `eccc:${id}`,
    event,
    headline: null,
    severity,
    ...(advice && { advice }),
    urgency: "Unknown",
    certainty: "Unknown",
    sent: time(sent),
    effective: time(sent),
    ...(begins > sent && { onset: time(begins) }),
    // Without an end it goes on: "" is no time, and nothing says that it's over.
    expires: Number.isFinite(end) ? time(end) : "",
    ends: Number.isFinite(end) ? time(end) : null,
    areaDesc: capital(pick(p.feature_name_en, p.feature_name_fr)),
    sender: "Environment and Climate Change Canada",
    description: "",
    instruction: null,
    hazards: {},
    tags: [],
    color: "",
    rank: canadaRank(event, p.alert_type, severity, Math.max(baseRank(event), p.alert_type === "watch" ? WATCH : 0)),
    motion: null,
    geometry: null,
    said: {
      lang: fr && p.alert_name_fr ? "fr" : "en",
      name: capital(pick(p.alert_name_en, p.alert_name_fr)),
      color: capital(pick(p.risk_colour_en, p.risk_colour_fr)) || null,
      text: pick(p.alert_text_en, p.alert_text_fr),
    },
  };
}

export function alertsAt(list: CanadaList, at: LatLon, lang: CanadaLang, now: number): WeatherAlert[] {
  return list.features
    .filter(({ properties: p }) => p.status_en?.toLowerCase() !== "ended" && !isPast(Date.parse(p.event_end_datetime || p.expiration_datetime || ""), now))
    .filter((f) => holds(f, (g) => geometryContains(g, at)))
    .flatMap((f) => alertOf(f, at, lang) ?? [])
    .sort((a, b) => b.rank - a.rank);
}

/** In the 48 states and a kilometre from any border: nearer, the outline may be wrong about a Canadian's home, which would never get an answer here. */
async function wellIn48({ lat, lon }: LatLon): Promise<boolean> {
  const [y, x] = [1 / 111.2, 1 / (111.2 * Math.cos((lat * Math.PI) / 180))];
  const around = [[0, 0], [y, 0], [-y, 0], [0, x], [0, -x], [0.7 * y, 0.7 * x], [0.7 * y, -0.7 * x], [-0.7 * y, 0.7 * x], [-0.7 * y, -0.7 * x]] as const;
  return (await Promise.all(around.map(([dy, dx]) => knownIn48(lat + dy, lon + dx)))).every(Boolean);
}

/**
 * `lat`, `lon`, `lang=en|fr`: what Environment Canada has out at a place, in its own words, for notifications. 400 where
 * it doesn't warn, 409 well inside the 48 states, where the NWS does. `listChanged`: when Canada put the list together. `partial`: it may lack some.
 */
export const canadaAlertsFeed: Feed<AlertsResponse> = {
  path: "/api/canada-alerts",
  maxAge: 60,
  async load(sp) {
    const p = parseLatLon(sp);
    if (!p) throw badParams("lat/lon required");
    const lang = sp.get("lang") ?? "en";
    if (lang !== "en" && lang !== "fr") throw badParams("lang must be en or fr");
    if (!warnedByCanada(p, null)) throw new HttpError("Environment Canada doesn't warn there", 400);
    // The phone's check asks here once the NWS has said that it doesn't warn. In the 48 states that was a mistake, and Canada's silence no "no warnings".
    if (await wellIn48(p)) throw new HttpError("The National Weather Service warns there, not Canada", 409);
    const list = await canadaListOrLast();
    return { alerts: alertsAt(list, p, lang, trueNow()), updated: list.asOf, listChanged: list.asOf, ...((list.partial || list.unread > 0) && { partial: true }) };
  },
};
