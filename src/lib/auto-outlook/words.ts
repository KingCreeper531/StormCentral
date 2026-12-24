/**
 * The automatic outlook in words. Every number comes from the outlook's data and says where it's from; the sentences
 * are fixed, so nothing can be made up. It never sounds like a warning and never says that a place is safe.
 */
import type { Translator } from "../i18n/core";
import { US_STATES } from "../us-states";
import { convertHeight, type Formatters, type UnitPrefs } from "../weather/units";
import { issuedIn, untilIn } from "../weather/view";
import type { AutoArea, AutoOutlook, BalloonCheck, Spread, StatePart } from "./types";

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

const byChance = (a: AutoArea) => (Object.keys(KIND) as (keyof typeof KIND)[]).sort((x, y) => a.chance[y] - a.chance[x]);

/** What to name: every kind with a chance of at least 3 in 10, the likeliest first, or else the likeliest. */
export function mainKinds(a: AutoArea): (keyof typeof KIND)[] {
  const kinds = byChance(a);
  const named = kinds.filter((k) => a.chance[k] >= 0.3);
  return named.length ? named : kinds.slice(0, 1);
}

/** "about 7 in 10" */
export const tenths = (p: number, t: Translator) =>
  p >= 0.95 ? t("more than 9 in 10") : p < 0.05 ? t("less than 1 in 20") : p < 0.1 ? t("less than 1 in 10") : t("about {n} in 10", { n: Math.round(p * 10) });

const HEADING = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"] as const;

