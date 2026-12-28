/** Words as a search compares them: small letters, without accents. */
export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export const wordsOf = (s: string) => fold(s).split(/[^\p{L}\p{N}/]+/u).filter(Boolean);
