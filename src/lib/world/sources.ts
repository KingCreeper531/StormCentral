/**
 * Who warns where, one entry each: a new country is an entry, a small real sample and a test (docs/WORLD-WARNINGS.md).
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
  /** A sentence its terms want word for word, in the language they give it in: `beside` its warnings, no smaller than these, and where the app `lists` its sources. */
  notice?: { lang: string; beside: string; lists: string };
  license: { name: string; url: string | null };
  /** One file with all that is in effect, or a list of files, each loaded once; or Japan's own kind (server/world/japan.ts): its lists of the last hours and the last week, and where its files are. */
  feed: { kind: "zip"; url: string } | { kind: "list"; urls: readonly string[] } | { kind: "jma"; url: string; week: string; files: string } | { /** ./plain */ kind: "plain"; read: "hk" | "my"; urls: readonly string[] };
  /** "in-effect": the list has only what holds now, so what isn't in it any more is over. "sent": it has what was sent lately, over or not. */
  lists: "in-effect" | "sent";
  /** Where the files of its list are, when that's another host of the same service: from nowhere else is one loaded. */
  files?: string;
  /** How often it's asked, and from when on what we have counts as old. */
  everyMs: number;
  lateMs: number;
  /**
   * With no message for so many days nobody can tell whether there's nothing to warn of or nobody who does (Albania's
   * feed has answered, empty, since 2020). For a list that says itself that it was made anew, null.
   */
  quietDays: number | null;
  /** It has no shapes. "everywhere": its warnings are for the whole territory, unless their text names a part. "in-text": they say in the text for which parts, and we don't guess. */
  shapeless?: "everywhere" | "in-text";
  /** The country and its waters, roughly: a shape that reaches out of it isn't drawn. */
  within: Bounds;
  /** Its polygons hold all the places it names beside them. */
  namesWithin?: true;
  /** The number by which it names areas whose official outlines we have (server/world/gather, `REGIONS`). `apart`: those of them that never lie in a shape beside them; `sea`: those of the sea, where we have no outlines of these. */
  regionCode?: { name: string; apart: RegExp; sea?: RegExp };
  /** Its heights are in feet, as CAP wants it, and mean "only above". */
  heights?: true;
  /** It marks everything "AllClear", new warnings (Iceland's snowstorm of Dec 28, 2026) and updates that keep one going (Dec 29): the mark says nothing there. Its Cancel takes back, its Update puts itself in the old one's place. */
  clearsFalsely?: true;
  /** It sends watches and outlooks too, or allows no other words than its own: its headline is the title, and our "... warning" isn't said. */
  ownTitle?: true;
  /** The field with its more exact name for what it warns of ("Storm" for the event "Kuling"), in the same language. Only shown: danger and level go by the event. */
  exactName?: string;
  /** The language its words are really in, where the file says another one. */
  lang?: string;
  /** Names of areas that say nothing. */
  emptyNames?: RegExp;
  /** The issuer's own level, by its own color; null without one. Never from CAP's severity: "Moderate" is orange in Germany and yellow in Norway. */
  level: (codes: Codes, says: { severity: Severity; urgency: Urgency; event: string }) => Level | null;
  /** From which step of its level on a warning stands first on a place's page, in the issuer's words. Only where the service itself says that lives are in danger or that people must act (the table in docs/WORLD-WARNINGS.md); none without. */
  leadsFrom?: number;
  /** The day it was held against the issuer's own page (docs/WORLD-WARNINGS.md has what was found). Without one it isn't shown. */
  compared: string | null;
  /** Off for another reason than that: its terms aren't settled. */
  waitsFor?: "terms";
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

/** For every service of whose lists we can't tell whether they hold all it warns of. */
const OTHERS = "Not checked here: other warnings of the same service.";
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
  leavesOut: OTHERS,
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

