/** What Radar starts with of the storm surge maps: whether they are wanted. Everything else about them comes when they are. */

/** The map of the forecast while a watch or warning is open, the risk map of a hurricane of that category, or neither. */
export type SurgeMap = "auto" | "off" | "1" | "2" | "3" | "4" | "5";
export const SURGE_MAPS: readonly SurgeMap[] = ["auto", "1", "2", "3", "4", "5", "off"];

export const isSurge = (event: string) => event.startsWith("Storm Surge W");

/** While a storm surge watch or warning is open the forecast is shown and no risk map: one chosen last summer would be taken for it. */
export const surgeShown = (chosen: SurgeMap, alerts: readonly { event: string }[]): SurgeMap => (chosen !== "off" && alerts.some((a) => isSurge(a.event)) ? "auto" : chosen);
