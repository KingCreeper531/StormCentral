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
export const placeOf = (a: Pick<AutoArea, "states">, t: Translator) => listOf(a.states.map((s) => (s.code === "DC" ? "Washington, D.C." : t(PART[s.part], { state: t(US_STATES[s.code] ?? s.code) }))), t);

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
  /** What, where, when. */
  lead: string;
  /** How sure, from the test. */
  size: string;
  /** What that means for one place, inside or just outside. */
  place: string;
  /** What the radar had, with its time. */
  measured: string[];
  /** The numbers behind it, for who wants them. */
  details: string[];
  source: string;
}

/**
 * How many areas of about this size had a severe report, on the proof days (2025 and 2026, 1,045 areas): the size says
 * more than anything else about it.
 */
const BY_SIZE: readonly [upToKm2: number, share: number][] = [
  [20_000, 0.35],
  [40_000, 0.66],
  [80_000, 0.79],
  [120_000, 0.85],
  [Infinity, 1],
];
export const shareForSize = (km2: number) => BY_SIZE.find(([up]) => km2 < up)![1];
/** The model's runs the test wrote from, UTC. */
const TESTED_HOURS = 3;

export interface Reading {
  t: Translator;
  fmt: Formatters & { units: UnitPrefs };
  /** The time zone times are shown in; null while it isn't known. */
  zone: string | null | undefined;
  now: number;
}

/** "9:00 PM", or "las 9:00 p. m."; with the day when it isn't today. */
const at = (iso: string, { t, zone, now }: Reading) => untilIn(zone, iso, now, t);
/** The same for parentheses: "a las 9:00 p. m." in Spanish. */
const when = (iso: string, { t, zone, now }: Reading) => issuedIn(zone, iso, now, t);
/** Spanish joins "de el" and "a el" ("del mar a las 12:10 a. m."), and a sentence that ends with "a. m." has its period already. */
const tidy = (s: string) => s.replace(/\.\.$/, ".").replace(/^A el /, "El ").replace(/\b([dD]e|[aA]) el /g, (_, w: string) => `${w[0]}${w.toLowerCase() === "de" ? "el" : "l"} `);
const number = (v: number, t: Translator) => v.toLocaleString(t.locale);

/** How long a radar picture without a strong storm is worth a word. */
export const RADAR_FRESH_MS = 30 * 60_000;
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

  const [from, to] = [at(o.from, r), at(o.to, r)];
  const kinds = mainKinds(a);
  const what = listOf(kinds.map((k) => t(KIND[k])), t);
  // Naming only wind reads like "no tornadoes": on the proof days a quarter of the areas that had one didn't name them.
  const others = byChance(a).filter((k) => !kinds.includes(k));
  const lead = [t("Storms with {what} are possible in {where} between {from} and {to}.", { what, where: placeOf(a, t), from, to }), ...(others.length ? [t("This doesn't rule out {what}.", { what: listOf(others.map((k) => t(KIND[k])), t) })] : []), t("Storms may already be there before {from}.", { from })].map(tidy).join(" ");
  const size = t("In the test, {n} areas of this size had at least one severe report.", { n: tenths(shareForSize(a.km2), t) });
  const [middle, most] = [tenths(a.place.middle, t), tenths(a.place.most, t)];
  const radius = fmt.distanceKm(40);
  const place = [
    middle === most ? t("For one place in the area, the chance of a severe report within {distance} is {n}.", { distance: radius, n: middle }) : t("For one place in the area, the chance of a severe report within {distance} is {n}, and {most} where it's highest.", { distance: radius, n: middle, most }),
    t("The edge isn't exact: storms can be severe outside it too."),
  ].join(" ");

  const measured: string[] = [];
  const seen = { time: at(o.radar, r) };
  if (a.radar.strong > 0) measured.push(t("At {time} strong storms were on radar in the area already.", seen));
  // Storms form within minutes: an older "none yet" would calm people about one that's there by now.
  else if (r.now - Date.parse(o.radar) <= RADAR_FRESH_MS) measured.push(t("At {time} no strong storm was on radar in the area yet.", seen));
  const b = a.balloon;

  const { shear } = a.air;
  const details = [
    // Only in this order: on the proof days the chances of hail and of tornadoes missed what happened by up to 15 points.
    t("Kinds of severe weather, likeliest first: {kinds}. Their single chances weren't reliable enough in the test to give as numbers.", { kinds: byChance(a).map((k) => t(KIND[k])).join(", ") }),
    t("Energy for storms (CAPE): {range} J/kg. The lid on it (CIN): {cin} J/kg in the middle.", { range: range(a.air.cape, plain), cin: plain(a.air.cin[1]) }),
    t(shear[1] >= 15 ? "Wind change between the ground and 6 km up (shear): {range}, enough to keep storms organized." : "Wind change between the ground and 6 km up (shear): {range}.", { range: range(shear, wind) }),
    t("Turning of the wind in the lowest kilometer (helicity): {range} m²/s². Cloud base: {base}.", { range: range(a.air.spin, plain), base: range(a.air.base, height) }),
  ];
  if (a.model.storms > 0) {
    details.push(
      t("The model has storms in or near {n}% of the area in these hours, with winds up to {wind} near the ground.", { n: Math.round(a.model.storms * 100), wind: wind(a.model.wind) }) +
        (a.model.motion.speed >= 3 ? ` ${t("They would move {heading} at about {speed}.", { heading: t(HEADING[Math.round(a.model.motion.to / 45) % 8]!), speed: wind(a.model.motion.speed) })}` : ""),
    );
  }
  if (a.radar.hail >= 25) details.push(t("The radar's estimate of the largest hail in the last hour ({time}): {size}.", { time: when(o.radar, r), size: fmt.precip(a.radar.hail) }));
  if (b) {
    // Only here: whether a balloon's difference says anything about the storms isn't tested.
    details.push(balloonWords(b, r));
    const { measured: m, model: s } = b;
    const hours = Math.max(0, Math.round((r.now - Date.parse(b.time)) / 3_600_000));
    details.push(
      t("Balloon at {place} ({time}, {age}, {where}), measured and in the model: dew point {dew} and {dewModel}, CAPE {cape} and {capeModel} J/kg, wind change {shear} and {shearModel}.", {
        place: b.name,
        time: when(b.time, r),
        age: t.plural(hours, "{n} hour old", "{n} hours old"),
        where: b.km === 0 ? t("inside the area") : t("{distance} outside the area", { distance: fmt.distanceKm(b.km) }),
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
  const hour = new Date(o.run).getUTCHours();
  details.push(t(hour % TESTED_HOURS === 0 ? "The test used every third run of the model, day and night. This one, of {hour} UTC, is one of those hours." : "The test used every third run of the model, day and night. This one, of {hour} UTC, is between those hours and wasn't tested.", { hour: `${hour}:00` }));

  return {
    lead,
    size,
    place,
    measured: measured.map(tidy),
    details: details.map(tidy),
    source: tidy(t("The numbers are from the HRRR weather model ({time} run), the national radar mosaic, weather balloons and airport stations.", { time: when(o.run, r) })),
  };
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
