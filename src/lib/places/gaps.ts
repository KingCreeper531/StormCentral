/** Written by scripts/build-places.py: don't change it by hand. */
import type { Gap } from "./places";

/** What our lists don't have in these states, or only a part of. */
export const MISSING: Readonly<Record<string, readonly Gap[]>> = {
};

/**
 * Where these states are, by square (latitude_longitude of its south-west corner): "" when everyone in it lives in the
 * state, else which of its 20 x 20 boxes are the state's, row by row from the south-west, one bit each.
 */
export const BOXES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
};
