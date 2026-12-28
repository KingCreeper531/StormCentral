import type { WeatherAlert } from "../api/types";
import { riverOf } from "../rivers";

/**
 * Whether a flood warning speaks of an ice jam that's there or expected. Read from the words, for a gauge's level alone
 * doesn't tell: of 95 past jams 29 rose by two feet in an hour, and so did 72 of 530 winter floods without one, December
 * 2026 (branch ice-jam-check). That the level can change fast is what the offices write themselves: "Ice jams can result
 * in rapid fluctuations in water levels with little or no warning."
 */
const JAM = /\bice[ -]?jam(s|med|ming)?\b/i;
/** Jams of other years, what happens at some level of the water, and jams that are gone. */
const NOT_NOW =
  /\b(historical|history|previous|past|in (19|20)\d\d)\b|^\W*(impacts?\W+)?(at|above|near) [\d.]+ (feet|ft)\b|\bno (more |longer )?(an )?ice[ -]?jam|\bice[ -]?jams? (has|have|had|is|are) (since |now )?(been )?(broken|released|cleared|melted|dissipated|dissolved|moved out|gone|flushed|no longer)|\bno longer (an )?ice[ -]?jam|\bice[ -]?jams? (is|are|was|were) not (occurring|present|(expected|likely)(?! to))\b|\bice[ -]?jam flooding (has|is|was) (ended|over|not)\b|\bnot (due to|caused by|because of) (an? |any )?ice[ -]?jam|\bno sign of (an? |any )?ice[ -]?jam/i;

export function speaksOfIceJam(a: Pick<WeatherAlert, "event" | "description"> & Partial<Pick<WeatherAlert, "headline">>): boolean {
  if (!/^(Flash )?Flood Warning$/.test(a.event)) return false;
  return `${a.headline ?? ""}\n\n${a.description}`
    .split(/\n\s*\n|\n(?=\s*[*-] )/)
    .flatMap((p) => p.replace(/\s+/g, " ").trim().split(/(?<=[^.\d][.!?])\s+(?=[A-Z*])/))
    .some((s) => JAM.test(s) && !NOT_NOW.test(s));
}

const words = (s: string) => s.toLowerCase().replace(/['’.]/g, "").split(/[^a-z0-9]+/).filter(Boolean);
/** Whether a warning is about the gauge of this name: both the river and the place in it. */
export function isOfGauge(a: Pick<WeatherAlert, "event" | "description" | "sent">, gauge: string): boolean {
  const r = riverOf(a);
  if (!r?.spot) return false;
  const [name, river, place] = [words(gauge), words(r.river), words(r.spot.place)];
  const rest = name.slice(river.length);
  return river.every((w, i) => name[i] === w) && rest.some((_, i) => place.every((w, k) => rest[i + k] === w));
}
