/**
 * Everything the newsroom knows today: the national weather picture from free
 * government data, gathered into one plain object the writer reads. Each part
 * is fetched on its own; a source that fails is listed in `missing` and the
 * rest still go in. Every fact carries the source it came from, so a story
 * can cite it.
 */
import { drawable, maxProbability, regionOf, type GeoCollection } from "../shorts/meta";
import { parseOutlook } from "../shorts/spc-outlook";
import { parseFires } from "../shorts/kinds/fire";
import { severeReports, summarize as summarizeSevere } from "../shorts/kinds/recap";
import { snowReports, summarize as summarizeSnow } from "../shorts/kinds/snow";
import { stageName, toMph } from "../shorts/kinds/tropical";
import { STATE_NAMES } from "../shorts/narration";
import { threeTries } from "../shorts/source";
import { HttpError } from "../src/lib/api/http-error";
import { lsrUrl, parseLsrGeoJson } from "../src/lib/feeds/storm-parse";
import { parseCurrentStorms } from "../src/lib/feeds/tropical-parse";

const UA = "StormCentral/stories (github.com/KingCreeper531/StormCentral)";
const NWS = "https://api.weather.gov";
const SPC = "https://www.spc.noaa.gov/products/outlook";
const WFIGS = "https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services";

export interface Source {
  id: string;
  name: string;
  url: string;
}

export interface Briefing {
  /** When it was gathered (ISO) and the day it's for, in US Eastern time. */
  gathered: string;
  day: string;
  sources: Source[];
  outlook?: {
    day1: { risk: string | null; region: string; summary: string; tornadoPercent: number; windPercent: number; hailPercent: number };
    day2: string | null;
    day3: string | null;
  };
  stormReports?: {
    window: string;
    tornado: number;
    wind: number;
    hail: number;
    statesWithMostReports: string[];
    statesWithTornadoReports: string[];
    largestHail: { inches: number; place: string } | null;
    strongestGust: { mph: number; place: string } | null;
  };
  snow?: { window: string; placesWithAnInch: number; placesWithSixInches: number; placesWithAFoot: number; biggest: { inches: number; place: string }[] };
  /** Land alerts (marine ones left out), by type. */
  alerts?: AlertCounts;
  tropical?: { name: string; stage: string; windMph: number | null; pressureMb: number | null; moving: string | null; basin: string | null }[];
  wildfires?: { name: string; state: string; acres: number; percentContained: number | null }[];
  /** The Weather Prediction Center's national forecast discussion: the big picture in a forecaster's words. */
  nationalDiscussion?: string;
  /** WPC's storm summary, when a significant storm is being tracked (issued in the last 30 hours). */
  stormSummary?: string;
  missing: string[];
}

/** Up to three tries: a source that's missing for a moment would be missing from the stories of half a day. */
const json = <T>(url: string) =>
  threeTries(new URL(url).host, async () => {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new HttpError(`${new URL(url).host} ${res.status}`, res.status, url);
    return (await res.json()) as T;
  });

/** The newest text product of a type (SWO = SPC outlooks, PMDSPD = WPC's short range discussion). */
async function latestProduct(type: string, location: string): Promise<{ text: string; issued: string; id: string }> {
  const list = await json<{ "@graph"?: { id: string }[] }>(`${NWS}/products/types/${type}/locations/${location}`);
  const id = list["@graph"]?.[0]?.id;
  if (!id) throw new Error(`No ${type} ${location} product`);
  const p = await json<{ productText: string; issuanceTime: string }>(`${NWS}/products/${id}`);
  return { text: p.productText, issued: p.issuanceTime, id };
}

const RISK_NAMES: Record<string, string> = { TSTM: "general thunderstorms", MRGL: "Marginal", SLGT: "Slight", ENH: "Enhanced", MDT: "Moderate", HIGH: "High" };
const CAT_ORDER = ["TSTM", "MRGL", "SLGT", "ENH", "MDT", "HIGH"];
const topCategory = (fc: GeoCollection) => {
  const labels = drawable(fc).features.map((f) => String(f.properties.LABEL ?? ""));
  const best = CAT_ORDER.filter((c) => labels.includes(c)).at(-1);
  return best && best !== "TSTM" ? `${RISK_NAMES[best]} Risk` : best ? "general thunderstorms only" : "no thunderstorms forecast";
};
/** The states an alert covers, from its zone codes ("NCZ012" → NC); marine zones ("ANZ...") have none. */
const statesOf = (ugc: string[] | undefined) => [...new Set((ugc ?? []).map((z) => z.slice(0, 2)).filter((s) => s in STATE_NAMES))];
export interface AlertCounts {
  inEffectNow: number;
  /** Issued ahead of time: they begin later today or in the next days. */
  startingLater: number;
  byEvent: { event: string; inEffectNow: number; startingLater: number; states: string[] }[];
}
type AlertFeature = { properties?: { event?: string; onset?: string | null; geocode?: { UGC?: string[] } } };

