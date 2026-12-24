/**
 * The automatic outlook in words. Every number comes from the outlook's data and says where it's from; the sentences
 * are fixed, so nothing can be made up. It never sounds like a warning and never says that a place is safe.
 */
import type { Translator } from "../i18n/core";
import { US_STATES } from "../us-states";
import { convertHeight, type Formatters, type UnitPrefs } from "../weather/units";
import { issuedIn, untilIn } from "../weather/view";
import type { AutoArea, AutoOutlook, Spread, StatePart } from "./types";

const PART: Record<StatePart, string> = {
  n: "northern {state}",
  ne: "northeastern {state}",
  e: "eastern {state}",
  se: "southeastern {state}",
  s: "southern {state}",
  sw: "southwestern {state}",
  w: "western {state}",
  nw: "northwestern {state}",
  middle: "central {state}",
  all: "most of {state}",
};

export const listOf = (items: string[], t: Translator) => new Intl.ListFormat(t.locale, { type: "conjunction" }).format(items);

/** "northeastern Oklahoma, southern Kansas, and western Missouri" */
export const placeOf = (a: AutoArea, t: Translator) => listOf(a.states.map((s) => t(PART[s.part], { state: t(US_STATES[s.code] ?? s.code) })), t);

/** The same in the few words a label has: "KS, OK, NE". */
export const shortPlace = (a: AutoArea) => a.states.slice(0, 3).map((s) => s.code).join(", ");

const KIND = { wind: "damaging wind", hail: "large hail", tornado: "tornadoes" } as const;

/** What to name: every kind with a chance of at least 3 in 10, the likeliest first, or else the likeliest. */
export function mainKinds(a: AutoArea): (keyof typeof KIND)[] {
  const kinds = (Object.keys(KIND) as (keyof typeof KIND)[]).sort((x, y) => a.chance[y] - a.chance[x]);
  const named = kinds.filter((k) => a.chance[k] >= 0.3);
  return named.length ? named : kinds.slice(0, 1);
}

/** "about 7 in 10" */
export const tenths = (p: number, t: Translator) =>
  p >= 0.95 ? t("more than 9 in 10") : p < 0.05 ? t("less than 1 in 20") : p < 0.1 ? t("less than 1 in 10") : t("about {n} in 10", { n: Math.round(p * 10) });

const HEADING = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"] as const;

export interface OutlookWords {
  lead: string;
  sure: string;
  /** How it did in the test. */
  record: string[];
  why: string[];
  against: string[];
  now: string[];
  source: string;
}

export interface Reading {
  t: Translator;
  fmt: Formatters & { units: UnitPrefs };
  /** The time zone times are shown in; null while it isn't known. */
  zone: string | null | undefined;
  now: number;
}

/** "9:00 PM", or "las 9:00 p. m."; with the day when it isn't today. */
const at = (iso: string, { t, zone, now }: Reading) => untilIn(zone ?? undefined, iso, now, t);
/** The same for parentheses: "a las 9:00 p. m." in Spanish. */
const when = (iso: string, { t, zone, now }: Reading) => issuedIn(zone ?? undefined, iso, now, t);
/** A sentence that ends with a Spanish time ("5:00 a. m.") has its period already. */
const ended = (s: string) => s.replace(/\.\.$/, ".");
const number = (v: number, t: Translator) => v.toLocaleString(t.locale);

