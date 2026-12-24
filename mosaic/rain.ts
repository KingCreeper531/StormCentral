import type { Level3Product } from "@/lib/pro/nexrad/level3";
import { azimuthIndex } from "@/lib/pro/nexrad/sweep";
import { DIRECTIONS } from "./area";
import { askForecast, type Planes } from "./forecast";
import { CELLS, DIRS, KMS, echoOf, evidenceOf, gatesOver, cells, likely, meanNear, startOver, type Echo, type Evidence, type Forest, type Look } from "./likely";
import { ANGLES, BEAMS, type Table } from "./tables";

/**
 * One radar's look as the map shows it: which echo is rain or snow, seen by the lowest beam that gets past the
 * mountains, on 720 directions and quarters of a kilometre on the ground.
 */

/** The two sets of trees: with the short forecast, and without it. */
export interface Model {
  withForecast: Forest;
  without: Forest;
}

/** Quarters of a kilometre. */
export const PER_KM = 4;
export const QUARTERS = KMS * PER_KM;
/** No beam gets there: a mountain hides them all. */
export const NO_BEAM = 255;
/** Echo this strong is judged a second time without the forecast, and either answer keeps it: a storm nobody expected stays. */
export const SECOND_LOOK_DBZ = 15;
/** Not where something echoes in half of all random scans: there the second look finds wind farms. */
export const ALWAYS_ECHO = 50;
/**
 * No verdict hides a storm that goes on above: 25 dBZ and more in the next beam under a top of 18,000 ft. The trees learn
 * that a wind farm is never rain, and a tornado goes over wind farms too (Greenfield, Iowa, May 21, 2024). Turning
 * blades, birds and the ground have neither. Where mountains hide the next beam too, the one that gets past them counts.
 */
const STORM = { above: 25, top: 18 };
/**
 * A beam that looks past mountains higher than this above the ground, km, can't tell what falls there, and NOAA's map
 * shows. It's as high as the lowest beam is at the end of what we show. Over Roswell, New Mexico, on May 11, 2024, our
 * nearest radar looked 7 km up and had next to nothing where two others behind it had 72 dBZ of hail.
 */
const TOO_HIGH_KM = 5;
/** With this share of 15 dBZ and more within 12 km it's close to stronger rain. */
const NEAR_RAIN = 0.1;
/** What a map shows at all, dBZ. */
const SHOWN_DBZ = 5;
/** Right over the radar no beam looks; the ring around it and the next beam say what's there. */
const HOLE_KM = 2;
/** As far out as the higher beams are any use, km. */
const REACH = [460, 415, 372, 328, 284, 250];
/**
 * A radar whose filter against the ground has failed shows hills and houses as storms, with every beam. What gives the
 * scan away is strong echo that is nothing like rain or hail, over a large area: at Beale, California, on April 15, 2026,
 * 8,500 km2 of 35 dBZ and more, two thirds of all of it. In 4,200 other scans it was 888 km2 at most, but for two swarms
 * of birds or insects. Such a scan says nothing, and NOAA's map shows.
 */
const SICK = { dbz: 35, alike: 0.8, km2: 1500, share: 0.4 };
const KA = (4 / 3) * 6371.0088;

/** How high a beam is above the sea, km. */
export const beamHeight = (antennaM: number, angle: number, km: number) =>
  antennaM / 1000 + (KA * Math.cos((angle * Math.PI) / 180)) / Math.cos((angle * Math.PI) / 180 + km / KA) - KA;

export interface Judged {
  /** dBZ on 720 directions x QUARTERS, -99 where there's nothing to show, NaN where no beam gets. */
  dbz: Float32Array;
  /** Which beam it is from (BEAMS), 720 directions x KMS, or NO_BEAM. */
  beam: Uint8Array;
  /** How sure it is, 0 to 1, on the grid of likely.ts. */
  rain: Float32Array;
  evidence: Evidence;
}

