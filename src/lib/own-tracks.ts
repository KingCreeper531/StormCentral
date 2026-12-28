import type { StormCell } from "./feeds/storm-cells";
import type { LatLon } from "./geo";
import type { StormWarned } from "./rotation-rule";
import type { StormEtaResponse } from "./storm-eta";

/** What the server's answer for a place says, worked out on the device from all storm cells. */
type OwnTracks = (cells: readonly StormCell[], p: LatLon, now: number, warned: StormWarned) => Omit<StormEtaResponse, "updated">;

/** Only what loads the cells has it (hooks/use-live-cells): Daily asks the server, and starts without these sums. */
export const ownTracks: { of?: OwnTracks; /** Lies this near to Canada that its warnings count: by the border itself, which Daily starts without, too. */ nearCanada?: (at: LatLon) => boolean } = {};
