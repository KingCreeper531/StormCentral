/** Written by scripts/build-places.py: don't change it by hand. */

/**
 * Where everyone is counted: [west, south, east, north]. A square in here that isn't in the list has nobody and
 * nothing. Outside, nobody was counted, so there is no answer.
 */
export const COUNTED: readonly (readonly [number, number, number, number])[] = [];

/** The files there are, by the south-west corner of their square (latitude_longitude), with the CRC-32 of their contents. */
export const SQUARES: Readonly<Record<string, string>> = {};
