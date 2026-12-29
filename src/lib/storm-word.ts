/**
 * Whether what the radars list over a place may be called a storm. Their lists take strong echoes for storms, also the
 * bright band of melting snow: in light rain at 36 °F the page said "A storm may be over you now. If you hear thunder,
 * stay indoors."
 *
 * Counted (branch question-storm-over-you, research/storm-over-you): below 50 °F there was no lightning within 10 miles
 * and 15 minutes at about 8 to 9 of 10 places told so. It isn't called a storm where all of these hold: its top is under
 * 15,000 feet, the freezing level lies under 8,000 feet above the ground, and no flash was seen within 10 miles in the
 * last 15 minutes. On days of 2026 kept for the test that took the word from 68 of 100 without lightning below 50 °F, and
 * from 0.1 of 100 with it (2 of 100 below 50 °F).
 * Near freezing the satellites miss some lightning: of the airports' thunder reports below 50 °F it would have lost 2 of
 * 100 on those days and 6 of 100 in 2021 and 2022, but 15 of 100 in the ice storm of January 2026. So thunder at an airport nearby keeps the word
 * too (hooks/use-opening); that wasn't counted.
 * Rotation (rank 5 and more), hail and official warnings always keep the word, and so does whatever isn't known.
 */
import type { StormCell } from "./feeds/storm-cells";
import { isRotating } from "./rotation-told";

/** Thousands of feet. */
const LOW_TOP_KFT = 15;
/** Meters above the ground: 8,000 feet. */
export const LOW_FREEZING_M = 8000 * 0.3048;
/** 10 miles, as counted. */
export const FLASH_KM = 16.1;

type Seen = Pick<StormCell, "tvs" | "meso" | "maxHailIn" | "severeHailProb">;
/** No rotation and no hail. Hail that isn't known isn't none: the radars don't look for it farther out (lib/feeds/hail-unseen). */
const plain = (c: Seen): boolean => !isRotating(c) && (c.maxHailIn ?? 1) < 0.5 && (c.severeHailProb ?? 100) < 30;

/** By what the radar's list says of it alone, it may be no storm: nothing but a strong echo with a low top. */
export const mayBeNone = (c: Seen & Pick<StormCell, "topKft">): boolean => plain(c) && c.topKft != null && c.topKft < LOW_TOP_KFT;

/*
 * The same for one that is on its way (branch question-storm-on-its-way, research/storm-on-its-way). Of what the page and
 * the notifications called a storm heading for a place, half had lightning, thunder or a report there until 30 minutes
 * after its time; from December to February a third and less. The best sign is lightning at the storm itself.
 * - The page doesn't call it a storm where its liquid is under 5, it's under 50 °F at the place and no flash was seen
 *   within 20 miles of the storm in the last 15 minutes. On days of 2026 kept for the test that took the word from 75 of
 *   100 false ones below 50 °F, and from none of 100 real ones (6 of 100 below 50 °F, of only 15).
 * - No notification, at 50 °F and above, for one with a liquid under 10 and no such flash. That took away 66 of 100
 *   false ones there, and 5 of 100 real ones. Below 50 °F it would have lost 22 of 100, more than the plan allowed: there
 *   nothing is held back.
 * An official warning, rotation of rank 5 and more and hail always keep both, and so does whatever isn't known. Weaker
 * rotation doesn't: the radars see some in nearly every bright band. With it the page would keep the word for 97 of 100
 * false ones below 50 °F instead of 25.
 */
/** kg/m². */
const QUIET_LIQUID = 10;
const ECHO_LIQUID = 5;
export const ECHO_F = 50;
/** 20 miles, as counted. */
export const STORM_FLASH_KM = 32.2;

/** What may be done with a storm on its way, by all radars' entries of it alone. Lightning and the temperature are still to be asked. */
export function lowLiquid(entries: readonly (Seen & Pick<StormCell, "vil">)[]): "least" | "little" | null {
  // Without entries, or with one that says or lacks too much, it's endless.
  const most = entries.length ? Math.max(...entries.map((c) => (plain(c) ? (c.vil ?? Infinity) : Infinity))) : Infinity;
  return most < ECHO_LIQUID ? "least" : most < QUIET_LIQUID ? "little" : null;
}
