import { HttpError } from "../api/http";
import { calledEvent } from "../alerts";
import { cached } from "./cache";
import type { PointWarning } from "./storm-history-parse";
import { upstreamJson } from "./upstream";

/** Iowa State University's list of every tornado and flash flood warning since 1999 that was an emergency, at its start or later: 384 KB, of which 30 are kept. */
const LIST = "https://mesonet.agron.iastate.edu/json/vtec_emergencies.py";
const TAG: Record<string, string> = { TO: "TORNADO EMERGENCY", FF: "FLASH FLOOD EMERGENCY" };

/** "2025.EWX.FF.39" of each. */
export function parseEmergencies(raw: unknown): string[] {
  const events = (raw as { events?: unknown } | null)?.events;
  if (!Array.isArray(events) || !events.length) throw new HttpError("The warnings archive sent something else", 502);
  return (events as Record<string, unknown>[]).flatMap((e) => (e && e.significance === "W" ? [`${e.year}.${e.wfo}.${e.phenomena}.${e.eventid}`] : []));
}

/**
 * The archive's list of a place's warnings calls them all by the kind they were sent as. Here an emergency gets its own
 * name, as everywhere (i18n/alert-name). Asked for only when there's a warning that can be one; without an answer the names stay.
 */
export async function withEmergencies(warnings: PointWarning[]): Promise<PointWarning[]> {
  if (!warnings.some((w) => TAG[w.phenomena] && w.key)) return warnings;
  const known = await cached("iem-emergencies", 900_000, async () => parseEmergencies(await upstreamJson<unknown>(LIST, { timeoutMs: 20_000, picked: true }))).catch(() => null);
  if (!known) return warnings;
  const list = new Set(known);
  return warnings.map((w) => (w.key && list.has(`${w.key.year}.${w.key.wfo}.${w.phenomena}.${w.key.number}`) ? { ...w, name: calledEvent({ event: w.name, tags: [TAG[w.phenomena]!] }) } : w));
}