export function outlookWords(a: AutoArea, o: Pick<AutoOutlook, "run" | "radar" | "from" | "to">, r: Reading): OutlookWords {
  const { t, fmt } = r;
  const range = (s: Spread, show: (v: number, unit?: boolean) => string) =>
    show(s[0]) === show(s[2]) ? t("about {n}", { n: show(s[2]) }) : t("{low} to {high}", { low: show(s[0], false), high: show(s[2]) });
  const plain = (v: number) => number(v, t);
  const [cape, shear, base] = [a.air.cape[1], a.air.shear[1], a.air.base[1]];
  const kinds = mainKinds(a);
  const wind = (v: number, unit?: boolean) => fmt.wind(v, unit);
  /** To the next 50 m or 100 ft: nobody knows it better. */
  const height = (m: number, unit?: boolean) => {
    const step = fmt.units.height === "ft" ? 100 / convertHeight(1, "ft") : 50;
    return fmt.height(Math.round(m / step) * step, unit);
  };

  const lead = t("Storms with {what} are possible in {where} between {from} and {to}.", { what: listOf(kinds.map((k) => t(KIND[k])), t), where: placeOf(a, t), from: at(o.from, r), to: at(o.to, r) });
  const sure = t("The chance of at least one report somewhere in the area: damaging wind {wind}, large hail {hail}, a tornado {tornado}. For any single place it is much lower.", {
    wind: tenths(a.chance.wind, t),
    hail: tenths(a.chance.hail, t),
    tornado: tenths(a.chance.tornado, t),
  });

  const why = [
    t(cape >= 2000 ? "Much energy for storms: {range} J/kg (CAPE)." : cape >= 800 ? "Some energy for storms: {range} J/kg (CAPE)." : "Energy for storms: {range} J/kg (CAPE).", { range: range(a.air.cape, plain) }),
    t(shear >= 15 ? "The wind changes by {range} between the ground and 6 km up (shear), enough to keep storms organized." : "The wind changes by {range} between the ground and 6 km up (shear).", { range: range(a.air.shear, wind) }),
  ];
  if (a.chance.tornado >= 0.1) why.push(t("The wind turns with height near the ground: {range} m²/s² of helicity in the lowest kilometer. The clouds' base is at {base}.", { range: range(a.air.spin, plain), base: range(a.air.base, height) }));
  if (a.model.storms > 0) {
    why.push(
      t("The model has storms in or near {n}% of the area in these hours, with winds up to {wind} near the ground.", { n: Math.round(a.model.storms * 100), wind: wind(a.model.wind) }) +
        (a.model.motion.speed >= 3 ? ` ${t("They would move {heading} at about {speed}.", { heading: t(HEADING[Math.round(a.model.motion.to / 45) % 8]!), speed: wind(a.model.motion.speed) })}` : ""),
    );
  }

  const against: string[] = [];
  if (a.air.cin[1] <= -50) against.push(t("A layer of warm air above (CIN of {n} J/kg) can hold storms back.", { n: plain(a.air.cin[1]) }));
  if (cape < 500) against.push(t("There is little energy for storms."));
  if (shear < 12) against.push(t("The wind changes little with height, so storms may not last long."));
  if (base >= 1500 && a.chance.tornado >= 0.1) against.push(t("High cloud bases make tornadoes less likely."));
  if (a.model.storms < 0.5) against.push(t("The model has storms in or near only {n}% of the area.", { n: Math.round(a.model.storms * 100) }));
  if (a.radar.strong === 0) against.push(t("The radar shows no strong storm in the area yet."));
  if (!against.length) against.push(t("Nothing in these numbers stands out against it. The model itself can still be wrong about where and when."));

  const now: string[] = [];
  if (a.radar.strong > 0) {
    now.push(
      t("Strong storms are on radar in the area already ({time}).", { time: when(o.radar, r) }) +
        (a.radar.hail >= 25 ? ` ${t("The radar's estimate of the largest hail in the last hour: {size}.", { size: fmt.precip(a.radar.hail) })}` : ""),
    );
  } else now.push(t("No storm of 50 dBZ or more is on radar in the area ({time}).", { time: when(o.radar, r) }));
  if (a.balloon) now.push(balloonWords(a.balloon, r));
  if (a.stations) {
    const { count, time, temp, dew } = a.stations;
    const off = (v: number, more: string, less: string, same: string) => (Math.abs(v) < 1 ? t(same) : t(v > 0 ? more : less, { n: degrees(v, fmt) }));
    now.push(
      t("{count} weather stations in the area ({time}), compared with the model: {temp}, {dew}.", {
        count,
        time: when(time, r),
        temp: off(temp, "{n} warmer", "{n} cooler", "about as warm"),
        dew: off(dew, "dew points {n} higher (more moist)", "dew points {n} lower (drier)", "about as moist"),
      }),
    );
  }

  return { lead: ended(lead), sure, record: [], why, against, now, source: t("From the {time} run of the HRRR weather model, the national radar mosaic, weather balloons and airport stations.", { time: at(o.run, r) }) };
}

/** "4°F": the size of a difference. */
const degrees = (dC: number, fmt: Formatters) => fmt.tempDelta(Math.abs(dC)).replace(/^\D/, "");

function balloonWords(b: NonNullable<AutoArea["balloon"]>, r: Reading): string {
  const { t, fmt } = r;
  const who = b.km === 0 ? t("The {time} balloon at {place}, inside the area,", { time: at(b.time, r), place: b.name }) : t("The {time} balloon at {place}, {distance} outside the area,", { time: at(b.time, r), place: b.name, distance: fmt.distanceKm(b.km) });
  // Worked out our way, a balloon's CAPE comes out an eighth below the model's own (937 balloons of 2021 to 2024): that alone is no difference.
  const [dew, cape, shear] = [b.measured.dew - b.model.dew, b.measured.cape * 1.14 - b.model.cape, b.measured.shear - b.model.shear];
  const found: string[] = [];
  if (Math.abs(dew) >= 2) found.push(t(dew > 0 ? "more moisture near the ground (dew point {measured}, the model had {model})" : "drier air near the ground (dew point {measured}, the model had {model})", { measured: fmt.temp(b.measured.dew), model: fmt.temp(b.model.dew) }));
  if (Math.abs(cape) >= Math.max(500, 0.35 * b.model.cape)) found.push(t(cape > 0 ? "more energy ({measured} J/kg, the model had {model})" : "less energy ({measured} J/kg, the model had {model})", { measured: number(b.measured.cape, t), model: number(b.model.cape, t) }));
  if (Math.abs(shear) >= 5) found.push(t(shear > 0 ? "more wind change with height ({measured}, the model had {model})" : "less wind change with height ({measured}, the model had {model})", { measured: fmt.wind(b.measured.shear), model: fmt.wind(b.model.shear) }));
  return found.length ? t("{who} found {what}.", { who, what: listOf(found, t) }) : t("{who} found about what the model had for that hour.", { who });
}

/** Outlooks older than two model runs aren't shown (runs come every hour, each a good hour after its time). */
export const MAX_AGE_MS = 3.5 * 3_600_000;

/** The areas that may be shown now: none once the data is old or the hours are over. */
export const currentAreas = (o: AutoOutlook | null | undefined, now: number): AutoArea[] => (o && now - Date.parse(o.run) <= MAX_AGE_MS && now < Date.parse(o.to) ? o.areas : []);
