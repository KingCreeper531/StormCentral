/**
 * The scan patterns (VCP) for snow and clear air, with slow pulses. Winds over
 * some 12 m/s fold there, and with so many folds one after another a whole
 * area can come out wrong: 114° at 10 m/s where it was 186° at 29.
 */
const SLOW_PATTERNS: readonly (number | null)[] = [31, 34];
export const isSlowPattern = (vcp: number | null) => SLOW_PATTERNS.includes(vcp);
