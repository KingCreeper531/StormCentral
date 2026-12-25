/** Which settings belong together: for the pages that change them. */
import { type BroadcastLook, DEFAULT_LOOK } from "./look";

/** Whether these fields are all as they come. */
export const isDefault = (look: BroadcastLook, keys: readonly (keyof BroadcastLook)[]) => keys.every((k) => look[k] === DEFAULT_LOOK[k]);
/** What gives the place and a person's own words a box of their own over the strip. */
export const OWN_BOX_KEYS = ["lowerTitle", "lowerSubtitle", "lowerColor", "lowerBg", "lowerOpacity", "lowerText", "lowerSize", "lowerSquare", "lowerCompact"] as const satisfies readonly (keyof BroadcastLook)[];
export const LOWER_KEYS = ["lowerTitle", "lowerSubtitle", "lowerColor", "lowerBg", "lowerOpacity", "lowerText", "lowerSize", "lowerSquare", "lowerCompact", "boxAt"] as const satisfies readonly (keyof BroadcastLook)[];
export const TICKER_KEYS = ["tickerMode", "tickerLabel", "tickerLabelColor", "tickerBg", "tickerText", "tickerSpeed", "tickerLarge", "tickerCodes", "tickerMessage", "tickerQuiet"] as const satisfies readonly (keyof BroadcastLook)[];
