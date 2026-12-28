/**
 * Who warns where, one entry each: a new country is an entry, a small real sample and a test (docs/WORLD-WARNINGS.md).
 * What we know of each and its terms, with quotes: research/world-warnings/SOURCES.md.
 */
import type { Bounds } from "./shape";
import type { Level } from "./types";

type Codes = readonly (readonly [name: string, value: string])[];

export interface WorldSource {
  /** Short, and never used for another one again: ids of warnings begin with it. */
  id: string;
  /** ISO 3166-1, two letters: the countries it warns for, whole. */
  countries: readonly string[];
  /** The clocks its times are told by. */
  zone: string;
  /** Who warns, by its own name. */
  issuer: string;
  /** The issuer's page of warnings, for whoever wants to see for themselves. */
  page: string;
  /** Credit line, as its terms want it, and the license. */
  credit: string;
  license: { name: string; url: string | null };
  /** One file with all that is in effect, or a list of files, each loaded once. */
  feed: { kind: "zip"; url: string } | { kind: "list"; urls: readonly string[] };
  /** "in-effect": the list has only what holds now, so what isn't in it any more is over. "sent": it has what was sent lately, over or not. */
  lists: "in-effect" | "sent";
  /** How often it's asked, and from when on what we have counts as old. */
  everyMs: number;
  lateMs: number;
  /**
   * With no message for so many days nobody can tell whether there's nothing to warn of or nobody who does (Albania's
   * feed has answered, empty, since 2020). For a list that says itself that it was made anew, null.
   */
  quietDays: number | null;
  /** The country and its waters, roughly: a shape that reaches out of it isn't drawn. */
  within: Bounds;
  /** Its polygons hold all the places it names beside them. */
  namesWithin?: true;
  /** Its heights are in feet, as CAP wants it, and mean "only above". */
  heights?: true;
  /** The language its words are really in, where the file says another one. */
  lang?: string;
  /** Names of areas that say nothing. */
  emptyNames?: RegExp;
  /** The issuer's own level, by its own color; null without one. Never from CAP's severity: "Moderate" is orange in Germany and yellow in Norway. */
  level: (codes: Codes) => Level | null;
  /** The day it was held against the issuer's own page (docs/WORLD-WARNINGS.md has what was found). Without one it isn't shown. */
  compared: string | null;
  /** What it doesn't have, in English, a key for `t`. */
  leavesOut?: string;
}

const MIN = 60_000;
const COLORS: Record<string, Level> = {
  yellow: { word: "Yellow", color: "#ffeb3b", step: 1 },
  orange: { word: "Orange", color: "#fb8c00", step: 2 },
  red: { word: "Red", color: "#e53935", step: 3 },
  violet: { word: "Violet", color: "#880e4f", step: 4 },
};
/** MeteoAlarm's "2; yellow; Moderate". */
const awareness = (codes: Codes) => COLORS[/^\s*\d\s*;\s*(\w+)/.exec(codes.find(([n]) => n === "awareness_level")?.[1] ?? "")?.[1]?.toLowerCase() ?? ""] ?? null;
/** Germany's "251 140 0". The four of its warnings; another one (its pre-warnings', heat's) keeps its color and has no word. */
const GERMAN: Record<string, Level> = { "255 235 59": COLORS.yellow!, "251 140 0": COLORS.orange!, "229 57 53": COLORS.red!, "136 14 79": COLORS.violet! };
function german(codes: Codes): Level | null {
  const rgb = codes.find(([n]) => n === "AREA_COLOR")?.[1].trim();
  if (!rgb) return null;
  if (GERMAN[rgb]) return GERMAN[rgb];
  const parts = rgb.split(/\s+/).map(Number);
  return parts.length === 3 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ? { word: "", color: `#${parts.map((n) => n.toString(16).padStart(2, "0")).join("")}`, step: 0 } : null;
}

const HUB = "https://cap-sources.s3.amazonaws.com";
/** The countries whose services publish through the Alert Hub's tool: alike in all but these. Drawn areas, no levels. */
const hub = (country: string, ids: readonly string[], zone: string, issuer: string, page: string, within: Bounds, compared: string | null, more: Partial<WorldSource> = {}): WorldSource => ({
  id: country.toLowerCase(),
  countries: [country],
  zone,
  issuer,
  page,
  credit: `${issuer}, through the Alert Hub`,
  license: { name: "Public domain", url: null },
  feed: { kind: "list", urls: ids.map((id) => `${HUB}/${id}/rss.xml`) },
  lists: "sent",
  everyMs: 5 * MIN,
  lateMs: 20 * MIN,
  quietDays: 30,
  within,
  level: () => null,
  compared,
  ...more,
});


