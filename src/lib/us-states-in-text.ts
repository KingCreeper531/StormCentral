/** States and provinces in what others write, for Broadcast. */
import { US_STATES } from "./us-states";

/** Canada's provinces and territories, by the letters Environment Canada writes. */
export const PROVINCES: Readonly<Record<string, string>> = {
  AB: "Alberta", BC: "British Columbia", MB: "Manitoba", NB: "New Brunswick", NL: "Newfoundland and Labrador", NS: "Nova Scotia",
  NT: "Northwest Territories", NU: "Nunavut", ON: "Ontario", PE: "Prince Edward Island", QC: "Quebec", SK: "Saskatchewan", YT: "Yukon",
};
/** Longest first, so "West Virginia" is found before "Virginia". */
const BY_LENGTH = Object.values(US_STATES).sort((a, b) => b.length - a.length);
/** The state a phrase ends with: "in southwestern Nebraska" → "Nebraska". */
export const stateAtEnd = (text: string): string | null => BY_LENGTH.find((name) => text.endsWith(name) && !/\w/.test(text.at(-name.length - 1) ?? "")) ?? null;
/** "Culbertson, NE" → "Culbertson, Nebraska": a place as a viewer from anywhere reads it. */
export function fullPlaceName(name: string): string {
  const m = /^(.*\S),\s*([A-Z]{2})$/.exec(name.trim());
  const state = m && US_STATES[m[2]!];
  return state ? `${m[1]}, ${state}` : name.trim();
}
