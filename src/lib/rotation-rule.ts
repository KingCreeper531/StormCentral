/**
 * Which rotation the radars' computers find leads the page as a rotating storm, and which is only a line in the storm
 * tracking. Told for every one, the page opened with one some 500 times a day over the country, and at 89 of 100 places
 * nothing came of it: a cell of 34 dBZ and 2,300 ft stood above a Flood Warning in Providence. The rule was made on 60
 * days of 2020 to 2025 and confirmed on 60 others (tools/rotation-headline/RESULT.md on the branch tornado-low-wind):
 * 81% fewer such headlines, and something comes true at 39 of 100 places instead of 11. Of 294 tornadoes with the lead
 * beforehand 42 lose it, and all of those keep the line, so the line has to stay in sight. Below it, no tornado's early
 * word was lost. Even one that leads had a tornado at 0.4 of 100 places: the words stay calm. Its numbers stand here
 * and nowhere else.
 */
import type { WeatherAlert } from "./api/types";
import { warnedByCanada } from "./canada";
import { distanceToGeometryKm, geometryContains, type LatLon } from "./geo";

/** The official warnings for storms, asked at a spot. */
export interface StormWarned {
  /** One holds there. */
  inside: (at: LatLon) => boolean;
  /** It's known that none does, nor right beside it: only then may a rotating storm be spoken of calmly. */
  clear: (at: LatLon) => boolean;
  /** The list for there should be here and isn't: a warning may hold all the same. */
  late?: (at: LatLon) => boolean;
}
/** The list's place for a storm is some kilometers ahead of its strongest rain, and the outline is drawn by hand: this near a warning, the storm is probably its own. */
const BESIDE_KM = 10;

const FOR_STORMS = /^(tornado|severe thunderstorm|extreme wind) warning/i;
/** From the warnings on the national map. `known`: the list is here and recent; an old one can still say that a warning holds, but not that none does. `late`: it should be here and isn't. */
export function stormWarned(alerts: readonly Pick<WeatherAlert, "event" | "geometry" | "source" | "ends" | "expires">[], now: number, known: boolean, late = !known): StormWarned {
  const areas = alerts.filter((a) => a.geometry && a.source !== "spotter" && FOR_STORMS.test(a.event) && Date.parse(a.ends ?? a.expires) > now);
  return { inside: (at) => areas.some((a) => geometryContains(a.geometry, at)), clear: (at) => known && !areas.some((a) => distanceToGeometryKm(a.geometry!, at) <= BESIDE_KM), late: () => late };
}
/** With Canada's list beside the US one, on the pages that load them apart. South of all of Canada only the US one counts. */
export function withCanada(us: StormWarned, canada: StormWarned): StormWarned {
  const there = (at: LatLon) => warnedByCanada(at, null);
  return { inside: (at) => us.inside(at) || canada.inside(at), clear: (at) => us.clear(at) && (canada.clear(at) || !there(at)), late: (at) => !!us.late?.(at) || (there(at) && !!canada.late?.(at)) };
}
