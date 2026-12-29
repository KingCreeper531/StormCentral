/** What a byte of our own radar pictures of other countries stands for. */

/** No radar looked. */
export const UNSEEN = 0;
/** A radar looked, and there's no echo. */
export const CLEAR = 1;
/** The same, but every radar that looked is far away (FAR_KM in clean.ts): there can be rain or snow it passed over. No echo that stays is as faint as this level would be. */
export const FAR_CLEAR = 2;
/** Any other level: half a dBZ a step, as on our own map (joined.ts). */
export const levelOf = (dbz: number) => Math.max(2, Math.min(255, Math.round((dbz + 33) * 2)));
export const dbzOfLevel = (level: number) => level / 2 - 33;

