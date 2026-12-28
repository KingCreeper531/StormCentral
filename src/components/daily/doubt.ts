import { createContext } from "react";

/**
 * Whether the page itself shows a danger that the forecast may have missed (`doubt` in stage.tsx): then none of its
 * sentences promises dry weather (`Say.noDry`). Null: nothing does. Else until when (ms) a tapped hour's dry sky goes
 * unsaid too, 0 when that isn't known, `UNANSWERED` when nobody can say whether a warning is on.
 */
export const UNANSWERED = -1;
export const Doubt = createContext<number | null>(null);