/** The lowest beam that gets past the mountains at each place and isn't too high to tell, of those that are there. */
export function freeBeams(table: Table, beams: readonly (Level3Product | null)[], antennaM: number): Uint8Array {
  const out = new Uint8Array(DIRECTIONS * KMS).fill(NO_BEAM);
  for (let i = 0; i < out.length; i++) {
    const km = (i % KMS) + 0.5;
    // The ground is known for whole degrees.
    const ground = table.ground[(Math.floor(i / KMS) >> 1) * KMS + (i % KMS)]! / 1000;
    for (let b = 0; b < BEAMS.length; b++) {
      if (!beams[b] || (table.hidden[i]! >> b) & 1 || km > REACH[b]!) continue;
      if (!b || beamHeight(antennaM, beams[b]!.elevation || ANGLES[b]!, km) - ground <= TOO_HIGH_KM) out[i] = b;
      break;
    }
  }
  return out;
}

/** Whether the lowest scan shows the ground instead of the weather. Not known without correlation. */
export function isSick(scan: Level3Product, alike: Level3Product | null): boolean {
  if (!alike) return false;
  const [at, atAlike] = [azimuthIndex(scan), azimuthIndex(alike)];
  const [over, overAlike] = [gatesOver(scan), gatesOver(alike)];
  let strong = 0;
  let unlike = 0;
  for (let d = 0; d < DIRECTIONS; d++) {
    const r = at[d * 5 + 2]!;
    if (r < 0) continue;
    const c = atAlike[d * 5 + 2]!;
    // From 10 to 150 km.
    for (let q = 10 * PER_KM; q < 150 * PER_KM; q++) {
      const g = over[q]!;
      if (g < 0 || !(scan.table[scan.data[r * scan.nGates + g]!]! >= SICK.dbz)) continue;
      const km2 = (((q + 0.5) / PER_KM) * 2 * Math.PI) / DIRECTIONS / PER_KM;
      strong += km2;
      const a = c >= 0 && overAlike[q]! >= 0 ? alike.table[alike.data[c * alike.nGates + overAlike[q]!]!]! : NaN;
      if (!(a >= SICK.alike)) unlike += km2;
    }
  }
  return unlike > SICK.km2 && unlike > SICK.share * strong;
}

