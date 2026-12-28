import { baseRank, hazardColor, impactTags, POLYGON_EVENTS, SEVERITY_RANK } from "../alerts";
import type { WeatherAlert } from "../api/types";
import type { PolygonalGeometry } from "../geo";

/** What the weather service gives storm-based warnings as severity, for lists that come without. */
const usualSeverity = (event: string): "Extreme" | "Severe" => (event === "Tornado Warning" || event === "Extreme Wind Warning" ? "Extreme" : "Severe");

export interface IemSbwFeature {
  id?: string;
  geometry: { type: string; coordinates: unknown } | null;
  properties: {
    ps: string;
    wfo: string;
    phenomena: string;
    significance: string;
    eventid?: number;
    year?: number;
    issue: string;
    expire_utc?: string;
    polygon_begin?: string;
    polygon_end?: string;
    product_id?: string;
    windtag?: number | null;
    hailtag?: number | null;
    tornadotag?: string | null;
    damagetag?: string | null;
    floodtag_damage?: string | null;
    is_emergency?: boolean;
    is_pds?: boolean;
  };
}

/** Where the archive's name for a kind isn't the weather service's. */
const NAMES: Record<string, string> = { "Marine Warning": "Special Marine Warning" };

const POLYGONS = new Set<string>(POLYGON_EVENTS);

/**
 * IEM's archive of storm-based warnings (the polygons in effect at a time) as
 * alerts like the live ones: colour, rank and impact tags from the warning's
 * own tags. The text is fetched from IEM's product archive when one is opened.
 */
export function parseIemWarnings(features: IemSbwFeature[]): WeatherAlert[] {
  const out: WeatherAlert[] = [];
  for (const f of features) {
    const ps = NAMES[f.properties?.ps] ?? f.properties?.ps;
    const p = { ...f.properties, ps };
    // The warnings the live map draws (not river flood warnings or advisories).
    if (!ps || !POLYGONS.has(p.ps) || !f.geometry || (f.geometry.type !== "Polygon" && f.geometry.type !== "MultiPolygon")) continue;
    // IEM keeps one damage tag: the tornado threat on tornado warnings, the thunderstorm threat on severe ones.
    const { tags, bonus } = impactTags({
      event: p.ps,
      tornadoThreat: p.phenomena === "TO" ? p.damagetag : null,
      tstmThreat: p.phenomena === "SV" ? p.damagetag : null,
      ffThreat: p.floodtag_damage,
      tornadoDetection: p.tornadotag,
      tornadoEmergency: !!p.is_emergency && p.phenomena !== "FF",
      ffEmergency: !!p.is_emergency && p.phenomena === "FF",
      pds: !!p.is_pds,
    });
    // The archive has no severity. Left out of the rank, a tornado warning from here would come after a thunderstorm's from the weather service.
    const rank = baseRank(p.ps) + SEVERITY_RANK[usualSeverity(p.ps)]! + bonus;
    // The warning's own end. The polygon's comes earlier when an update replaced it, and later when the warning was extended.
    const { expire_utc: end, polygon_end: shapeEnd } = p;
    const ends = (end && shapeEnd && Date.parse(shapeEnd) > Date.parse(end) ? shapeEnd : end) ?? shapeEnd ?? p.issue;
    out.push({
      id: `iem-${f.id ?? `${p.wfo}-${p.phenomena}.${p.significance}-${p.year ?? p.issue.slice(0, 4)}-${p.eventid ?? p.issue}`}`,
      event: p.ps,
      headline: null,
      severity: "Unknown",
      urgency: "Unknown",
      certainty: "Unknown",
      sent: p.polygon_begin ?? p.issue,
      // An updated polygon starts at the update; the warning (and its storm reports) began before.
      ...(p.issue && p.polygon_begin && Date.parse(p.issue) < Date.parse(p.polygon_begin) && { issued: p.issue }),
      effective: p.polygon_begin ?? p.issue,
      expires: ends,
      ends,
      areaDesc: "",
      sender: `NWS ${p.wfo}`,
      description: "",
      instruction: null,
      hazards: {
        // As the live alerts write them: "1.00", "60 MPH".
        maxHail: p.hailtag ? p.hailtag.toFixed(2) : undefined,
        // A warning at sea has its wind in knots.
        maxWind: p.windtag ? `${p.windtag} ${p.phenomena === "MA" ? "knots" : "MPH"}` : undefined,
        tornado: p.tornadotag ?? undefined,
        damageThreat: p.damagetag ?? p.floodtag_damage ?? undefined,
      },
      tags,
      color: hazardColor(p.ps),
      rank,
      motion: null,
      geometry: f.geometry as PolygonalGeometry,
      // The text comes from IEM's product archive (`useAlertText`) when it's opened.
      lean: !!p.product_id,
      url: p.product_id ? `https://mesonet.agron.iastate.edu/api/1/nwstext/${p.product_id}` : null,
    });
  }
  return out.sort((a, b) => b.rank - a.rank);
}
