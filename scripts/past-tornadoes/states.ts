import { US_STATES } from "../../src/lib/us-states";

/** "OKLAHOMA" → "OK", as Storm Events writes states; one entry has the two letters. */
export const STATE_ABBR: Record<string, string> = Object.fromEntries([...Object.entries(US_STATES).flatMap(([short, long]) => [[long.toUpperCase(), short], [short, short]]), ["VIRGIN ISLANDS", "VI"]]);
