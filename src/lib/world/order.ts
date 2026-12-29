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

/** Of a place's warnings, in their order: the gravest that leads its page and, when that one is still to come, the gravest that leads and holds already. */
export function leading<W extends Pick<WorldWarning, "leads" | "begins">>(here: readonly W[], now: number): { lead: W | undefined; holds: W | undefined } {
  const all = here.filter((w) => w.leads);
  const begun = (w: W) => !(Date.parse(w.begins ?? "") > now);
  const lead = all[0];
  return { lead, holds: lead && !begun(lead) ? all.find(begun) : undefined };
}
