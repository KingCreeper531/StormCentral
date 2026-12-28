/**
 * Who warns where, one entry each: a new country is an entry, a small real sample and a test (docs/WORLD-WARNINGS.md).
 * What we know of each and its terms, with quotes: research/world-warnings/SOURCES.md.
 */
import type { Bounds } from "./shape";
import type { Level, Severity, Urgency } from "./types";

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
  /** It marks new warnings "AllClear", which they aren't (Iceland's snowstorm of Dec 28, 2026): then only its Update and Cancel take back. */
  clearsFalsely?: true;
  /** It sends watches and outlooks too, or allows no other words than its own: its headline is the title, and our "... warning" isn't said. */
  ownTitle?: true;
  /** The language its words are really in, where the file says another one. */
  lang?: string;
  /** Names of areas that say nothing. */
  emptyNames?: RegExp;
  /** The issuer's own level, by its own color; null without one. Never from CAP's severity: "Moderate" is orange in Germany and yellow in Norway. */
  level: (codes: Codes, says: { severity: Severity; urgency: Urgency; event: string }) => Level | null;
  /** From which step of its level on a warning stands first on a place's page, in the issuer's words. Only by a rule for this country; none without. */
  leadsFrom?: number;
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
/**
 * Germany's four, in its own color ("251 140 0"). Its two upper ones, of severe weather, go by CAP's word in its files:
 * "Severe" is red there and "Extreme" violet. Not a pre-warning ("Future"), nor heat and UV, which have a scale of their own.
 */
const GERMAN: Partial<Record<Severity, Level>> = { Minor: COLORS.yellow, Moderate: COLORS.orange, Severe: COLORS.red, Extreme: COLORS.violet };
function german(codes: Codes, { severity, urgency, event }: Parameters<WorldSource["level"]>[1]): Level | null {
  const parts = (codes.find(([n]) => n === "AREA_COLOR")?.[1] ?? "").trim().split(/\s+/).map(Number);
  const own = parts.length === 3 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ? `#${parts.map((n) => n.toString(16).padStart(2, "0")).join("")}` : null;
  const level = urgency === "Future" || /HITZE|WÄRME|UV/i.test(event) ? undefined : GERMAN[severity];
  return level ? { ...level, color: own ?? level.color } : own ? { word: "", color: own, step: 0 } : null;
}

