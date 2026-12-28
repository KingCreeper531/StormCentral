/** What Radar starts with of the storm surge maps and of the marks inside flood warnings (lib/water-marks): whether they are wanted. Everything else about them comes when they are. */

/** The map of the forecast while a watch or warning is open, the risk map of a hurricane of that category, or neither. */
export type SurgeMap = "auto" | "off" | "1" | "2" | "3" | "4" | "5";
export const SURGE_MAPS: readonly SurgeMap[] = ["auto", "1", "2", "3", "4", "5", "off"];

/** The saved choice; the forecast for whoever chose nothing, or has one from another version of the app. */
export const surgeChoice = (saved: unknown): SurgeMap => (/^([1-5]|off)$/.test(String(saved)) ? (saved as SurgeMap) : "auto");

export const isSurge = (event: string) => event.startsWith("Storm Surge W");

/** Coastal flooding without a surge warning, mostly from winter storms: the Hurricane Center draws no map of it. */
export const isCoastalFlood = (event: string) => event.startsWith("Coastal Flood ");

/** While a storm surge watch or warning is open the forecast is shown and no risk map: one chosen last summer would be taken for it. */
export const surgeShown = (saved: unknown, alerts: readonly { event: string }[]): SurgeMap => {
  const chosen = surgeChoice(saved);
  return chosen !== "off" && alerts.some((a) => isSurge(a.event)) ? "auto" : chosen;
};

/** A flood or flash flood warning, or a watch for one. */
export const isFlood = (a: { event: string }) => /^(Flash )?Flood Wa/.test(a.event);
/** One whose text is read for a dam in trouble: those, and orders and messages of the local authorities, which often come first. */
export const readForDams = (a: { event: string }) => isFlood(a) || /^(Evacuation Immediate|Civil (Emergency Message|Danger Warning)|Local Area Emergency)$/.test(a.event);
/** One under which something may be said about water on the roads. */
export const wetsRoads = (a: { event: string }) => isFlood(a) || a.event === "Coastal Flood Warning";