/**
 * The countries that publish through MeteoAlarm (EUMETNET). Its terms want the time of issue, a link, a disclaimer in its
 * own words, the unchanged original beside anything of ours, and no more than five minutes' delay on average. Off until
 * that page has been read whole and each country compared (docs/WORLD-WARNINGS.md). Most name their regions by code only,
 * whose outlines aren't free to use as far as we know: those are listed by name and never drawn.
 */
const meteoalarm = (country: string, slug: string, zone: string, issuer: string, page: string, within: Bounds, compared: string | null = null): WorldSource =>
  list(country, `https://feeds.meteoalarm.org/feeds/meteoalarm-legacy-atom-${slug}`, zone, issuer, page, within, compared, {
    credit: `${issuer}, through MeteoAlarm`,
    lists: "in-effect",
    quietDays: null,
    everyMs: 4 * MIN,
    lateMs: 15 * MIN,
    ...(!compared && { waitsFor: "terms" }),
  });

/** By https://about.metservice.com/our-data-access-policy, with our name where theirs has a gap for it. */
const METSERVICE = {
  lang: "en",
  beside: "This information is made freely available by MetService. Despite this, MetService is not associated with, and does not endorse, Storm Central or have involvement in how this information is presented.",
  lists: "This app incorporates information made freely available by MetService. Despite this, MetService is not associated with, and does not endorse, Storm Central or how this app uses MetService information.",
};

