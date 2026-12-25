/**
 * What the clocks of the zones in lib/us-clocks show, summed up without Intl, which Android's background runner lacks. In a
 * file of its own: only notifications need it, and a page starts without them.
 */
/** Hours from UTC in winter, what the zone is called then, and in summer where clocks change; as browsers name them. */
export const CLOCKS: Readonly<Record<string, readonly [hours: number, winter: string, summer?: string]>> = {
  "America/Puerto_Rico": [-4, "AST"],
  "America/New_York": [-5, "EST", "EDT"],
  "America/Chicago": [-6, "CST", "CDT"],
  "America/Denver": [-7, "MST", "MDT"],
  "America/Phoenix": [-7, "MST"],
  "America/Los_Angeles": [-8, "PST", "PDT"],
  "America/Anchorage": [-9, "AKST", "AKDT"],
  "America/Adak": [-10, "HAST", "HADT"],
  "Pacific/Honolulu": [-10, "HST"],
};

const HOUR = 3_600_000;
/** The first Sunday on or after a day of a year, at an hour of the winter clock. */
const sunday = (year: number, month: number, day: number, hour: number) => Date.UTC(year, month, day + ((7 - new Date(Date.UTC(year, month, day)).getUTCDay()) % 7), hour);

/** The zone's offset (seconds) and its letters at an instant: summer time from the second Sunday in March to the first in November, at 2 AM. */
export function clockInZone(zone: string, ms: number): { off: number; letters: string } {
  const [hours, winter, summer] = CLOCKS[zone]!;
  const there = ms + hours * HOUR;
  const year = new Date(there).getUTCFullYear();
  const isSummer = !!summer && there >= sunday(year, 2, 8, 2) && there < sunday(year, 10, 1, 1);
  return { off: (hours + (isSummer ? 1 : 0)) * 3600, letters: isSummer ? summer : winter };
}
