/** Shapes returned by our own /api routes (shared by server and client). */
import type { AlertCategory } from "../alerts";
import type { CanadaAdvice } from "../canada-advice";
import type { CivilOrder } from "../civil-orders";
import type { PolygonalGeometry } from "../geo";

export interface StormMotion {
  /** Direction the storm is moving *toward*, degrees. */
  headingDeg: number;
  speedKt: number;
  /** Reference positions [lon, lat] at `time`. */
  positions: [number, number][];
  time: string;
}

export interface WeatherAlert {
  id: string;
  event: string;
  headline: string | null;
  severity: string;
  urgency: string;
  certainty: string;
  sent: string;
  effective: string;
  /** When what it warns of begins, for an alert sent ahead of time; missing when that isn't later than it was sent. */
  onset?: string;
  expires: string;
  ends: string | null;
  areaDesc: string;
  /** "MN": the states of an alert whose area list doesn't say them, because it names forecast zones. */
  states?: string[];
  sender: string;
  description: string;
  instruction: string | null;
  hazards: {
    maxHail?: string;
    maxWind?: string;
    tornado?: string;
    damageThreat?: string;
  };
  /** e.g. "TORNADO EMERGENCY", "PDS", "OBSERVED", "DESTRUCTIVE". */
  tags: string[];
  /** The emergencies among the tags that it is by its words only: without the NWS's tag, and not announced (lib/alerts `emergencyIn`). */
  onlyNamed?: string[];
  color: string;
  rank: number;
  motion: StormMotion | null;
  geometry: PolygonalGeometry | null;
  /** Only our server's early list has it so far (hooks/early-warnings): when it goes, nobody has said that it ended. */
  early?: boolean;
  /** Who issued it (NWS when absent). */
  source?: AlertSource;
  /** Warning / watch / advisory / statement / marine / discussion (lib/alerts `alertCategory`). */
  category?: AlertCategory;
  /** Zone- or county-based area rather than a storm-based polygon: drawn lighter. */
  area?: boolean;
  /** Only the summary was sent: fetch the full text with `/api/alerts?id=` when it's opened. */
  lean?: boolean;
  /** Of the map: fog or smoke over the sea or a Great Lake, which has the same name as on land. */
  atSea?: true;
  /** A spotter's warning whose text can't be put together (lib/warngen/on-map): the code for it didn't load, or this version's is gone. */
  noText?: "failed" | "gone";
  /** A spotter's warning in three letters, for its label on the map. */
  short?: string;
  /** The full product on the issuer's site. */
  url?: string | null;
  /** Earlier messages this one updates (NWS gives each update of a warning a new id). */
  references?: string[];
  /** When the first of those was sent, for an update: how long this warning has been out. */
  issued?: string;
  /** The NWS's own line on what this message does to which event: "/O.EXT.KTAE.FF.W.0062.000000T0000Z-261223T2015Z/". */
  vtec?: string;
  /** Of a "Civil Emergency Message" or a "Local Area Emergency": whether its text orders people to leave or to shelter, or takes that back, and the sentence that says so (lib/civil-orders). */
  order?: { is: CivilOrder; says: string };
  /** Environment Canada's own words, for a notification: `event` stays English, for the rules that go by it. */
  said?: { lang: "en" | "fr"; name: string; color: string | null; text: string };
  /** What Environment Canada's color asks of people (lib/canada-advice), in English, the keys for `t`. */
  advice?: CanadaAdvice;
}

/** Spotter: an unofficial warning from the spotter network (Professional mode's WarnGen). */
export type AlertSource = "nws" | "spc" | "wpc" | "eccc" | "dwd" | "spotter";

