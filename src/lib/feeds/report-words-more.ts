/** Words for a report's own card, beyond its line on the map and in the list (./report-words). */
import type { StormReportKind } from "./storm-reports";
import type { ReportGroup } from "./report-words";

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

export const REPORT_GROUPS: readonly ReportGroup[] = ["tornado", "hail", "wind", "flood", "other"];

export function reportGroup(kind: StormReportKind): ReportGroup {
  switch (kind) {
    case "tornado":
    case "hail":
    case "flood":
      return kind;
    case "wind":
    case "wind-damage":
      return "wind";
    default:
      return "other";
  }
}

/** Marine reports have a code for the waters where others have the state. */
const WATERS: Readonly<Record<string, string>> = {
  AM: "Atlantic waters", AN: "Atlantic waters", GM: "Gulf waters", PZ: "Pacific waters", PH: "Hawaiian waters", PK: "Alaskan waters",
  LC: "Lake St. Clair", LE: "Lake Erie", LH: "Lake Huron", LM: "Lake Michigan", LO: "Lake Ontario", LS: "Lake Superior", SL: "St. Lawrence River",
};

/** The state a report is from, or the waters by their name: "GM" is "Gulf waters". Only the waters are translated: "OK" is Oklahoma here, not the word on a button. */
export const reportRegion = (state: string | null | undefined, t: (words: string) => string): string | null => (!state ? null : WATERS[state] ? t(WATERS[state]) : state);

/** A report's county. Marine reports have the forecast zone's code there ("GMZ634"), which says nothing. */
export const reportCounty = (county: string | null | undefined): string | null => (county && !/^[A-Z]{2}Z\d{3}$/.test(county) ? placeName(county) : null);

const ACRONYMS: Record<string, string> = {
  "ASOS/AWOS": "ASOS/AWOS",
  NWS: "NWS",
  NOAA: "NOAA",
  ASOS: "ASOS",
  AWOS: "AWOS",
  CWOP: "CWOP",
  DOT: "DOT",
  FAA: "FAA",
  USGS: "USGS",
  EM: "EM",
  COCORAHS: "CoCoRaHS",
};

/** The NWS's own short forms for who reported it, written out. Some come cut off at 17 letters. */
const SOURCES: Record<string, string> = {
  "911 CALL CENTER": "911 call center",
  "CO-OP OBSERVER": "Co-op observer",
  "C-MAN STATION": "C-MAN station",
  "DEPARTMENT OF HIG": "Department of highways",
  "DEPT OF HIGHWAYS": "Department of highways",
  "EMERGENCY MNGR": "Emergency manager",
  "FIRE DEPT/RESCUE": "Fire department/rescue",
  "OFFICIAL NWS OBS": "Official NWS observation",
  "OTHER FEDERAL": "Other federal agency",
  "PARK/FOREST SRVC": "Park/forest service",
};
/** Those that only need sentence case. */
const PLAIN_SOURCES = new Set(["AMATEUR RADIO", "BROADCAST MEDIA", "BUOY", "COCORAHS", "COUNTY OFFICIAL", "LAW ENFORCEMENT", "LOCAL OFFICIAL", "MESONET", "NEWSPAPER", "NWS EMPLOYEE", "NWS STORM SURVEY", "PUBLIC", "STORM CHASER", "TRAINED SPOTTER", "UTILITY COMPANY"]);

/** Who reported it: "Emergency Mngr" → "Emergency manager", "NWS STORM SURVEY" → "NWS storm survey". One that isn't known and isn't all capitals stays as it is. */
export function sourceLabel(s: string | null | undefined): string {
  const t = (s ?? "").trim().replace(/\s+/g, " ");
  const up = t.toUpperCase();
  if (SOURCES[up]) return SOURCES[up];
  if (!t || (/[a-z]/.test(t) && !PLAIN_SOURCES.has(up))) return t;
  return up
    .replace(/\bMNGR\b/g, "MANAGER")
    .replace(/\bDEPT\b/g, "DEPARTMENT")
    .split(" ")
    .map((w, i) => {
      const known = ACRONYMS[w];
      if (known) return known;
      const low = w.toLowerCase();
      return i === 0 ? low.charAt(0).toUpperCase() + low.slice(1) : low;
    })
    .join(" ");
}
