/**
 * The typhoon advisories the National Weather Service in Guam writes for its islands (TCPPQ1 to TCPPQ5), as the Iowa
 * Environmental Mesonet keeps them: plain text for people, so read by its headings. Tried on the 1,033 of 2023 to 2026.
 * They're only about storms that matter to Guam, the Marianas and Micronesia. No forecast track is in them.
 */
import type { TropicalStorm } from "./tropical";

const HOUR = 3_600_000;
/** Written every 3 or 6 hours. One older than this is no longer about where the storm is now. */
export const ADVISORY_KEPT_MS = 12 * HOUR;
/** Where the National Weather Service in Guam has its storms. */
export const GUAM_URL = "https://www.weather.gov/gum/Cyclones";
const MPH_PER_KT = 1.15078;

/** [as written, NHC's kind of code (`stormTitle`), our label (`intensityColor`)] */
const KINDS = [
  ["super typhoon", "STY", "STY"],
  ["typhoon", "TY", "TY"],
  ["tropical storm", "TS", "TS"],
  ["tropical depression", "TD", "TD"],
  ["tropical disturbance", "DB", "DB"],
] as const;

/** The last `ddhhmm` before `now`: the text's heading has no month. Two hours ahead still counts, for clocks and slips. */
function headingTime(ddhhmm: string, now: number): number | null {
  const [d, h, m] = [0, 2, 4].map((i) => Number(ddhhmm.slice(i, i + 2))) as [number, number, number];
  if (d < 1 || d > 31 || h > 23 || m > 59) return null;
  const at = new Date(now + 2 * HOUR);
  for (let back = 0; back < 3; back++) {
    const t = Date.UTC(at.getUTCFullYear(), at.getUTCMonth() - back, d, h, m);
    // The 31st of a month without one would be the next month's first.
    if (t <= now + 2 * HOUR && new Date(t).getUTCDate() === d) return t;
  }
  return null;
}

/** The text under a heading that is underlined with dashes, up to the next one. */
function section(text: string, heading: string): string {
  const m = new RegExp(`^${heading}[^\\n]*\\n-{5,}[^\\n]*\\n([\\s\\S]*?)(?=^[^\\n]+\\n-{5,}|\\$\\$|$(?![\\s\\S]))`, "im").exec(text);
  return m?.[1]?.trim() ?? "";
}

/** Lines broken for a teleprinter, joined again into paragraphs. */
const paragraphs = (s: string) => s.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n\n");