/** "yellow", in a parameter of that name (Finland's, Iceland's, New Zealand's), with its own shade where it says one. */
function colorWord(codes: Codes): Level | null {
  const get = (name: RegExp) => codes.find(([n]) => name.test(n))?.[1].trim() ?? "";
  const level = COLORS[get(/^colou?r(code)?$/i).toLowerCase()];
  const own = get(/^colou?rcodehex$/i);
  return level ? { ...level, ...(/^#[\da-f]{6}$/i.test(own) && { color: own.toLowerCase() }) } : null;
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


const PUBLIC = { name: "Public domain", url: null };
/** A service with a list of its own of warning files. */
const list = (country: string, url: string, zone: string, issuer: string, page: string, within: Bounds, compared: string | null, more: Partial<WorldSource> = {}): WorldSource => ({
  ...hub(country, [], zone, issuer, page, within, compared),
  credit: issuer,
  license: { name: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/" },
  feed: { kind: "list", urls: [url] },
  level: awareness,
  ...more,
});

export const SOURCES: readonly WorldSource[] = [
  {
    id: "de",
    countries: ["DE"],
    zone: "Europe/Berlin",
    issuer: "Deutscher Wetterdienst",
    page: "https://www.dwd.de/warnungen",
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
    leadsFrom: 3,
    compared: "2026-12-28",
    leavesOut: "Floods are warned of by the states, not here.",
  },
  {
    id: "no",
    countries: ["NO"],
    zone: "Europe/Oslo",
    issuer: "MET Norway",
    page: "https://www.met.no/vaer-og-klima/ekstremvaervarsler-og-andre-farevarsler",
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
  hub("DO", ["do-indomet-es"], "America/Santo_Domingo", "INDOMET", "https://www.onamet.gov.do/", [-73, 16.5, -67, 21], null),
  hub("TC", ["tc-gov-en"], "America/Grand_Turk", "Government of the Turks and Caicos Islands", "https://www.gov.tc/", [-74, 20, -70, 23.5], null),
  hub("BW", ["bw-met-en"], "Africa/Gaborone", "Department of Meteorological Services, Botswana", "https://www.weather.info.bw/", [19, -28, 30, -17], "2026-12-28"),
  hub("MG", ["mg-meteo-en"], "Indian/Antananarivo", "Météo Madagascar", "https://www.meteomadagascar.mg/", [40, -29, 53, -10], null),
  hub("MU", ["mu-mms-en"], "Indian/Mauritius", "Mauritius Meteorological Services", "https://metservice.intnet.mu/", [54, -23, 66, -8], null),
  hub("EG", ["eg-ema-en"], "Africa/Cairo", "Egyptian Meteorological Authority", "https://nwp.gov.eg/", [23, 20.5, 38.5, 34], null),
  hub("LY", ["ly-nmc-ar"], "Africa/Tripoli", "Libyan National Meteorological Center", "https://lnmc.ly/", [8, 18, 27, 36], null),
  hub("SZ", ["sz-met-en"], "Africa/Mbabane", "Eswatini Meteorological Service", "https://www.swazimet.gov.sz/", [30, -28, 33, -25], null),
  hub("CM", ["cm-meteo-fr", "cm-meteo-en"], "Africa/Douala", "Direction de la Météorologie Nationale", "https://www.meteo-cameroon.net/", [7, 1, 17, 14], null),
  list("MX", "https://smn.conagua.gob.mx/tools/PHP/feedsmn/cap.php", "America/Mexico_City", "Servicio Meteorológico Nacional", "https://smn.conagua.gob.mx/es/", [-119, 12, -85, 34], "2026-12-28"),
  list("CL", "https://archivos.meteochile.gob.cl/portaldmc/rss/rss.php", "America/Santiago", "Dirección Meteorológica de Chile", "https://www.meteochile.gob.cl/", [-110, -58, -65, -16], "2026-12-28", { license: PUBLIC }),
  list("UY", "https://www.inumet.gub.uy/reportes/riesgo/rss.xml", "America/Montevideo", "INUMET", "https://www.inumet.gub.uy/", [-60, -37, -52, -29], null, { license: PUBLIC }),
  list("JM", "https://alert.metservice.gov.jm/capfeed.php", "America/Jamaica", "Meteorological Service of Jamaica", "https://metservice.gov.jm/", [-80, 16, -74.5, 19.5], null),
  list("DZ", "https://ametvigilance.meteo.dz/rss/rss_meteo_dz.xml", "Africa/Algiers", "Office National de la Météorologie", "https://ametvigilance.meteo.dz/", [-9.5, 18, 13, 38.5], "2026-12-28"),
  list("NZ", "https://alerts.metservice.com/cap/atom", "Pacific/Auckland", "MetService", "https://www.metservice.com/warnings/home", [165, -48.5, 180, -33], "2026-12-28", { level: colorWord, ownTitle: true, leavesOut: "Warnings for the sea aren't in its list." }),
  list("FI", "https://alerts.fmi.fi/cap/feed/rss_en-GB.rss", "Europe/Helsinki", "Finnish Meteorological Institute", "https://en.ilmatieteenlaitos.fi/warnings", [16, 57.5, 33, 71], "2026-12-28", { lists: "in-effect", quietDays: null, level: colorWord }),
  list("IS", "https://api.vedur.is/cap/v1/capbroker/active/feed/met", "Atlantic/Reykjavik", "Icelandic Meteorological Office", "https://en.vedur.is/alerts", [-40, 58, 0, 71], "2026-12-28", { level: colorWord, clearsFalsely: true }),
];

export const sourceOf = (id: string) => SOURCES.find((s) => s.id === id);
