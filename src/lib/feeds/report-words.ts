/** Storm reports in words: their groups, sizes, titles, places and who sent them. */
import type { StormReport } from "./storm-reports";

/** The five buckets the reports summary counts. */
export type ReportGroup = "tornado" | "hail" | "wind" | "flood" | "other";

export type ReportMagnitude =
  | { kind: "length"; mm: number }
  | { kind: "speed"; ms: number }
  | { kind: "rating"; text: string }
  | { kind: "other"; value: number; unit: string | null };

/**
 * Magnitude in SI so the UI can format it in the user's units. Hail without a
 * unit is inches and wind is mph, as in every US LSR.
 */
export function reportMagnitude(r: Pick<StormReport, "kind" | "magnitude" | "unit">): ReportMagnitude | null {
  const v = r.magnitude;
  if (v == null) return null;
  const u = (r.unit ?? "").toUpperCase().replace(/[^A-Z]/g, "");
  const windy = r.kind === "wind" || r.kind === "wind-damage";
  if (u === "INCH" || u === "INCHES" || u === "IN" || (!u && r.kind === "hail")) return { kind: "length", mm: v * 25.4 };
  if (u === "MM") return { kind: "length", mm: v };
  if (u === "CM") return { kind: "length", mm: v * 10 };
  if (u === "MPH" || (!u && windy)) return { kind: "speed", ms: v / 2.236936 };
  if (u === "KT" || u === "KTS" || u === "KNOT" || u === "KNOTS") return { kind: "speed", ms: v / 1.943844 };
  if (u === "KMH" || u === "KPH") return { kind: "speed", ms: v / 3.6 };
  if (r.kind === "tornado" && (u === "EF" || u === "F")) return { kind: "rating", text: `EF${Math.round(v)}` };
  return { kind: "other", value: v, unit: r.unit };
}

const ABBREVIATIONS: [RegExp, string][] = [
  // Plain "wind damage": a thunderstorm's says so, and nobody asks what it isn't.
  [/^non-tstm /, ""],
  [/\btstm\b/g, "thunderstorm"],
  [/\bwnd\b/g, "wind"],
  [/\bgst\b/g, "gust"],
  [/\bdmg\b/g, "damage"],
  [/\bsust\b/g, "sustained"],
  [/\bextr\b/g, "extreme"],
  [/\bastr\b/g, "astronomical"],
];

/** NWS type text in sentence case with abbreviations spelled out: "TSTM WND GST" → "Thunderstorm wind gust". */
export function reportTitle(typeText: string): string {
  let s = typeText.trim().replace(/\s+/g, " ").toLowerCase();
  for (const [re, word] of ABBREVIATIONS) s = s.replace(re, word);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const COMPASS_POINTS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
const KEEP_UPPER = new Set([...COMPASS_POINTS, "US", "SR", "CR", "FM", "AFB", "NAS", "II", "III", "IV"]);
const SMALL_WORDS = new Set(["of", "and", "the", "at", "on"]);

/**
 * NWS place names arrive in capitals ("3 NW AMES"). Title-case them, keeping
 * compass points and route prefixes upper case: "3 NW Ames", "US-30".
 * Text that already has lower case is left alone.
 */
export function placeName(s: string | null | undefined): string {
  const t = (s ?? "").trim().replace(/\s+/g, " ");
  if (!t || /[a-z]/.test(t)) return t;
  return t
    .split(" ")
    .map((word, i) =>
      word
        .split(/([-/])/)
        .map((seg) => {
          const up = seg.toUpperCase();
          if (KEEP_UPPER.has(up)) return up;
          const low = seg.toLowerCase();
          if (i > 0 && SMALL_WORDS.has(low)) return low;
          return low.replace(/(^|[.'(])([a-z])/g, (_, pre: string, c: string) => pre + c.toUpperCase()).replace(/^Mc([a-z])/, (_, c: string) => `Mc${c.toUpperCase()}`);
        })
        .join(""),
    )
    .join(" ");
}
