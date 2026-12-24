/** From loaded numbers to the outlook's areas (src/lib/auto-outlook/types.ts). */
import { haversineKm } from "../src/lib/geo";
import { groups, outline } from "../src/lib/auto-outlook/areas";
<<<<<<< HEAD
import { areaChance, chances, climateAt, fieldsOf, KINDS, STORM_HOURS, type Formula, type Kind, type Layer, type Layers } from "../src/lib/auto-outlook/fields";
=======
import { areaChance, chances, placeChance, climateAt, fieldsOf, KINDS, STORM_HOURS, type Formula, type Kind, type Layer, type Layers } from "../src/lib/auto-outlook/fields";
>>>>>>> origin/main
import { CELL_KM, middleOf, squareOf } from "../src/lib/auto-outlook/grid";
import type { AutoArea, BalloonCheck, Spread, StatePart } from "../src/lib/auto-outlook/types";
import type { Balloon, Station } from "./load";

export interface Fixed {
  formula: Formula;
  /** lib/auto-outlook/fields.ts, climateAt */
  climate: Uint8Array;
  /** Each square's state as a place in `codes`; 0 is no land of the lower 48. */
  states: Uint8Array;
  codes: string[];
  balloons: Record<string, { name: string; lat: number; lon: number }>;
}

const HOUR = 3_600_000;
const iso = (ms: number) => new Date(ms).toISOString();
const round = (v: number, step: number) => Math.round(v / step) * step || 0;
const middle = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]!;
const spread = (v: number[], step: number): Spread => {
  const s = [...v].sort((a, b) => a - b);
  const at = (q: number) => Number(round(s[Math.floor(q * (s.length - 1))]!, step).toFixed(1));
  return [at(0.1), at(0.5), at(0.9)];
};

/** Which part of a state the squares cover, by where their middle lies in it. */
export function partOf(own: readonly number[], state: readonly number[]): StatePart {
  if (own.length > 0.6 * state.length) return "all";
  const places = (v: readonly number[]) => v.map(middleOf);
  const all = places(state);
  const mine = places(own);
  const share = (i: 0 | 1) => {
    const v = all.map((p) => p[i]);
    const lo = Math.min(...v);
    return (mine.reduce((a, p) => a + p[i], 0) / mine.length - lo) / (Math.max(...v) - lo || 1);
  };
  const [y, x] = [share(0), share(1)];
  return `${y > 0.6 ? "n" : y < 0.4 ? "s" : ""}${x > 0.6 ? "e" : x < 0.4 ? "w" : ""}` as StatePart || "middle";
}

export interface Written {
  areas: AutoArea[];
  /** Which squares each area has, for the checks against balloons and stations. */
  squares: number[][];
  /** For the test of this code against the research. */
  chance: Record<Kind, Layer>;
<<<<<<< HEAD
}
=======
  /** What the best simple rule of the test would have drawn, for the record. */
  simple: number[][];
}
/** Its setting in the test: the smoothed share of squares with updraft swaths of 25 m²/s² or more. */
const SIMPLE = { field: "uh25_s4", from: Math.fround(0.12) };
>>>>>>> origin/main