/** The land alerts by type, the ones in effect apart from the ones that haven't begun: about half of what the NWS has out is ahead of time. */
export function countAlerts(features: readonly AlertFeature[], now: number): AlertCounts {
  const byEvent = new Map<string, { inEffectNow: number; startingLater: number; states: Set<string> }>();
  const total = { inEffectNow: 0, startingLater: 0 };
  for (const { properties: p } of features) {
    const st = statesOf(p?.geocode?.UGC);
    if (!p?.event || !st.length) continue;
    const e = byEvent.get(p.event) ?? { inEffectNow: 0, startingLater: 0, states: new Set<string>() };
    const when = Date.parse(p.onset ?? "") > now ? "startingLater" : "inEffectNow";
    e[when]++;
    total[when]++;
    for (const s of st) e.states.add(s);
    byEvent.set(p.event, e);
  }
  const count = (e: { inEffectNow: number; startingLater: number }) => e.inEffectNow + e.startingLater;
  return {
    ...total,
    byEvent: [...byEvent.entries()]
      .sort((a, c) => count(c[1]) - count(a[1]))
      .slice(0, 20)
      .map(([event, e]) => ({ event, inEffectNow: e.inEffectNow, startingLater: e.startingLater, states: [...e.states].slice(0, 12) })),
  };
}
/** A product's body: the header lines and the sign-off dropped, lines joined into paragraphs. */
const productBody = (text: string, max: number) =>
  text
    .split(/\n\s*\n/)
    .slice(2)
    .join("\n\n")
    .replace(/\n(?!\n)/g, " ")
    .replace(/ {2,}/g, " ")
    .replace(/\$\$[\s\S]*$/, "")
    .trim()
    .slice(0, max);