export const SOURCES: readonly WorldSource[] = [
  {
    id: "de",
    countries: ["DE"],
    zone: "Europe/Berlin",
    issuer: "Deutscher Wetterdienst",
    page: "https://www.dwd.de/DE/wetter/warnungen/warnWetter_node.html",
    credit: "Deutscher Wetterdienst; © GeoBasis-DE / BKG 2021 (modified)",
    license: { name: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/" },
    feed: { kind: "zip", url: "https://opendata.dwd.de/weather/alerts/cap/COMMUNEUNION_DWD_STAT/Z_CAP_C_EDZW_LATEST_PVW_STATUS_PREMIUMDWD_COMMUNEUNION_MUL.zip" },
    lists: "in-effect",
    everyMs: 3 * MIN,
    lateMs: 25 * MIN,
    quietDays: null,
    within: [3, 46.8, 16, 56.5],
    // Beside each shape stand the towns that lie in it, by number.
    namesWithin: true,
    heights: true,
    emptyNames: /^polygonal event area$/i,
    level: german,
    compared: "2026-12-28",
    leavesOut: "Floods are warned of by the states, not here.",
  },
  {
    id: "no",
    countries: ["NO"],
    zone: "Europe/Oslo",
    issuer: "MET Norway",
    page: "https://www.met.no/vaer-og-klima/farevarsel-og-andre-faremeldinger",
    credit: "MET Norway",
    license: { name: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/" },
    feed: { kind: "list", urls: ["https://api.met.no/weatherapi/metalerts/2.0/current.xml"] },
    lists: "in-effect",
    everyMs: 5 * MIN,
    lateMs: 25 * MIN,
    quietDays: null,
    within: [-15, 54, 45, 83],
    level: awareness,
    compared: "2026-12-28",
    leavesOut: "Floods, landslides and avalanches come from varsom.no, not from here.",
  },
  hub("PY", ["py-dmh-es"], "America/Asuncion", "Dirección de Meteorología e Hidrología", "https://www.meteorologia.gov.py/", [-63.5, -28.5, -53.5, -18.5], null, { emptyNames: /^mapa \d+/i }),
  // It says "en" and writes Spanish.
  hub("EC", ["ec-inamhi-es"], "America/Guayaquil", "INAMHI", "https://www.inamhi.gob.ec/", [-93, -6, -74, 3], "2026-12-28", { lang: "es" }),
  hub("GY", ["gy-hms-en"], "America/Guyana", "Hydrometeorological Service of Guyana", "https://hydromet.gov.gy/", [-62.5, 0.5, -55.5, 10], null),
  hub("CR", ["cr-imn-es"], "America/Costa_Rica", "Instituto Meteorológico Nacional", "https://www.imn.ac.cr/", [-88.5, 4.5, -81, 12], "2026-12-28"),
  hub("PA", ["pa-imhpa-es"], "America/Panama", "IMHPA", "https://www.imhpa.gob.pa/", [-84.5, 5.5, -76, 12], null),
  hub("BZ", ["bz-nms-en"], "America/Belize", "National Meteorological Service of Belize", "https://nms.gov.bz/", [-90, 15, -86.5, 19], null),
  hub("DO", ["do-indomet-es"], "America/Santo_Domingo", "INDOMET", "https://indomet.gob.do/", [-73, 16.5, -67, 21], null),
  hub("TC", ["tc-gov-en"], "America/Grand_Turk", "Government of the Turks and Caicos Islands", "https://www.gov.tc/", [-74, 20, -70, 23.5], null),
  hub("BW", ["bw-met-en"], "Africa/Gaborone", "Department of Meteorological Services, Botswana", "https://www.weather.gov.bw/", [19, -28, 30, -17], "2026-12-28"),
  hub("MG", ["mg-meteo-en"], "Indian/Antananarivo", "Météo Madagascar", "https://www.meteomadagascar.mg/", [40, -29, 53, -10], null),
  hub("MU", ["mu-mms-en"], "Indian/Mauritius", "Mauritius Meteorological Services", "https://metservice.intnet.mu/", [54, -23, 66, -8], null),
  hub("EG", ["eg-ema-en"], "Africa/Cairo", "Egyptian Meteorological Authority", "https://ema.gov.eg/", [23, 20.5, 38.5, 34], null),
  hub("LY", ["ly-nmc-ar"], "Africa/Tripoli", "Libyan National Meteorological Center", "https://lnmc.ly/", [8, 18, 27, 36], null),
  hub("SZ", ["sz-met-en"], "Africa/Mbabane", "Eswatini Meteorological Service", "https://www.swazimet.gov.sz/", [30, -28, 33, -25], null),
  hub("CM", ["cm-meteo-fr", "cm-meteo-en"], "Africa/Douala", "Direction de la Météorologie Nationale", "https://www.meteocameroon.gov.cm/", [7, 1, 17, 14], null),
];

export const sourceOf = (id: string) => SOURCES.find((s) => s.id === id);
