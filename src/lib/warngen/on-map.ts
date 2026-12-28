/**
 * Spotter warnings on the map. Only signed-in members get any, so nobody else loads this file (hooks/use-map-alerts). It's
 * there before the first warning is, and draws one without its wording: that code (./alerts) comes with the first
 * warning, and can be late.
 */
import type { WeatherAlert } from "../api/types";
import { fileGone } from "../file-gone";
import { inTime } from "../in-time";
import type { SpotterWarningDto } from "./schema";

export interface SpotterWords {
  of: (w: SpotterWarningDto) => WeatherAlert;
  /** The wording isn't here though it's needed: to be asked for again. */
  late?: boolean;
}
let failure: unknown = null;
/** What the last try ran into stays known while the next one is under way: after a slow one that isn't waited for. */
const wording = inTime(() =>
  import("./alerts").then(
    (code) => {
      failure = null;
      return code;
    },
    (err: unknown) => {
      failure = err ?? new Error("no file");
      throw err;
    },
  ),
);
/** `out`: there are warnings, so their words are wanted. */
export async function spotterWords(out: boolean): Promise<SpotterWords> {
  if (!out) return { of: plainSpotterAlert };
  const code = await wording();
  if (code) return { of: code.spotterAlert };
  // Late, it can still come any moment. Failed, the panel says so, and what helps.
  const noText = failure ? ((await fileGone(failure)) ? "gone" : "failed") : undefined;
  return { of: noText ? (w) => ({ ...plainSpotterAlert(w), noText }) : plainSpotterAlert, late: true };
}

/** Name and color as in ./products (a test compares them), which has more than the map needs. NWS storm warnings outrank these on the map; they outrank watches and advisories. */
const LOOKS = {
  TOR: ["Spotter Tornado Warning", "#ff0000", 60],
  SVR: ["Spotter Severe Thunderstorm Warning", "#ffa500", 52],
  FFW: ["Spotter Flash Flood Warning", "#8b0000", 50],
  SQW: ["Spotter Snow Squall Warning", "#c71585", 46],
  SPS: ["Spotter Significant Weather Advisory", "#ffe4b5", 34],
} as const;

const iso = (t: number) => new Date(t).toISOString();

/** A spotter's warning without its text: enough to draw it, and to say whose it is. */
export function plainSpotterAlert(w: SpotterWarningDto): WeatherAlert {
  const [event, color, rank] = LOOKS[w.kind];
  const tags: string[] = [];
  if (w.kind === "TOR" && w.threat === "catastrophic") tags.push("TORNADO EMERGENCY");
  else if (w.kind === "TOR" && w.threat === "considerable") tags.push("PDS");
  if (w.kind === "FFW" && w.threat === "catastrophic") tags.push("FLASH FLOOD EMERGENCY");
  if (w.kind === "SVR" && w.threat !== "base") tags.push(w.threat.toUpperCase());
  if (w.kind === "SVR" && w.tornadoPossible) tags.push("TORNADO POSSIBLE");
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
    tags,
    color,
    rank,
    motion: null,
    geometry: w.polygon.length >= 4 ? { type: "Polygon", coordinates: [w.polygon] } : null,
    source: "spotter",
    short: w.kind === "SPS" ? "SWA" : w.kind,
    category: "warning",
  };
}
