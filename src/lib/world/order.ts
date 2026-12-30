/** Which of two warnings of one country is the graver: on the map, in the open card, on a place's page. */
import type { Severity, WorldWarning } from "./types";

const SEVERITY: Record<Severity, number> = { Extreme: 4, Severe: 3, Moderate: 2, Minor: 1, Unknown: 0 };

/**
 * By the country's own level; between two of one level, and where it gives none (Ecuador, Mexico), by the word for the
 * severity its issuer put in the message. Only for the order: that word is never shown as a level or a color. One whose
 * level can't be read, in a country that has them, stands by that word among the others' levels, not under them all.
 * Between two countries it says nothing: where their areas meet on the map, one of them has to lie on top.
 */
export const gravity = (w: Pick<WorldWarning, "level" | "severity">): number => {
  const severity = SEVERITY[w.severity] ?? 0;
  return (w.level?.step ?? severity) * 10 + severity;
};

/**
 * Of a place's warnings, in their order: the first that leads a page, else (without `leads`) the first of them. When
 * that one is still to come, also the gravest that holds already, whatever its level: it must not vanish behind the
 * other. One that leads goes before one that doesn't also between two countries, whose lists only stand one after the
 * other: at the border river of Norway and Finland, one's yellow must not stand for the other's red.
 */
export function foremost<W extends Pick<WorldWarning, "leads" | "begins">>(here: readonly W[], now: number, leads = false): { first: W | undefined; holds: W | undefined } {
  const begun = (w: W) => !(Date.parse(w.begins ?? "") > now);
  const first = here.find((w) => w.leads) ?? (leads ? undefined : here[0]);
  return { first, holds: first && !begun(first) ? (here.find((w) => w.leads && begun(w)) ?? here.find(begun)) : undefined };
}
