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

## The answer (2026-12-25)
**Use the new way on main for one tilt, `unfoldSweep`, not the old one.** It needs only the lowest tilt, takes about 0.05 seconds, and makes a tenth of the false strong rotations. Near rotations of 25 m/s and more it still differs from NOAA's in about one of four, and it can't be said here who is right there.

400 scans of 40 days (G) and 250 of 25 days (U), 33 and 21 radars; ranges are 90%, days drawn again.

| | old | **one tilt** | volume |
|---|---|---|---|
| time for a scan, middle (95% mark) | 26 ms (52) | 48 ms (98) | 354 ms (517), and the whole file |
| **G:** gates with echo a fold off, of 100 | 0.11 | 0.01 | 0.01 |
| rotations of 15 to 25 m/s whose shear differs, of 100 (1,059) | 4.1 | 2.3 | 2.1 |
| 25 to 35 m/s (238) | 26.9 | 23.1 | 21.8 |
| 35 m/s and more (31, few) | 61 | 45 | 52 |
| **all of 25 m/s and more** | 30.9 [23.0 to 44.7] | 25.7 [20.1 to 36.9] | 25.3 [19.3 to 38.8] |
| of these, the neighbors fit better with: NOAA / this way / even | 50 / 31 / 2 | 3 / 61 / 5 | 9 / 54 / 5 |
| **false rotations of 25 m/s and more on 100 scans** | 7.8 [2.8 to 13.8] | 0.8 [0.2 to 1.5] | 1.5 [0.2 to 3.5] |
| **U:** gates with echo a fold off, of 100 | 0.31 | 0.07 | 0.04 |
| all of 25 m/s and more whose shear differs | 29.6 [16.8 to 34.8] | 25.3 [15.1 to 31.7] | 26.6 [17.1 to 32.1] |
| false of 25 m/s and more on 100 scans | 47.6 [15.2 to 90.0] | 5.6 [1.6 to 11.2] | 6.0 [1.2 to 11.6] |

- **Few gates, but the ones that matter.** Only 1 in 10,000 gates is off with the new ways, and still a quarter of the strong rotations change by more than a fifth.
- **The old way fails in lumps:** its false rotations sit in 5 to 14 of 100 scans, up to 24 in one scan, almost half of U's on one day.
- **The other tilts bring nothing here** that could be shown, but cost seven times as long and the whole file.
- **Where a new way differs, it mostly says weaker** (G, 25 m/s and more: 58 weaker, 11 stronger).

## What it doesn't say
- **Who is right at the strongest rotations.** The neighbors fit the new way better in 61 of 69 cases, but that test leans its way: it looks for exactly the solution with the fewest steps. In a real tornado the wind can jump by more than a Nyquist velocity from one gate to the next. Then the smoother picture is the wrong one and NOAA's is right. Also, rotations were looked for in NOAA's version, so a mistake of NOAA's counts against the app.
- **Nothing about 2013 to 2019 themselves:** there is no guide to check with. The method and the radars' lowest tilt are the same, but that is an assumption.
- One radar and two busy hours a day, so many storms and little quiet weather.
- For the readers used until now it matters little: they took NOAA's folds wherever there were any.

## For a rebuild
- The same way for all years and for a live run, or the years teach different things.
- Learn and count once with and once without the scans where a jump of more than a Nyquist velocity is left near the object, if that is easy: it shows how much hangs on the unfolding.

## Mended while counting
At first the highest shear near a rotation was held against the guide's shear in one spot, not in the same square. So a stronger neighbor made weak rotations look "too strong" (15.6 instead of 2.3 of 100 for one tilt). Seen because no gate was off there. Now the same square is used in both, and no rotation differs where no gate is off. `test_unfold.py` checks the counter with planted mistakes.

`unfold.ts` (built on a checkout of main), `unfold_get.py`, `unfold_count.py`; the counts as printed: `unfold-counts.txt`.