export interface OutlookWords {
  /** Why to doubt it, to be read before anything else; null without a strong reason. */
  doubt: string | null;
  /** What, where, when, how sure. */
  lead: string;
  /** What that means for one place. */
  place: string;
  now: string[];
  against: string[];
  /** The numbers behind it, for who wants them. */
  details: string[];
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

/** A balloon with much less energy than the model, and no strong storm on radar: in one of the test's plain misses both were true. */
export const isDoubtful = (a: AutoArea) => a.radar.strong === 0 && !!a.balloon && lessEnergy(a.balloon);

export function outlookWords(a: AutoArea, o: Pick<AutoOutlook, "run" | "radar" | "from" | "to">, r: Reading): OutlookWords {
  const { t, fmt } = r;
  const range = (s: Spread, show: (v: number, unit?: boolean) => string) =>
    show(s[0]) === show(s[2]) ? t("about {n}", { n: show(s[2]) }) : t("{low} to {high}", { low: show(s[0], false), high: show(s[2]) });
  const plain = (v: number) => number(v, t);
  const wind = (v: number, unit?: boolean) => fmt.wind(v, unit);
  /** To the next 50 m or 100 ft: nobody knows it better. */
  const height = (m: number, unit?: boolean) => {
    const step = fmt.units.height === "ft" ? 100 / convertHeight(1, "ft") : 50;
    return fmt.height(Math.round(m / step) * step, unit);
  };
  const [cape, shear, base] = [a.air.cape[1], a.air.shear[1], a.air.base[1]];

  const doubt = isDoubtful(a)
    ? t("There's good reason to doubt this one: no strong storm is on radar in the area yet, and the {time} balloon at {place} found less energy for storms than the model.", { time: at(a.balloon!.time, r), place: a.balloon!.name })
    : null;
  const what = listOf(mainKinds(a).map((k) => t(KIND[k])), t);
  const lead = [
    ended(t("Storms with {what} are possible in {where} between {from} and {to}.", { what, where: placeOf(a, t), from: at(o.from, r), to: at(o.to, r) })),
    t("In the test, {n} areas like this one had at least one severe report.", { n: tenths(a.chance.any, t) }),
  ].join(" ");
  const [middle, most] = [tenths(a.place.middle, t), tenths(a.place.most, t)];
  const radius = fmt.distanceKm(40);
  const place = middle === most ? t("For one place in the area, the chance of a severe report within {distance} is {n}.", { distance: radius, n: middle }) : t("For one place in the area, the chance of a severe report within {distance} is {n}, and {most} where it's highest.", { distance: radius, n: middle, most });

  const now = [t(a.radar.strong > 0 ? "Strong storms are on radar in the area already ({time})." : "No strong storm is on radar in the area yet ({time}).", { time: when(o.radar, r) })];
  if (a.balloon) now.push(balloonWords(a.balloon, r));

  const against: string[] = [];
  if (a.air.cin[1] <= -50) against.push(t("A layer of warm air above can hold storms back."));
  if (cape < 500) against.push(t("There is little energy for storms."));
  if (shear < 12) against.push(t("The wind changes little with height, so storms may not last long."));
  if (base >= 1500 && a.chance.tornado >= 0.1) against.push(t("High cloud bases make tornadoes less likely."));
  if (a.model.storms < 0.5) against.push(t("The model has storms in or near only {n}% of the area.", { n: Math.round(a.model.storms * 100) }));
  if (!against.length) against.push(t("Nothing in the numbers stands out against it. The model can still be wrong about where and when."));

  const details = [
    // Only in this order: on the proof days the chances of hail and of tornadoes missed what happened by up to 15 points.
    t("Kinds of severe weather, likeliest first: {kinds}. Their single chances weren't reliable enough in the test to give as numbers.", { kinds: byChance(a).map((k) => t(KIND[k])).join(", ") }),
    t("Energy for storms (CAPE): {range} J/kg. The lid on it (CIN): {cin} J/kg in the middle.", { range: range(a.air.cape, plain), cin: plain(a.air.cin[1]) }),
    t(shear >= 15 ? "Wind change between the ground and 6 km up (shear): {range}, enough to keep storms organized." : "Wind change between the ground and 6 km up (shear): {range}.", { range: range(a.air.shear, wind) }),
    t("Turning of the wind in the lowest kilometer (helicity): {range} m²/s². Cloud base: {base}.", { range: range(a.air.spin, plain), base: range(a.air.base, height) }),
  ];
  if (a.model.storms > 0) {
    details.push(
      t("The model has storms in or near {n}% of the area in these hours, with winds up to {wind} near the ground.", { n: Math.round(a.model.storms * 100), wind: wind(a.model.wind) }) +
        (a.model.motion.speed >= 3 ? ` ${t("They would move {heading} at about {speed}.", { heading: t(HEADING[Math.round(a.model.motion.to / 45) % 8]!), speed: wind(a.model.motion.speed) })}` : ""),
    );
  }
  if (a.radar.hail >= 25) details.push(t("The radar's estimate of the largest hail in the last hour ({time}): {size}.", { time: when(o.radar, r), size: fmt.precip(a.radar.hail) }));
  if (a.balloon) {
    const { name, time, measured: m, model: s } = a.balloon;
    details.push(
      t("Balloon at {place} ({time}), measured and in the model: dew point {dew} and {dewModel}, CAPE {cape} and {capeModel} J/kg, wind change {shear} and {shearModel}.", {
        place: name,
        time: when(time, r),
        dew: fmt.temp(m.dew),
        dewModel: fmt.temp(s.dew),
        cape: plain(m.cape),
        capeModel: plain(s.cape),
        shear: wind(m.shear),
        shearModel: wind(s.shear),
      }),
    );
  }
  if (a.stations) {
    const { count, time, temp, dew } = a.stations;
    const off = (v: number, more: string, less: string, same: string) => (Math.abs(v) < 1 ? t(same) : t(v > 0 ? more : less, { n: degrees(v, fmt) }));
    details.push(
      t("{count} weather stations in the area ({time}), compared with the model: {temp}, {dew}.", {
        count,
        time: when(time, r),
        temp: off(temp, "{n} warmer", "{n} cooler", "about as warm"),
        dew: off(dew, "dew points {n} higher (more moist)", "dew points {n} lower (drier)", "about as moist"),
      }),
    );
  }

  // The frozen version on the proof days (outlook/README.md).
  details.push(t("In a test on 180 days of 2025 and 2026, 7 in 10 areas had a severe report in their hours, and almost 4 in 10 severe reports fell outside every area."));

  return { doubt, lead, place, now, against, details, source: ended(t("The numbers are from the HRRR weather model's run of {time}, the national radar mosaic, weather balloons and airport stations.", { time: at(o.run, r) })) };
}

/** "4°F": the size of a difference. */
const degrees = (dC: number, fmt: Formatters) => fmt.tempDelta(Math.abs(dC)).replace(/^\D/, "");

/** Worked out our way, a balloon's CAPE comes out an eighth below the model's own (937 balloons of 2021 to 2024): that alone is no difference. */
const energyOff = (b: BalloonCheck) => b.measured.cape * 1.14 - b.model.cape;
const enough = (b: BalloonCheck) => Math.max(500, 0.35 * b.model.cape);
const lessEnergy = (b: BalloonCheck) => energyOff(b) <= -enough(b);

function balloonWords(b: BalloonCheck, r: Reading): string {
  const { t, fmt } = r;
  const who = b.km === 0 ? t("The {time} balloon at {place}, inside the area,", { time: at(b.time, r), place: b.name }) : t("The {time} balloon at {place}, {distance} outside the area,", { time: at(b.time, r), place: b.name, distance: fmt.distanceKm(b.km) });
  const [dew, shear] = [b.measured.dew - b.model.dew, b.measured.shear - b.model.shear];
  const found: string[] = [];
  if (Math.abs(dew) >= 2) found.push(t(dew > 0 ? "more moisture near the ground" : "drier air near the ground"));
  if (lessEnergy(b)) found.push(t("less energy for storms"));
  else if (energyOff(b) >= enough(b)) found.push(t("more energy for storms"));
  if (Math.abs(shear) >= 5) found.push(t(shear > 0 ? "more wind change with height" : "less wind change with height"));
  return found.length ? t("{who} found {what} than the model had for that hour.", { who, what: listOf(found, t) }) : t("{who} found about what the model had for that hour.", { who });
}

/** Outlooks older than two model runs aren't shown (runs come every hour, each a good hour after its time). */
export const MAX_AGE_MS = 3.5 * 3_600_000;

/** The areas that may be shown now: none once the data is old or the hours are over. */
export const currentAreas = (o: AutoOutlook | null | undefined, now: number): AutoArea[] => (o && now - Date.parse(o.run) <= MAX_AGE_MS && now < Date.parse(o.to) ? o.areas : []);
