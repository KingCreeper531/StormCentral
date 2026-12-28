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
 * Rotation, hail and official warnings always keep the word, and so does whatever isn't known.
 */
import type { StormCell } from "./feeds/storm-cells";
import { isRotating } from "./rotation-told";

/** Thousands of feet. */
const LOW_TOP_KFT = 15;
/** Meters above the ground: 8,000 feet. */
export const LOW_FREEZING_M = 8000 * 0.3048;
/** 10 miles, as counted. */
export const FLASH_KM = 16.1;

/** By what the radar's list says of it alone, it may be no storm: nothing but a strong echo with a low top. */
export const mayBeNone = (c: Pick<StormCell, "tvs" | "meso" | "maxHailIn" | "severeHailProb" | "topKft">): boolean =>
  !isRotating(c) && (c.maxHailIn ?? 0) < 0.5 && (c.severeHailProb ?? 0) < 30 && c.topKft != null && c.topKft < LOW_TOP_KFT;