/** One advisory, or null when it doesn't say where the storm is. */
export function parseAdvisory(raw: string, now: number): TropicalStorm | null {
  const text = raw.replace(/\r/g, "");
  const issued = headingTime(/^WTPQ\d\d PGUM (\d{6})/m.exec(text)?.[1] ?? "", now);
  const where = /^Location\.\.\.\s*(\d+(?:\.\d+)?)\s*([NS])\s+(\d+(?:\.\d+)?)\s*([EW])/im.exec(text);
  if (issued == null || !where) return null;
  const lat = Number(where[1]) * (/s/i.test(where[2]!) ? -1 : 1);
  const lon = Number(where[3]) * (/w/i.test(where[4]!) ? -1 : 1);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;

  // "Typhoon Mawar (02W) Special Advisory Number 19A", "Tropical Depression 17W Advisory Number 6"; once "TyphoonBolaven".
  const line = /^(.*?)\s+(?:(?:intermediate|special)\s+)?advisory number\s+(\d+[a-z]?)/im.exec(text);
  const said = line?.[1]?.trim() ?? "";
  const kind = KINDS.find(([words]) => said.toLowerCase().startsWith(words));
  const basin = /\b((?:WP|EP|CP)\d{6})\b/.exec(text)?.[1];
  const code = /\((\d\d[A-Z])\)/.exec(said)?.[1];
  const name = (kind ? said.slice(kind[0].length) : said).replace(/\(\d\d[A-Z]\)/, "").trim() || code || (basin ? `${basin.slice(2, 4)}${basin[0]}` : "");
  if (!name) return null;

  // "SUMMARY OF 1100 AM CHST...0100 UTC...INFORMATION": where it was then, which can be a little after the text went out.
  const utc = /^SUMMARY OF .*?\.\.\.\s*(\d\d)(\d\d) UTC/im.exec(text);
  let at = issued;
  if (utc) {
    at = Math.floor(issued / (24 * HOUR)) * 24 * HOUR + Number(utc[1]) * HOUR + Number(utc[2]) * 60_000;
    if (at - issued > 12 * HOUR) at -= 24 * HOUR;
    else if (issued - at > 12 * HOUR) at += 24 * HOUR;
  }

  const mph = /^Maximum sustained winds\.\.\.\s*(\d+) mph/im.exec(text)?.[1];
  const moving = /^Present movement\.\.\.(.*)/im.exec(text)?.[1] ?? "";
  const course = /(\d+) degrees (?:at|around) (\d+) mph/i.exec(moving);
  const watches = paragraphs(section(text, "WATCHES AND WARNINGS"));
  return {
    id: `guam-${(basin ?? code ?? name).toLowerCase()}`,
    name,
    classification: kind?.[1] ?? "",
    title: said,
    category: null,
    windKt: mph ? Number(mph) / MPH_PER_KT : null,
    pressureMb: null,
    lat,
    lon,
    movement: { towardDeg: course ? Number(course[1]) % 360 : null, speedMph: course ? Number(course[2]) : /stationary/i.test(moving) ? 0 : null },
    advisoryUrl: GUAM_URL,
    updated: new Date(at).toISOString(),
    cone: null,
    track: null,
    forecast: [],
    pastTrack: null,
    label: kind?.[2] ?? null,
    basin: "Western Pacific",
    advisory: { number: line?.[2]?.toUpperCase() ?? null, issued: new Date(issued).toISOString() },
    guam: { watches: /^none\b/i.test(watches) ? null : watches || null, last: /\blast\s+advisory\b/i.test(section(text, "NEXT ADVISORY")) },
  };
}

/** Whether an advisory still says where the storm is. */
export const advisoryStands = (s: TropicalStorm, now: number): boolean => now - Date.parse(s.advisory?.issued ?? "") <= ADVISORY_KEPT_MS;

/**
 * The newest advisory of every storm in the Mesonet's answer: texts between control characters, or a line that says
 * there were none. Null for anything else: a page about a fault mustn't pass for "no storms". `unread`: how many of
 * the numbers Guam writes under have a newest text that can't be read, so a storm that's missing or out of date.
 */
export function parseAdvisories(answer: string, now: number): { storms: TropicalStorm[]; unread: number } | null {
  if (/^\s*ERROR: Could not Find/i.test(answer)) return { storms: [], unread: 0 };
  const texts = answer.split(/(?=^WTPQ\d\d PGUM\b)/m).filter((s) => s.startsWith("WTPQ"));
  if (!texts.length) return null;
  const newest = new Map<string, TropicalStorm>();
  /** By number (WTPQ31, WTPQ32): its newest text, and whether it could be read. */
  const latest = new Map<string, { at: number; ok: boolean }>();
  let read = 0;
  for (const text of texts) {
    const s = parseAdvisory(text, now);
    const [, number, time] = /^(WTPQ\d\d) PGUM ?(\d{6})?/.exec(text)!;
    // Without a time it could be the newest.
    const at = headingTime(time ?? "", now) ?? Infinity;
    if (at >= (latest.get(number!)?.at ?? -Infinity)) latest.set(number!, { at, ok: !!s });
    if (!s) continue;
    read++;
    const have = newest.get(s.id);
    if (!have || Date.parse(s.advisory!.issued!) > Date.parse(have.advisory!.issued!)) newest.set(s.id, s);
  }
  // Written differently from now on: that's a fault too.
  if (!read) return null;
  const unread = [...latest.values()].filter((x) => !x.ok && now - x.at <= ADVISORY_KEPT_MS).length;
  return { storms: [...newest.values()].filter((s) => advisoryStands(s, now)), unread };
}
