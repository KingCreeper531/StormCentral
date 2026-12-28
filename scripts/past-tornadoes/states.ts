import { US_STATES } from "../../src/lib/us-states";

/** "OKLAHOMA" → "OK", as Storm Events writes states. */
export const STATE_ABBR: Record<string, string> = Object.fromEntries(Object.entries(US_STATES).map(([short, long]) => [long.toUpperCase(), short]));
