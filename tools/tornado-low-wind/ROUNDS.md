# The wind in the lowest kilometer around a storm, as measured: the log

An experiment beside `../tornado-early` (path 2). It asks whether wind that was really measured near a storm says more about a tornado in the next 30 minutes than path 2 already knows.

## Written down before any result (2026-12-24)

**Days.** Path 2 has read 200 free days. 80 of them are compare days and aren't used here at all, neither for learning nor for looking. That leaves 120, 96 of them with tornadoes. Closed days, off-limits spans and 2026 are refused by the code (`days.py`).

**What is measured.** The radars' wind profiles (NVW), used from their real upload time on; the wind, dew point and pressure of airport stations, used 10 minutes after the time in the report (to be checked against live delays).

**Gate.** The first 60 days with tornadoes in path 2's reading order, which was drawn at random before; the other 36 are kept to check the answer. One row per place and time, as path 2 has them.
- *Is there a profile?* Share of places with one within 100 km whose scan began at most 20 minutes before the place could be seen; its age.
- *Does it say something new?* Rows with a tornado beginning 0 to 30 minutes later against rows without, **at the same chance of path 2** (chances from days not learned from). The number: how often, in a pair of one of each with nearly the same chance, the one with the tornado has the higher value (50 = nothing). A pair from the same day tells whether it helps to choose between storms; pairs from all days tell whether it helps to choose between days.
- *Passed* when, for 0-500 m helicity, 0-1 km helicity, 0-500 m shear, or the angle between inflow and shear, the 90% range over blocks of 5 days lies above 50 with all days and without the biggest day, and a second random draw of path 2's trees agrees. Four numbers are looked at, so one that only just passes is called unclear.

- Path 2's chances come from the branch `tornado-tables` (version 1, `blend`), only its open days. The places with a small chance that were thinned out there count with their weight.

**The bar for a gain** is the project's (`GAIN.md` on `tornado-look-test`): one number, right marks at 2.7 marks a day; its 99% range over blocks of 5 days above zero; still above zero without the three biggest days. What passes only at 90% is called a lead. The numbers at 2, 4, 7 and 13 marks a day and the marks before a warning are shown beside it and decide nothing.

**Not an input:** the age of a profile and whether one exists, because both hang on how a radar scans, and people choose that.

**Six ideas at most.** Each: path 2's trees with and without the columns, average of four draws, at 2, 4, 7 and 13 marks a day. A gain is checked with four other draws.
1. The nearest usable profile joined to the station wind: helicity, shear, angle, inflow; with distance and error.
2. The stations alone: dew point, cloud base, pressure fall, how cold the air is against its surroundings.
3. A profile chosen for the storm: in the air that flows into it, not behind its outflow, weighted by distance, age and error.
4. HRRR's lowest 500 m, alone and to fill gaps.
5. The best of these together, few columns.
6. Kept free. What it is gets written here before it is run.

**Traps to check.** A profile from after the beginning; a radar the storm is on top of (within 30 km); a station already in the outflow; and whether "no profile" itself says something.

**Changed before any result:** a file that came late counts from when it came; only an upload more than a day after the scan is taken for a later copy (the keeper's rule). The station archive doesn't store when a report arrived and may hold corrected ones: the 10 minutes are an assumption, so anything that passes is counted again with 20 and 30.

**Left out, decided before any count:** 2024-07-01, 2025-06-06, 2025-06-09, 2025-06-25 and 2025-06-27, until version 2 of path 2's table is there. On them version 1 counts radar files as on time that came 30 minutes to two hours late (the keeper's finding). 3 of them are among the gate's 60 days, which leaves 57; they aren't replaced.

**An early look, by mistake (2026-12-24, 19:02 UTC).** The station download had broken off, which was taken for its end, and the gate ran on the 13 days that were there. The ranges were wide (0-500 m helicity 53.6 [41.8 to 59.7], angle 60.1 [57.7 to 63.1], pairs from any day). Nothing in the plan, the columns or the days was changed after it. These 13 are part of the 57 days, so the full gate isn't quite blind; the 34 other days (`check`) weren't looked at. `gate.py` now refuses an incomplete list.

## The gate (57 days, 2026-12-24)
Written down before the next count: the angle comes nearest (53.1 [49.8 to 56.7] at the same chance), so it alone is counted once more, unchanged, on the 34 days not looked at. It is worth going on only if its 90% range there lies above 50 as well, pairs from any day, matched on `blend`. The other three are out.
