// Storms too far from their radar for it to look for hail.
import { cellSeverity } from "./cell-path";
import type { CellLevel } from "./cell-track";
import type { StormCell } from "./storm-cells";

/**
 * The radars look for hail this far out (km) and no farther: past it their list has 0 for all three numbers, which would
 * read as "no hail". Of 2.3 million storms past it on days of 2022 to 2026 none had one above 0, though 4 of 10 were as
 * strong as 50 dBZ and more; up to it, half of them had.
 */
export const HAIL_RANGE_KM = 230;

/** Nobody knows whether it has hail: too far from its radar to look for it. */
export const hailUnseen = (c: Pick<StormCell, "hailProb" | "maxHailIn"> & { rangeKm?: number | null }) => c.hailProb == null && c.maxHailIn == null && (c.rangeKm ?? 0) > HAIL_RANGE_KM;

/** From this strongest echo (dBZ) on, half of the storms within that reach (100 to 230 km off, days of 2022 to 2026) had severe hail by the radar. */
const LIKE_HAIL_DBZ = 58;
/** How dangerous a storm counts where storms are put in order: as `cellSeverity`, but one whose hail nobody could look for isn't put last for that. Never for words: they say that it isn't known. */
export const dangerWith = (level: CellLevel, unseen: boolean, maxDbz: number | null): CellLevel => (unseen && (maxDbz ?? 0) >= LIKE_HAIL_DBZ && level < 2 ? 2 : level);
export const cellDanger = (c: Pick<StormCell, "tvs" | "meso" | "maxHailIn" | "severeHailProb" | "hailProb" | "maxDbz" | "rangeKm">): CellLevel => dangerWith(cellSeverity(c), hailUnseen(c), c.maxDbz);
