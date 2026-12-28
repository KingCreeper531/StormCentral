import { createContext } from "react";

/**
 * Whether the page itself shows a danger that the forecast may have missed (`doubt` in stage.tsx): then none of its
 * sentences promises dry weather (`Say.noDry`). Null: nothing does. Else until when (ms) a tapped hour's dry sky goes
 * unsaid too, 0 when that isn't known, `UNANSWERED` when nobody can say whether a warning is on, or under one of rain or snow, which says nothing of thunderstorms (`RiskLine`).
 */
export const UNANSWERED = -1;
/** Only a warning of rain or snow for a later day is listed: what is said of today may stand, nothing dry is said of the days ahead. */
export const LATER = -2;
export const Doubt = createContext<number | null>(null);
/** That, and until when an airport's report of rain or snow that the forecast doesn't have keeps the page from saying "dry": it holds today, whatever is listed for later. */
export const withReport = (doubt: number | null, until: number | null | undefined): number | null => (doubt === null || doubt < 0 ? (until ?? doubt) : doubt);