/** `higher`: the scans of BEAMS but the lowest, where there are any. */
export function judge(look: Look, higher: readonly (Level3Product | null)[], table: Table, planes: Planes | null, model: Model): Judged {
  startOver();
  const { scan } = look;
  const beams = [scan, ...higher];
  // Of a sick radar no beam is any use.
  const beam = isSick(scan, look.alike) ? new Uint8Array(DIRECTIONS * KMS).fill(NO_BEAM) : freeBeams(table, beams, scan.heightM);
  const lowest = echoOf(scan);
  const x = evidenceOf(look, lowest);

  // What the ground does here, and what the beam that's free sees.
  for (const n of ["seen", "seen1", "beam", "high", "above", "cut", "often", "oftenMean", "strong", "usual", "oftenAbove"]) x[n] = cells();
  const echoes = new Map<number, Echo & { mean1: Float32Array }>([[0, { ...lowest, mean1: x.m1! }]]);
  const echoIn = (b: number) => {
    let e = echoes.get(b);
    if (!e) {
      const one = echoOf(beams[b]!);
      e = { ...one, mean1: meanNear(one) };
      echoes.set(b, e);
    }
    return e;
  };
  for (let a = 0; a < DIRS; a++) {
    for (let k = 0; k < KMS; k++) {
      const i = a * KMS + k;
      const at = 2 * a * KMS + k;
      x.cut![i] = table.cut[at]!;
      x.usual![i] = table.usual[at]! / 2 - 33;
      let most = 0;
      let sum = 0;
      let strong = 0;
      let above = 0;
      for (let da = -1; da <= 1; da++) {
        for (let dk = -1; dk <= 1; dk++) {
          const q = ((2 * a + da + DIRECTIONS) % DIRECTIONS) * KMS + Math.min(KMS - 1, Math.max(0, k + dk));
          sum += table.often[q]!;
          most = Math.max(most, table.often[q]!);
          strong = Math.max(strong, table.strong[q]!);
          above = Math.max(above, table.oftenAbove[q]!);
        }
      }
      x.often![i] = most;
      x.oftenMean![i] = sum / 9;
      x.strong![i] = strong;
      x.oftenAbove![i] = above;
      const b = beam[at]!;
      x.beam![i] = b === NO_BEAM ? NaN : b;
      if (b === NO_BEAM) {
        x.seen![i] = x.seen1![i] = x.high![i] = x.above![i] = NaN;
        continue;
      }
      const e = echoIn(b);
      x.seen![i] = e.middle[i]!;
      x.seen1![i] = e.mean1[i]!;
      x.high![i] = beamHeight(scan.heightM, beams[b]!.elevation || ANGLES[b]!, k + 0.5);
      x.above![i] = x.high![i]! - table.ground[i]! / 1000;
    }
  }

  // Only where something could be drawn: echo within about a kilometre, or the hole over the radar.
  const ask = new Uint8Array(CELLS);
  for (let i = 0; i < CELLS; i++) {
    const near = Math.max(x.m4![i]!, x.m4Up ? x.m4Up[i]! : -10);
    ask[i] = x.seen1![i]! > -9.99 || (i % KMS < HOLE_KM && near > -9.99) ? 1 : 0;
  }
  if (planes) askForecast(planes, scan.lat, scan.lon, ask, x);
  const first = planes ? model.withForecast : model.without;
  const rain = likely(first, x, ask);
  const again = new Uint8Array(CELLS);
  if (planes) for (let i = 0; i < CELLS; i++) again[i] = ask[i] && rain[i]! < first.from && x.seen![i]! >= SECOND_LOOK_DBZ && x.often![i]! < ALWAYS_ECHO ? 1 : 0;
  const second = likely(model.without, x, again);
  // From 1.3 degrees on, the beam that looks past the mountains is itself one that sees above.
  const above = (i: number) => (x.beam![i]! >= BEAMS.indexOf("N1B") ? x.seen1![i]! : (x.m1Up?.[i] ?? -99));
  const storm = (i: number) => x.topx4 != null && above(i) >= STORM.above && x.topx4[i]! >= STORM.top;

  const dbz = new Float32Array(DIRECTIONS * QUARTERS).fill(-99);
  const read = beams.map((p) => p && { p, at: azimuthIndex(p), over: gatesOver(p), value: Float32Array.from(p.table, (v, i) => (i < 2 || Number.isNaN(v) ? -99 : v)) });
  for (let d = 0; d < DIRECTIONS; d++) {
    for (let k = 0; k < KMS; k++) {
      const to = d * QUARTERS + k * PER_KM;
      const b = beam[d * KMS + k]!;
      if (b === NO_BEAM) {
        dbz.fill(NaN, to, to + PER_KM);
        continue;
      }
      const i = (d >> 1) * KMS + k;
      if (!ask[i]) continue;
      const sure = rain[i]!;
      const weak = sure >= (x.f15_12![i]! < NEAR_RAIN ? first.weak : first.weakNearRain) ? first.lift[Math.round(sure * 2000)]! : -99;
      const shown = sure >= first.from || (again[i]! && second[i]! >= model.without.from) || storm(i);
      if (!shown && weak < 0) continue;
      const { p, at, over, value } = read[b]!;
      const radial = at[d * 5 + 2]!;
      for (let q = 0; q < PER_KM; q++) {
        const g = over[k * PER_KM + q]!;
        let v = radial >= 0 && g >= 0 ? value[p.data[radial * p.nGates + g]!]! : -99;
        if (k < HOLE_KM) v = Math.max(v, x.m4![i]!, x.m4Up ? x.m4Up[i]! : -99);
        dbz[to + q] = v >= SHOWN_DBZ && shown ? v : weak;
      }
    }
  }
  return { dbz, beam, rain, evidence: x };
}
