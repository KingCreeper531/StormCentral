/** Which past warnings can be asked what came of them (what-came.ts), and what they're called. Small, for the pages that only link to it. */
export const CAME_KINDS = ["TO", "SV", "FF"] as const;
export type CameKind = (typeof CAME_KINDS)[number];

/** Storm-based outlines began in October 2007; the storm history begins with the year after. A replay goes back further. */
export const CAME_FIRST_YEAR = 2008;

export interface WarningKey {
  /** The office, "OUN". */
  wfo: string;
  /** The year it was issued in (UTC), which its number belongs to. */
  year: number;
  kind: CameKind;
  number: number;
}

export const isCameKind = (v: unknown): v is CameKind => CAME_KINDS.includes(v as CameKind);

/** The archive's name for a past warning the radar shows ("iem-OUN.TO.W.0024.2013-05-20T19:40:00Z"), or null for any other. */
export function keyOfAlert(a: { id: string; sent: string; issued?: string }): WarningKey | null {
  const m = /^iem-([A-Z]{3})\.(TO|SV|FF)\.W\.(\d{1,4})\./.exec(a.id);
  const year = new Date(a.issued ?? a.sent).getUTCFullYear();
  if (year < CAME_FIRST_YEAR) return null;
  // A later outline has its own time in the name: the number belongs to the year the warning began in.
  return m && { wfo: m[1]!, kind: m[2] as CameKind, number: Number(m[3]), year };
}
