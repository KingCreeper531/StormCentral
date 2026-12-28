/** A spotter's rank and badge, and the words around a report. */
import { TIERS, TRUSTED_SPOTTER_MIN } from "./community-more";

export const SEVERITY_LABELS = ["Info", "Notable", "Significant", "Dangerous"] as const;

export function tierFor(reputation: number) {
  return TIERS.find((t) => reputation >= t.min) ?? TIERS[TIERS.length - 1]!;
}

/** What someone ranks as: their confirmations, raised to Trusted Spotter when they were granted it (TRUSTED_SPOTTERS). */
export const rankOf = (author: { reputation: number; trusted?: boolean }) => (author.trusted ? Math.max(author.reputation, TRUSTED_SPOTTER_MIN) : author.reputation);

/** Shown instead of the rank for the people who build Storm Central. */
export const DEVELOPER_BADGE = { name: "Developer", color: "#5b9cf6" } as const;

/** The badge next to someone's name: Developer, or their rank. */
export function badgeFor(author: { reputation: number; developer?: boolean; trusted?: boolean }) {
  return author.developer ? DEVELOPER_BADGE : tierFor(rankOf(author));
}

/** Placeholder names that say nothing about where a report is ("My location"). */
export const isGenericPlace = (p: string | null | undefined) => !p || /^(my|current|your)( current)? location$/i.test(p.trim());

/**
 * "5 km al N de Norman, OK": how far from a town a phone puts itself, in its person's units and language. A report everybody
 * reads doesn't take that; the server says it in miles and English, like every other report.
 */
export const isMeasuredPlace = (p: string) => /^\d+ (?:mi|km) (?:[NESWO]{1,2} of|al [NESO]{1,2} de) /.test(p.trim());
