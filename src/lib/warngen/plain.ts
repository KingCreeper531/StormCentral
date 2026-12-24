/**
 * A spotter's warning without its wording (./alerts), which comes with the first one: enough to draw it on the map and
 * to say whose it is, for as long as that code is late.
 */
import type { WeatherAlert } from "../api/types";
import type { SpotterWarningDto } from "./schema";

/** Name and color as in ./products (a test compares them), which has more than the map needs. NWS storm warnings outrank these on the map; they outrank watches and advisories. */
const LOOKS = {
  TOR: ["Spotter Tornado Warning", "#ff0000", 60],
  SVR: ["Spotter Severe Thunderstorm Warning", "#ffa500", 52],
  FFW: ["Spotter Flash Flood Warning", "#8b0000", 50],
  SQW: ["Spotter Snow Squall Warning", "#c71585", 46],
  SPS: ["Spotter Significant Weather Advisory", "#ffe4b5", 34],
} as const;

const iso = (t: number) => new Date(t).toISOString();

export function plainSpotterAlert(w: SpotterWarningDto): WeatherAlert {
  const [event, color, rank] = LOOKS[w.kind];
  return {
    id: `spotter-${w.id}`,
    event,
    headline: "",
    severity: "Unknown",
    urgency: "Immediate",
    certainty: w.basis === "radar" ? "Likely" : "Observed",
    sent: iso(w.issuedAt),
    effective: iso(w.updatedAt),
    expires: iso(w.cancelledAt ?? w.expiresAt),
    ends: null,
    areaDesc: w.locations.join(", "),
    sender: `${w.issuer.displayName} (@${w.issuer.username}), spotter network`,
    description: "",
    instruction: null,
    hazards: {},
    tags: [],
    color,
    rank,
    motion: null,
    geometry: w.polygon.length >= 4 ? { type: "Polygon", coordinates: [w.polygon] } : null,
    source: "spotter",
    category: "warning",
  };
}
