import type { PlaceKind } from "./places";

/** Kinds that may be shown. A hospital's list doesn't say whether it's open, has room or has an emergency room, so nor does the app. */
export const SHOWN_KINDS: readonly PlaceKind[] = ["hospital", "emergencyHospital", "school", "care", "mobileHomes", "airport"];
