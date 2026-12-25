/** What a radar storm cell means: how serious it is, where it goes and when it gets somewhere. Apart from how the lists are read (storm-parse): every page needs this, and none of that. */


/** Mesocyclone detection strength rank at which a circulation counts as a mesocyclone. */
export const MESO_RANK = 5;

/**
 * 4 tornado vortex signature · 3 mesocyclone · 2 severe hail (≥ 1" or POSH ≥ 50%)
 * · 1 worth watching (POSH ≥ 30% or a weak circulation) · 0 ordinary cell.
 * Levels ≥ 1 stay visible when the map is zoomed out.
 */
export type CellLevel = 0 | 1 | 2 | 3 | 4;

/** Forecast minutes after the scan, as the radar's own storm tracking reports them. */
export const TRACK_MINUTES = [15, 30, 45, 60] as const;

/** A scan older than this says nothing any more of where its storm is: it turned, grew or died since. (use-opening's TRACK_MS is the same for a whole answer.) */
export const CELL_OLD_MS = 20 * 60_000;

// ─── Report presentation (pure) ─────────────────────────────────────────────