export function writeAreas(run: Date, layers: Layers, fixed: Fixed): Written {
  const fields = fieldsOf(layers, climateAt(fixed.climate, run));
  const chance = Object.fromEntries(KINDS.map((k) => [k, chances(fields, fixed.formula, k)])) as Record<Kind, Layer>;
  // The chances are 4-byte numbers: so is the limit they're held against.
  const cut = Math.fround(fixed.formula.cut);
  const squares = groups((s) => fixed.states[s] !== 0 && chance.any[s]! >= cut);
  const byState = new Map<number, number[]>();
  fixed.states.forEach((n, s) => {
    if (n) byState.set(n, [...(byState.get(n) ?? []), s]);
  });
  const of = (name: string) => fields.get(name)!;
  const raw = (name: string) => layers.get(name)!;
  const areas = squares.map((own, n): AutoArea => {
    const values = (name: string) => own.map((s) => of(name)[s]!);
    const states = [...byState]
      .map(([code, all]) => ({ code, all, mine: own.filter((s) => fixed.states[s] === code) }))
      .filter((x) => x.mine.length >= Math.max(3, 0.08 * own.length))
      .sort((a, b) => b.mine.length - a.mine.length);
    // Hours in which the model has a strong storm in a good part of the area. A field's hour is the one that ends then.
    const hours = STORM_HOURS.filter((h) => own.filter((s) => raw(`ref_${h}`)[s]! >= 45).length >= Math.max(2, 0.03 * own.length));
    const lon = own.reduce((a, s) => a + middleOf(s)[1], 0) / own.length;
    const turn = (Math.sin((38.5 * Math.PI) / 180) * (lon + 97.5) * Math.PI) / 180;
    const [mu, mv] = [middle(own.map((s) => raw("mu_2")[s]!)), middle(own.map((s) => raw("mv_2")[s]!))];
    const east = mu * Math.cos(turn) + mv * Math.sin(turn);
    const north = mv * Math.cos(turn) - mu * Math.sin(turn);
    return {
      id: `${iso(run.getTime()).slice(0, 13)}-${n + 1}`,
      ring: outline(own),
      km2: Math.round(own.length * CELL_KM ** 2),
      states: states.slice(0, 5).map((x) => ({ code: fixed.codes[x.code]!, part: partOf(x.mine, x.all) })),
      chance: Object.fromEntries(KINDS.map((k) => [k, Math.round(areaChance(own, chance[k], fixed.formula, k) * 100) / 100])) as AutoArea["chance"],
<<<<<<< HEAD
=======
      place: {
        middle: Math.round(placeChance(middle(own.map((s) => chance.any[s]!)), fixed.formula) * 100) / 100,
        most: Math.round(placeChance(Math.max(...own.map((s) => chance.any[s]!)), fixed.formula) * 100) / 100,
      },
>>>>>>> origin/main
      air: {
        cape: spread(values("mlcape"), 50),
        cin: spread(values("mlcin"), 5),
        shear: spread(values("shear"), 0.5),
        spin: spread(values("srh1"), 10),
        base: spread(values("lcl"), 50),
        dew: spread(values("td2").map((k) => k - 273.15), 0.1),
      },
      model: {
        storms: Math.round((values("ref40_hours").filter((h) => h > 0).length / own.length) * 100) / 100,
        from: hours.length ? iso(run.getTime() + (hours[0]! - 1) * HOUR) : null,
        to: hours.length ? iso(run.getTime() + hours.at(-1)! * HOUR) : null,
        wind: Math.round(Math.max(...STORM_HOURS.flatMap((h) => own.map((s) => raw(`wind_${h}`)[s]!)))),
        motion: { speed: Math.round(Math.hypot(east, north)), to: Math.round(((Math.atan2(east, north) * 180) / Math.PI + 360) % 360) },
      },
      radar: { strong: own.filter((s) => raw("seen")[s]! >= 50).length, hail: Math.round(Math.max(...own.map((s) => raw("mesh")[s]!))) },
      balloon: null,
      stations: null,
    };
  });
<<<<<<< HEAD
  return { areas, squares, chance };
=======
  const swaths = of(SIMPLE.field);
  const simple = groups((s) => fixed.states[s] !== 0 && swaths[s]! >= SIMPLE.from);
  return { areas, squares, chance, simple };
>>>>>>> origin/main
}

/** The balloon nearest an area, if within 200 km, against what the model had said for its place and hour. */
export function balloonNear(squares: readonly number[], list: readonly Balloon[], model: ReadonlyMap<string, Layer>, fixed: Fixed): BalloonCheck | null {
  const middles = squares.map(middleOf);
  let best: (BalloonCheck & { away: number }) | null = null;
  const [lat, lon] = [middle(middles.map((m) => m[0])), middle(middles.map((m) => m[1]))];
  for (const b of list) {
    const at = fixed.balloons[b.station];
    const s = at ? squareOf(at.lat, at.lon) : -1;
    if (!at || s < 0) continue;
    const edge = squares.includes(s) ? 0 : Math.min(...middles.map(([y, x]) => haversineKm(at, { lat: y, lon: x })));
    // Of several inside, the one nearest the middle.
    const away = edge * 1000 + haversineKm(at, { lat, lon });
    if (edge > 200 || (best && best.away <= away)) continue;
    const m = (name: string) => model.get(name)![s]!;
    best = {
      away,
      name: at.name,
      time: b.time.toISOString(),
      km: Math.round(edge),
      measured: { cape: round(b.cape, 50), dew: round(b.dew, 1), shear: round(b.shear, 1) },
      model: { cape: round(m("mlcape"), 50), dew: round(m("td2") - 273.15, 1), shear: round(Math.hypot(m("su"), m("sv")), 1) },
    };
  }
  if (!best) return null;
<<<<<<< HEAD
  const { away: _, ...check } = best;
  return check;
=======
  const { name, time, km, measured, model: said } = best;
  return { name, time, km, measured, model: said };
>>>>>>> origin/main
}

/** The stations inside an area against the model for this hour. Null with fewer than 5. */
export function stationsIn(squares: readonly number[], list: readonly Station[], model: ReadonlyMap<string, Layer>): AutoArea["stations"] {
  const own = new Set(squares);
  const inside = list.map((s) => ({ ...s, square: squareOf(s.lat, s.lon) })).filter((s) => own.has(s.square));
  if (inside.length < 5) return null;
  const off = (of: (s: (typeof inside)[number]) => number) => Number(middle(inside.map(of)).toFixed(1));
  return {
    count: inside.length,
    time: iso(middle(inside.map((s) => s.time))),
    temp: off((s) => s.temp - (model.get("t2")![s.square]! - 273.15)),
    dew: off((s) => s.dew - (model.get("td2")![s.square]! - 273.15)),
  };
}

