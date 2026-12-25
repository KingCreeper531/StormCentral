# How often does the app's own velocity unfolding go wrong near strong rotation?

Asked for by the parent session, for a rebuild that reads scans from before 2020, when NOAA's unfolded velocity (Level III) isn't in the public bucket. No tornado report, no warning and no mark is used here; nothing is learned or chosen.

## What is compared (written 2026-12-25, before the results)
The lowest velocity tilt of whole volumes, each unfolded in three ways, all in `src/lib/pro/nexrad/dealias.ts` on main (a5931be):
- **old:** `dealiasSweep`, the quick way for one tilt. It is the only one in the copy our readers use (the branch `tornado-ai-2`);
- **one tilt:** `unfoldSweep`, the new way with that tilt alone;
- **volume:** `unfoldVolume`, the new way with all tilts together. It needs the whole file.

**The guide** is NOAA's own unfolded velocity of the same scan. It isn't the truth, only a second opinion with a forecast at hand. So where they differ, it is also asked which one fits the neighboring gates better.

## Scans
- **G:** learning days from July to December 2022, when the guide has the radar's own resolution. **This is the main answer.**
- **U:** May 2020 to December 2021, when the guide is a degree wide and can mix both sides of a small rotation.
- Days drawn by a seed; on each the radar and the two hours with the most listed rotating storms.

## Definitions
- **A gate is wrong** if its number of folds isn't the guide's. Only gates count where the guide is the same wind but for whole folds (within a quarter of the Nyquist velocity).
- **Shear:** a line fitted across the beams over about 1.5 km (`turn.py`), where the echo has 20 dBZ or more, 5 to 150 km from the radar.
- **A rotation:** a connected area of at least 4 gates with a shear of 0.006 per second or more, in the velocity with the guide's folds. Its strength is half the difference of highest and lowest velocity within 2.5 km: 15 to 25, 25 to 35, 35 m/s and more.
- **Spoiled:** under a way of unfolding, the highest shear within 2.5 km differs by more than a fifth from the guide's.
- **False rotation:** a rotation of 15 m/s and more in that way, without half its shear within 2.5 km in the guide's.
- **Who fits better:** within 5 km of a spoiled or false one, the steps of more than the Nyquist velocity between neighboring gates are counted in both. Fewer is better.