/** Gathers the day's weather. `now` is for tests and replays. */
export async function collectBriefing(now = Date.now()): Promise<Briefing> {
  const b: Briefing = {
    gathered: new Date(now).toISOString(),
    day: new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(now),
    sources: [],
    missing: [],
  };
  const source = (s: Source) => b.sources.some((x) => x.id === s.id) || b.sources.push(s);
  const part = async (name: string, run: () => Promise<void>) => {
    try {
      await run();
    } catch (err) {
      b.missing.push(`${name}: ${err instanceof Error ? err.message : err}`);
    }
  };
  const window24 = `${new Date(now - 24 * 3_600_000).toISOString()} to ${new Date(now).toISOString()}`;

  await Promise.all([
    part("SPC outlooks", async () => {
      const [swo, torn, wind, hail, d2, d3] = await Promise.all([
        latestProduct("SWO", "DY1"),
        json<GeoCollection>(`${SPC}/day1otlk_torn.lyr.geojson`),
        json<GeoCollection>(`${SPC}/day1otlk_wind.lyr.geojson`),
        json<GeoCollection>(`${SPC}/day1otlk_hail.lyr.geojson`),
        json<GeoCollection>(`${SPC}/day2otlk_cat.lyr.geojson`).catch(() => null),
        json<GeoCollection>(`${SPC}/day3otlk_cat.lyr.geojson`).catch(() => null),
      ]);
      const o = parseOutlook(swo.text);
      if (!o) throw new Error("couldn't read the Day 1 outlook");
      b.outlook = {
        day1: {
          risk: o.risk ? `${o.risk.charAt(0)}${o.risk.slice(1).toLowerCase()} Risk` : null,
          region: o.risk ? regionOf(swo.text) : "",
          summary: o.summary,
          tornadoPercent: maxProbability(torn),
          windPercent: maxProbability(wind),
          hailPercent: maxProbability(hail),
        },
        day2: d2 ? topCategory(d2) : null,
        day3: d3 ? topCategory(d3) : null,
      };
      source({ id: "spc", name: "NOAA Storm Prediction Center", url: "https://www.spc.noaa.gov/products/outlook/" });
    }),

    part("storm reports", async () => {
      const raw = await json<unknown>(lsrUrl(now - 24 * 3_600_000, now));
      const all = parseLsrGeoJson(raw);
      const severe = summarizeSevere(severeReports(all));
      b.stormReports = {
        window: window24,
        tornado: severe.counts.tornado,
        wind: severe.counts.wind,
        hail: severe.counts.hail,
        statesWithMostReports: severe.states,
        statesWithTornadoReports: severe.tornadoStates,
        largestHail: severe.hail?.magnitude ? { inches: severe.hail.magnitude, place: severe.hail.place } : null,
        strongestGust: severe.wind?.magnitude ? { mph: Math.round(severe.wind.magnitude), place: severe.wind.place } : null,
      };
      const snow = summarizeSnow(snowReports(all));
      if (snow.inch) {
        b.snow = {
          window: window24,
          placesWithAnInch: snow.inch,
          placesWithSixInches: snow.six,
          placesWithAFoot: snow.foot,
          biggest: snow.top.map((t) => ({ inches: t.inches, place: t.place })),
        };
      }
      source({ id: "lsr", name: "National Weather Service local storm reports (via the Iowa Environmental Mesonet)", url: "https://mesonet.agron.iastate.edu/lsr/" });
    }),

    part("NWS alerts", async () => {
      const raw = await json<{ features?: AlertFeature[] }>(`${NWS}/alerts/active?status=actual&message_type=alert`);
      b.alerts = countAlerts(raw.features ?? [], now);
      source({ id: "nws-alerts", name: "National Weather Service active alerts", url: "https://www.weather.gov/alerts" });
    }),

    part("tropical", async () => {
      const storms = parseCurrentStorms(await json<unknown>("https://www.nhc.noaa.gov/CurrentStorms.json"));
      b.tropical = (storms ?? []).map((s) => ({
        name: s.title,
        stage: stageName(s.label) || s.classification,
        windMph: s.windKt != null ? toMph(s.windKt) : null,
        pressureMb: s.pressureMb,
        moving: s.movement.towardDeg != null && s.movement.speedMph != null ? `toward ${Math.round(s.movement.towardDeg)}° at ${Math.round(s.movement.speedMph)} mph` : null,
        basin: s.basin ?? null,
      }));
      source({ id: "nhc", name: "National Hurricane Center", url: "https://www.nhc.noaa.gov/" });
    }),

    part("wildfires", async () => {
      const where = "IncidentTypeCategory IN ('WF','CX') AND (PercentContained IS NULL OR PercentContained < 100) AND IncidentSize >= 1000";
      const fields = "IrwinID,UniqueFireIdentifier,IncidentName,IncidentSize,PercentContained,POOState,POOCounty,FireDiscoveryDateTime,TotalIncidentPersonnel,IncidentTypeCategory";
      const raw = await json<unknown>(
        `${WFIGS}/WFIGS_Incident_Locations_Current/FeatureServer/0/query?where=${encodeURIComponent(where)}&outFields=${fields}&returnGeometry=true&outSR=4326&orderByFields=IncidentSize%20DESC&resultRecordCount=10&f=json`,
      );
      b.wildfires = parseFires(raw)
        .slice(0, 5)
        .map((f) => ({ name: f.name, state: f.state, acres: f.acres, percentContained: f.contained }));
      source({ id: "nifc", name: "National Interagency Fire Center", url: "https://www.nifc.gov/fire-information" });
    }),

    part("WPC discussion", async () => {
      const p = await latestProduct("PMD", "SPD");
      b.nationalDiscussion = productBody(p.text, 5000);
      source({ id: "wpc", name: "NOAA Weather Prediction Center", url: "https://www.wpc.ncep.noaa.gov/discussions/hpcdiscussions.php?disc=pmdspd" });
    }),

    part("WPC storm summary", async () => {
      const p = await latestProduct("SCC", "NS4");
      if (now - Date.parse(p.issued) > 30 * 3_600_000) return;
      b.stormSummary = productBody(p.text, 5000);
      source({ id: "wpc-storm", name: "NOAA Weather Prediction Center storm summary", url: "https://www.wpc.ncep.noaa.gov/discussions/hpcdiscussions.php?disc=nfdscc1" });
    }),
  ]);
  return b;
}