export interface AlertsResponse {
  alerts: WeatherAlert[];
  updated: string;
  /** How many seconds old this list already was when our server gave it out, while the NWS doesn't answer. Else left out. */
  old?: number;
  /** The storm-based warnings are from Iowa State University's archive, because the NWS doesn't answer (feeds/archive-list.ts). It never says there are none. */
  from?: "iem";
  /**
   * For a place whose own list couldn't be had: only the warnings of the national list that hold it (`inNationalList`).
   * Watches and what is out for a whole county or zone may be missing, so an empty one never says there are no warnings.
   */
  partial?: true;
  /** With `partial`, on a page: the alerts of other kinds in it are from the place's last own list, of this time (epoch ms). */
  othersAt?: number;
  /** The same of the place's last own list, whole: what was sent before and isn't in it is over, or wasn't for the place. */
  ownAt?: number;
  /** With `partial`, from our server: those are from the weather service's map (feeds/everything.ts), which got its newest alert then. */
  othersUpdated?: string;
  /** With `partial`: kept on the device for another spot, whose warnings hold this one too (lib/kept-warnings). Nobody has been asked about this one. */
  elsewhere?: true;
  /** How many messages in it nobody can read, not even what they are: with any, an empty list never says there are no warnings. */
  unread?: number;
  /** Of the country's list: storms' warnings that came without an outline, which every other one of its list has. */
  noOutline?: WeatherAlert[];
  /** False when the NWS doesn't cover the place (it answers 400 there): the empty list then says nothing about warnings. */
  covered?: false;
  /** When the NWS's own list last changed, by its clock (`clockOff`). */
  listChanged?: string;
}

export interface ScansResponse {
  site: string;
  product: string;
  scans: string[];
}

export interface ProductsResponse {
  site: string;
  products: string[];
}

export interface KpPoint {
  time: string;
  kp: number;
  kind: "observed" | "estimated" | "predicted";
}

export interface SpaceWeatherResponse {
  current: KpPoint | null;
  series: KpPoint[];
  maxNext24h: number | null;
}

export interface RiverSeriesPoint {
  t: number;
  v: number;
}

export interface RiverParam {
  latest: number;
  latestTime: string;
  unit: string;
  series: RiverSeriesPoint[];
  /** Fractional change vs ~24 h earlier (meaningful for discharge). */
  change24h: number | null;
  /** Absolute change vs ~24 h earlier, in `unit` (meaningful for stage). */
  delta24h: number | null;
}

export interface RiverSite {
  id: string;
  name: string;
  lat: number;
  lon: number;
  distanceKm: number;
  discharge: RiverParam | null;
  gageHeight: RiverParam | null;
  waterTemp: RiverParam | null;
}

export interface RiversResponse {
  sites: RiverSite[];
  /** WaterServices ("iv"), which USGS turns off on February 22, 2027, or its successor, the Water Data API ("ogc"). */
  source: "usgs-iv" | "usgs-ogc";
  /** An older copy, given at once; the next one is on its way. */
  refreshing?: true;
}

export type ConstellationName = "GPS" | "GLONASS" | "Galileo" | "BeiDou";

/** Raw element sets as cached from CelesTrak (server-side only). */
export interface GnssElements {
  fetched: string;
  sets: { constellation: ConstellationName; omm: Record<string, unknown> }[];
}

/** Sky geometry computed server-side for one location. */
export interface GnssResponse {
  elementsFetched: string;
  time: number;
  count: number;
  byConstellation: Record<ConstellationName, number>;
  sats: { name: string; constellation: ConstellationName; azimuthDeg: number; elevationDeg: number }[];
  dop: { gdop: number; pdop: number; hdop: number; vdop: number } | null;
  timeline: { time: number; count: number; pdop: number | null }[];
}

/** SPC Day 1 outlook: categorical risk, or the tornado / hail / wind probabilities. */
export type OutlookKind = "categorical" | "tornado" | "hail" | "wind";

export interface OutlookFeature {
  type: "Feature";
  geometry: PolygonalGeometry;
  properties: {
    /** SPC code: "TSTM"…"HIGH" (categorical) or "0.05"…"0.60" (probabilistic). */
    label: string;
    /** Readable name: "Slight risk", "10% tornado". */
    name: string;
    fill: string;
    stroke: string;
    /** Ordering within the outlook; higher is more severe. */
    rank: number;
    /** Probabilistic only: the hatched "significant severe" (≥EF2 / ≥2" / ≥75 mph) area. */
    significant?: boolean;
  };
}

export interface OutlookResponse {
  day: 1 | 2 | 3;
  kind: OutlookKind;
  features: OutlookFeature[];
  valid: string | null;
}
