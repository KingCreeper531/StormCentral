/** Which of two warnings of one country is the graver: on the map, in the open card, on a place's page. */
import type { Severity, WorldWarning } from "./types";

const SEVERITY: Record<Severity, number> = { Extreme: 4, Severe: 3, Moderate: 2, Minor: 1, Unknown: 0 };

/**
 * By the country's own level; between two of one level, and where it gives none (Ecuador, Mexico), by the word for the
 * severity its issuer put in the message. Only for the order: that word is never shown as a level or a color. Between two
 * countries it says nothing.
 */
export const gravity = (w: Pick<WorldWarning, "level" | "severity">): number => (w.level?.step ?? 0) * 10 + (SEVERITY[w.severity] ?? 0);
