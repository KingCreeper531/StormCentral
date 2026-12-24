/** The airports' daily climate reports, all of the country's in one answer (Iowa Environmental Mesonet). */
import type { Airport, Measured, MeasuredDay } from "../src/lib/forecast-record";

export const reportsUrl = (day: string) => `https://mesonet.agron.iastate.edu/geojson/cli.py?dt=${day}`;

/** Fewer reports than this from our airports, and the list isn't whole yet: a normal day has nearly all of them. */
const WHOLE = 0.7;

const temp = (v: unknown) => (typeof v === "number" && v > -80 && v < 140 ? v : null);
/** "T", also written 0.0001, is a trace: it counts as none. */
const rain = (v: unknown) => (v === "T" ? 0 : typeof v === "number" && v >= 0 && v < 60 ? (v < 0.005 ? 0 : v) : null);

export function parseReports(raw: unknown, day: string, airports: readonly Airport[], read: string): MeasuredDay {
  const features = (raw as { features?: { properties?: Record<string, unknown> }[] } | null)?.features;
  if (!Array.isArray(features)) throw new Error("the list of reports can't be read");
  const ours = new Set(airports.map((a) => `K${a.id}`));
  const at: Record<string, Measured> = {};
  for (const { properties: p } of features) {
    if (!p || p.valid !== day || typeof p.station !== "string" || !ours.has(p.station)) continue;
    const [high, low, wet] = [temp(p.high), temp(p.low), rain(p.precip)];
    if (high != null && low != null && wet != null && high >= low) at[p.station.slice(1)] = [high, low, wet];
  }
  if (Object.keys(at).length < WHOLE * airports.length) throw new Error(`only ${Object.keys(at).length} of ${airports.length} airports have a report`);
  return { day, read, at };
}
