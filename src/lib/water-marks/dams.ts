import type { WeatherAlert } from "../api/types";
import { type BBox, distanceToGeometryKm } from "../geo";
import type { Translator } from "../i18n/core";
import { inBox } from "./crossings";
import { DAMS_FILE } from "./dams-file";
import { listOnce } from "./list";

/** A dam whose failure would likely cost lives (scripts/make-dams.py). That says nothing about how the dam is. */
export interface Dam {
  lon: number;
  lat: number;
  name: string;
  river: string;
  /** On a small stream that runs into `river`. */
  near: boolean;
}

export const DAMS_ZOOM = 8;

/** 300 KB on the line: only asked for while a warning in view speaks of a dam. */
export const loadDams = listOnce<[number, number, string, string], Dam>(DAMS_FILE, ([lon, lat, name, river]) => ({ lon, lat, name, river: river.replace("~", ""), near: river.startsWith("~") }));

const DAM = /\bdams?\b/i;
const DANGER = /\b(fail(s|ed|ure|ures|ing)?|breach(e[sd]|ing)?|releas(e[sd]?|ing)|overtop(s|ped|ping)?|spillways?|collaps(e[sd]?|ing)|compromised|seepage|erod(e[sd]?|ing)|burst|high flows?|dam[ -]?break|in danger)\b/i;
/** What a gauge's text says of a level of water, whatever is happening now. */
const AT_A_LEVEL = /^\s*(\*|-)?\s*(impacts?\b|(at|above|below|near) [\d.]+ (feet|ft)\b)/i;

/**
 * Whether a warning speaks of a dam in trouble, or of water let out of one. Most that have the word only name a place by
 * it ("including Holyoke Dam", "Pequannock River Below Macopin Dam"): in 560 flood warnings of December 2026, 12 of the 19 with the word were like that.
 */
export function speaksOfDam(text: string): boolean {
  return text
    .split(/\n\s*\n|(?<=[.!?])\s+(?=[A-Z*])|\n(?=\s*[*-] )/)
    .some((s) => DAM.test(s) && DANGER.test(s) && !AT_A_LEVEL.test(s));
}

/** The dam may stand at the very end of the warned area, or just above it. */
const BESIDE_KM = 3;
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** What a dam is called by in a text: without "dam" and what else every other one has. */
const called = (name: string) => plain(name.replace(/\([^)]*\)/g, " ")).replace(/( (dam|reservoir|lake))+$/, "");

export interface DamWarning {
  geometry: WeatherAlert["geometry"];
  text: string;
}
export type MarkedDam = Dam & { /** The warning has its name. */ named: boolean };

/** The dams to mark: in or right beside an area whose warning speaks of a dam. Where one of them is named there, only that one. */
export function damsToMark(all: readonly Dam[], warnings: readonly DamWarning[], view: BBox): MarkedDam[] {
  const out = new Map<Dam, MarkedDam>();
  for (const { geometry, text } of warnings) {
    if (!geometry) continue;
    const words = ` ${plain(text)} `;
    const near = all.filter((d) => inBox(d, view) && distanceToGeometryKm(geometry, d) <= BESIDE_KM);
    const named = near.filter((d) => called(d.name).length > 3 && (words.includes(` ${called(d.name)} dam `) || words.includes(` ${called(d.name)} reservoir dam `) || words.includes(` ${called(d.name)} lake dam `)));
    for (const d of named.length ? named : near) if (named.length || !out.has(d)) out.set(d, { ...d, named: named.length > 0 });
  }
  return [...out.values()];
}

/** "Stewart Mountain Dam on the Salt River", as far as the list has the river. */
export function damName(d: Dam, t: Translator): string {
  const name = /\b(dam|dike|embankment|levee|weir)\b|reservoir|lake|pond|basin/i.test(d.name) ? d.name : t("{name} (dam)", { name: d.name });
  return !d.river ? name : d.near ? t("{name}, near {river}", { name, river: d.river }) : t("{name}, on {river}", { name, river: d.river });
}
