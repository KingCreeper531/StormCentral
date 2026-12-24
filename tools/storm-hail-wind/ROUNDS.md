# Hail and wind: the log

Definitions and what decides: `DATA.md`. Every idea is written here before its result is known, at most ten. The same bar for all: at 60 minutes, right marks at as many marks a day as NOAA's version 3 makes at 50% (2 inches: as many as "2 inches on radar" makes), 99% range above zero, and above zero without the three biggest days.

## Where version 3 can be compared
- 74 free days since 2025-08-06, live files.
- 126 free days of 2023, from the storms and models its makers published (`published.py`). They hold only the first half of each storm's life and no short storms, about 40 of 100 storm minutes (first written here: a random 40 of 100; that was wrong, found on 2023-06-15 before any idea was counted). Everybody is counted at just these minutes, so comparisons are fair, but the shares themselves aren't those of ordinary days, and it says nothing about storms that are dying.
- 93 days (54 of them with version 3) are my own check: nothing is counted on them before a version is ready (`check-days.txt`).

## Ideas, written 2026-12-24 before any was run
1. **Trees on the storm's numbers now and over the last 30 minutes.** The numbers of the ProbSevere files and what `features.py` makes of them; not NOAA's chances. One model for each danger. Learned from all days read, each day scored by a model that hasn't learned from it or the 3 days around it.
2. **The same, learned only where people live** (5,000 within 10 km). In empty country hail without a witness teaches "no hail". Counted on all storms like every other idea.
3. **NOAA's chance and mine together:** one small curve on both, fitted on other days. If mine adds nothing to NOAA's, this shows it.

More are added below, with the time, before they are run.
4. **NOAA's own learning material, with the storm's past** (written 21:24 UTC). Version 3's makers published their storms of 2018 to 2022 with version 3's inputs. Their models look at one moment. This one learns from the same storms, but also sees how the numbers changed over the last 30 minutes, and only uses what is in the live files. Nothing of 2023 or later is learned, so no folds are needed. From 2021 on only free days are used.

A trial of the scripts on 38 days (mostly autumn) showed numbers for idea 1 before the days were read. It decides nothing.