/** Two of the five statements that https://www.met.ie/about-us/specialised-services/open-data wants; the other three are its credit. */
const LIABLE = "This data is published under a Creative Commons Attribution 4.0 International (CC BY 4.0). Met Éireann does not accept any liability whatsoever for any error or omission in the data, their availability, or for any loss or damage arising from their use.";
const MET_EIREANN = { lang: "en", beside: LIABLE, lists: LIABLE };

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
    // 2 lakes, 4 the open sea, 5 the coast; the others are towns and parts of them.
    regionCode: { name: "WARNCELLID", apart: /^[245]\d{8}$/ },
    heights: true,
    emptyNames: /^polygonal event area$/i,
    level: german,
    leadsFrom: 3,
    compared: "2026-12-28",
    leavesOut: "Not checked here: other warnings of the same service, and floods, of which Germany's states warn.",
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
    exactName: "eventAwarenessName",
    leadsFrom: 3,
    compared: "2026-12-28",
    leavesOut: "Flood, landslide and avalanche warnings come from varsom.no. We don't have them.",
  },
  hub("PY", ["py-dmh-es"], "America/Asuncion", "Dirección de Meteorología e Hidrología", "https://www.meteorologia.gov.py/", [-63.5, -28.5, -53.5, -18.5], null, { emptyNames: /^mapa \d+/i }),
  // It says "en" and writes Spanish.
  hub("EC", ["ec-inamhi-es"], "America/Guayaquil", "INAMHI", "https://www.inamhi.gob.ec/", [-93, -6, -74, 3], "2026-12-28", { lang: "es" }),
  hub("GY", ["gy-hms-en"], "America/Guyana", "Hydrometeorological Service of Guyana", "https://hydromet.gov.gy/", [-62.5, 0.5, -55.5, 10], null),
  hub("CR", ["cr-imn-es"], "America/Costa_Rica", "Instituto Meteorológico Nacional", "https://www.imn.ac.cr/", [-88.5, 4.5, -81, 12], "2026-12-28", {
    // Word for word as https://www.imn.ac.cr/web/imn/terminos wants it.
    credit: "Información elaborada por Instituto Meteorológico Nacional. Ministerio de Ambiente y Energía",
  }),
  // Not to be shown before this is settled: two real-looking ones of Dec 16 and 18, 2026 are marked "Test", with the note "No se colocó el estatus" (it wasn't set).
  hub("PA", ["pa-imhpa-es"], "America/Panama", "IMHPA", "https://www.imhpa.gob.pa/", [-84.5, 5.5, -76, 12], null),
  hub("BZ", ["bz-nms-en"], "America/Belize", "National Meteorological Service of Belize", "https://nms.gov.bz/", [-90, 15, -86.5, 19], null),
  hub("DO", ["do-indomet-es"], "America/Santo_Domingo", "INDOMET", "https://www.onamet.gov.do/", [-73, 16.5, -67, 21], null),
  hub("TC", ["tc-gov-en"], "America/Grand_Turk", "Government of the Turks and Caicos Islands", "https://www.gov.tc/", [-74, 20, -70, 23.5], null),
  // Its "Test" of Dec 14, 2026 (extreme heat) reads like a real one, and no real one follows it. Nobody can tell from here: a test isn't shown.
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
  list("NZ", "https://alerts.metservice.com/cap/atom", "Pacific/Auckland", "MetService", "https://www.metservice.com/warnings/home", [165, -48.5, 180, -33], "2026-12-28", { level: colorWord, ownTitle: true, leadsFrom: 3, leavesOut: "Not checked here: the same service's warnings for the sea.", notice: METSERVICE }),
  list("FI", "https://alerts.fmi.fi/cap/feed/rss_en-GB.rss", "Europe/Helsinki", "Finnish Meteorological Institute", "https://en.ilmatieteenlaitos.fi/warnings", [16, 57.5, 33, 71], "2026-12-28", { countries: ["FI", "AX"], lists: "in-effect", quietDays: null, level: colorWord, leadsFrom: 3 }),
  // What it replaced is gone from its list ("active") at once: an Update there names what isn't in it any more, and puts no doubt on others.
  list("IS", "https://api.vedur.is/cap/v1/capbroker/active/feed/met", "Atlantic/Reykjavik", "Icelandic Meteorological Office", "https://en.vedur.is/alerts", [-40, 58, 0, 71], "2026-12-28", { lists: "in-effect", level: colorWord, leadsFrom: 3, clearsFalsely: true }),
  list("IE", "https://www.met.ie/warningsxml/rss.xml", "Europe/Dublin", "Met Éireann", "https://www.met.ie/warnings", [-16, 49, -3, 57], "2026-12-30", {
    credit: "Copyright Met Éireann. Source www.met.ie. This material has been modified from the original. Outlines: Ordnance Survey Ireland, through geoBoundaries (edited)",
    notice: MET_EIREANN,
    // What ran out or was replaced is gone from it: its own page shows the same (docs/WORLD-WARNINGS.md).
    lists: "in-effect",
    quietDays: null,
    files: "https://cap.met.ie",
    leadsFrom: 3,
    regionCode: { name: "EMMA_ID", apart: /^EI\d+$/, sea: /^EI8(?:0[5-9]|1\d|2[0-5])$/ },
  }),
  {
    ...list("JP", "", "Asia/Tokyo", "Japan Meteorological Agency", "https://www.jma.go.jp/bosai/warning/", [122, 20, 154, 46], "2026-12-28"),
    // Outlines thinned and put together by us, which its terms want said.
    credit: "Japan Meteorological Agency (outlines edited)",
    license: { name: "PDL 1.0", url: "https://www.digital.go.jp/resources/open_data/public_data_license_v1.0" },
    feed: { kind: "jma", url: "https://www.data.jma.go.jp/developer/xml/feed/extra.xml", week: "https://www.data.jma.go.jp/developer/xml/feed/extra_l.xml", files: "https://www.data.jma.go.jp/developer/xml/data/" },
    lists: "in-effect",
    everyMs: 3 * MIN,
    // Some office writes every few minutes, day and night.
    quietDays: 1,
    level: () => null,
    ownTitle: true,
    // 危険警報, "everyone out of dangerous places", and 特別警報, once in decades.
    leadsFrom: 3,
    leavesOut: "Not checked here: the same agency's warnings of rivers, tsunamis and volcanoes.",
  },
  {
    ...list("HK", "", "Asia/Hong_Kong", "Hong Kong Observatory", "https://www.hko.gov.hk/en/wxinfo/dailywx/wxwarntoday.htm", [113.7, 22.1, 114.6, 22.7], null),
    credit: "Hong Kong Observatory, through DATA.GOV.HK",
    license: { name: "DATA.GOV.HK", url: "https://data.gov.hk/en/terms-and-conditions" },
    feed: { kind: "plain", read: "hk", urls: ["warnsum&lang=en", "warnsum&lang=tc", "warningInfo&lang=en", "warningInfo&lang=tc"].map((what) => `https://data.weather.gov.hk/weatherAPI/opendata/weather.php?dataType=${what}`) },
    lists: "in-effect",
    everyMs: 3 * MIN,
    // An empty answer is what it says on a quiet day.
    quietDays: null,
    shapeless: "everywhere",
    leavesOut: undefined,
    level: () => null,
    ownTitle: true,
    leadsFrom: 3,
  },
  {
    ...list("MY", "", "Asia/Kuala_Lumpur", "MET Malaysia", "https://www.met.gov.my/en/forecast/weather/warning/", [98, 0, 120, 9], null),
    credit: "MET Malaysia, through data.gov.my",
    feed: { kind: "plain", read: "my", urls: ["https://api.data.gov.my/weather/warning/?limit=100"] },
    lists: "in-effect",
    // "No Advisory", too, is said anew each day.
    quietDays: 3,
    shapeless: "in-text",
    level: () => null,
    ownTitle: true,
  },
  meteoalarm("AD", "andorra", "Europe/Andorra", "Servei Meteorològic Nacional d'Andorra", "https://www.meteo.ad/alertes", [1, 42, 2.2, 43]),
  meteoalarm("AT", "austria", "Europe/Vienna", "GeoSphere Austria", "https://www.geosphere.at/", [9, 46, 17.6, 49.5]),
  meteoalarm("BE", "belgium", "Europe/Brussels", "Institut Royal Météorologique / Koninklijk Meteorologisch Instituut", "https://www.meteo.be/", [1.5, 49, 7, 52.5]),
  meteoalarm("BA", "bosnia-herzegovina", "Europe/Sarajevo", "Hydrometeorological services of Bosnia and Herzegovina", "https://rhmzrs.com/", [15, 42, 20.2, 45.8]),
  meteoalarm("BG", "bulgaria", "Europe/Sofia", "National Institute of Meteorology and Hydrology", "https://www.meteo.bg/en", [21.5, 40.5, 32, 44.8]),
  meteoalarm("HR", "croatia", "Europe/Zagreb", "DHMZ", "https://meteo.hr/", [12.5, 41.5, 20, 47]),
  meteoalarm("CY", "cyprus", "Asia/Nicosia", "Department of Meteorology, Cyprus", "https://www.dom.org.cy/", [31, 33.5, 35.5, 36.5]),
  meteoalarm("CZ", "czechia", "Europe/Prague", "ČHMÚ", "https://vystrahy-cr.chmi.cz/", [11.5, 48, 19.4, 51.6]),
  meteoalarm("DK", "denmark", "Europe/Copenhagen", "Danish Meteorological Institute", "https://www.dmi.dk/", [3, 53.5, 17, 59]),
  meteoalarm("EE", "estonia", "Europe/Tallinn", "Estonian Environment Agency", "https://www.ilmateenistus.ee/ilm/prognoosid/hoiatused/", [19.5, 56.5, 29, 61]),
  meteoalarm("FR", "france", "Europe/Paris", "Météo-France", "https://vigilance.meteofrance.fr/", [-10, 41, 10.5, 52.5]),
  meteoalarm("GR", "greece", "Europe/Athens", "Hellenic National Meteorological Service", "https://www.emy.gr/", [18, 33, 31, 42.5]),
  meteoalarm("HU", "hungary", "Europe/Budapest", "HungaroMet", "https://www.met.hu/idojaras/veszelyjelzes/", [15.5, 45.2, 23.5, 49.2]),
  meteoalarm("IL", "israel", "Asia/Jerusalem", "Israel Meteorological Service", "https://ims.gov.il/en/IMSWarnings", [32, 28.5, 37, 34.5]),
  meteoalarm("IT", "italy", "Europe/Rome", "Servizio Meteorologico dell'Aeronautica Militare", "https://www.meteoam.it/", [5.5, 34, 21, 48]),
  meteoalarm("LV", "latvia", "Europe/Riga", "Latvian Environment, Geology and Meteorology Centre", "https://bridinajumi.meteo.lv/", [17.5, 55, 29, 59.5]),
  meteoalarm("LT", "lithuania", "Europe/Vilnius", "Lithuanian Hydrometeorological Service", "https://www.meteo.lt/", [17.5, 53.3, 27.5, 57]),
  meteoalarm("LU", "luxembourg", "Europe/Luxembourg", "MeteoLux", "https://www.meteolux.lu/", [5.2, 49, 7, 50.7]),
  meteoalarm("MT", "malta", "Europe/Malta", "Meteorological Office, Malta", "https://www.maltairport.com/weather/", [12, 34, 17, 37.5]),
  meteoalarm("MD", "moldova", "Europe/Chisinau", "Autoritatea de Meteorologie și Monitoring de Mediu", "https://www.meteo.md/index.php/en/weather/current-warnings", [26, 45, 31, 49]),
  meteoalarm("ME", "montenegro", "Europe/Podgorica", "Institute of Hydrometeorology and Seismology of Montenegro", "https://www.meteo.co.me/", [17, 41, 21, 44]),
  meteoalarm("NL", "netherlands", "Europe/Amsterdam", "KNMI", "https://www.knmi.nl/nederland-nu/weer/waarschuwingen", [1.5, 50, 8, 56.5]),
  meteoalarm("PL", "poland", "Europe/Warsaw", "IMGW-PIB", "https://meteo.imgw.pl/dyn/?osmet=true", [13, 48.5, 25, 57]),
  meteoalarm("PT", "portugal", "Europe/Lisbon", "Instituto Português do Mar e da Atmosfera", "https://www.ipma.pt/en/otempo/prev-sam/", [-36, 28, -5, 43.5]),
  meteoalarm("MK", "republic-of-north-macedonia", "Europe/Skopje", "Hydrometeorological Service of North Macedonia", "https://www.meteo.gov.mk/", [20, 40.3, 23.5, 42.9]),
  meteoalarm("RO", "romania", "Europe/Bucharest", "Administrația Națională de Meteorologie", "https://www.meteoromania.ro/", [19.5, 43, 33, 49]),
  meteoalarm("RS", "serbia", "Europe/Belgrade", "RHMZ", "https://www.meteoalarm.rs/eng/meteo_alarm.php", [18, 41.5, 23.7, 46.8]),
  meteoalarm("SK", "slovakia", "Europe/Bratislava", "Slovenský hydrometeorologický ústav", "https://www.shmu.sk/?page=987", [16.2, 47.2, 23.2, 50.2]),
  meteoalarm("SI", "slovenia", "Europe/Ljubljana", "ARSO", "https://meteo.arso.gov.si/", [12.8, 45, 17.2, 47.4]),
  meteoalarm("ES", "spain", "Europe/Madrid", "AEMET", "https://www.aemet.es/es/eltiempo/prediccion/avisos", [-22, 25, 7, 46]),
  meteoalarm("SE", "sweden", "Europe/Stockholm", "SMHI", "https://www.smhi.se/en/weather/warnings-and-forecasts/warnings-and-advisories/warnings", [7, 53.5, 27, 70]),
  meteoalarm("CH", "switzerland", "Europe/Zurich", "MeteoSwiss", "https://www.meteoswiss.admin.ch/", [5.4, 45.3, 11, 48.3]),
  meteoalarm("UA", "ukraine", "Europe/Kyiv", "Ukrainian Hydrometeorological Center", "https://www.meteo.gov.ua/en/", [21, 43, 41, 53]),
  meteoalarm("GB", "united-kingdom", "Europe/London", "Met Office and the flood services of the United Kingdom", "https://www.metoffice.gov.uk/weather/warnings-and-advice/uk-warnings", [-16, 47, 6, 64]),
];

export const sourceOf = (id: string) => SOURCES.find((s) => s.id === id);
