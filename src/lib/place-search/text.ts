/**
 * Names and typed words in one plain form, so that "Cañon City", "canon city" and "CANON  CITY" are the same.
 * The list is written with it (scripts/place-search/build.ts) and searched with it: after a change here, build the
 * list again.
 */
const LETTERS: Record<string, string> = { ß: "ss", ø: "o", æ: "ae", œ: "oe", ł: "l", đ: "d", ð: "d", þ: "th", ı: "i", ə: "e" };

export function fold(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\p{M}'’‘ʻʼʽ`´.]/gu, "")
    .replace(/[ßøæœłđðþıə]/g, (c) => LETTERS[c]!)
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const LONG: Record<string, string> = { st: "saint", ste: "sainte", ft: "fort", mt: "mount", mtn: "mountain", pt: "point", intl: "international", natl: "national", twp: "township", hts: "heights", spgs: "springs", vly: "valley", vlg: "village", jct: "junction" };

/** "st louis" → "saint louis", in a folded name. A last word may be half typed or a street, and stays unless `whole`. */
export function spellOut(folded: string, whole = true): string {
  const words = folded.split(" ");
  return words.map((w, i) => (Object.hasOwn(LONG, w) && (whole || i < words.length - 1) ? LONG[w]! : w)).join(" ");
}

/** The form a name is listed under. */
export const nameKey = (name: string) => spellOut(fold(name));
