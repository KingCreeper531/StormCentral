# Does it hold for today's ensemble? The rules

Written on December 29, 2026, 06:37 UTC, before any operational run was loaded. Looked at before: which fields the archive has (one run of 2024), how many reports two archives have by month in 2024 and 2025, which months the one for 2026 has, and in which steps SPC draws.
The order and the pass mark stand in `RULES.md` ("Does it hold for today's ensemble?"); this fills in what was left open there.

**The ensemble:** NOAA's GEFS, version 12 since September 2020 and in 2026 still (12.3). Small changes in between aren't treated apart. The 00 UTC run, 5 members as in the reforecast: the control and the first four. All 31 would be six times the loading, and are a question for later with its own rules.
**Fields:** the same 16, hours and points. From the quarter-degree files where they have them (mean of nine points, as when it was learned), humidity and pressure and the upper levels from the half-degree ones.

**Runs**
- *Repair part, 2021 to 2025:* every second day from January 1, 2021, to December 24, 2025 (909 runs), days 2 to 7.
- *Closed part:* every day from March 1, 2026, on whose last day ahead is August 30: runs to August 24 (177 runs). Not loaded, not asked for, before the repair is frozen, pushed and read.
- A run with a map that doesn't load is asked for in three rounds, then left out and named. Broken maps as before. More than 2 of 100 runs missing: load again before anything is scored. If NOAA's archive itself doesn't have them, that is told, and up to 5 of 100 may be missing in a year.

**Truth:** NOAA's Storm Events for all of it, 2021 to 2026, so that both parts have the same kind: tornadoes, hail from 1 inch, thunderstorm wind, with its local times moved to UTC. SPC's final file is made from it. It is checked on 2021 to 2025 first: if the share of points with a
report differs from SPC's file by more than 3 of 100, the reason is found before any forecast is scored. SPC's early reports aren't used. The climate stays the frozen one (2000 to 2014).

**1. The inputs.** Each raw field for each day ahead, by season and region (West, Central, East): median and 90th percentile, 2021 to 2025, against the same from the reforecast in blocks of five years (2000 to 2019). *Shifted* is a field whose value lies outside all of those blocks in
at least a third of the twelve cells, for either of the two. Only told, unless repair C is taken.

**2. The relation.** Three repairs, no other, the simplest first:
- **A. None:** the frozen version with its frozen correction.
- **B. One correction of the chances:** the line of the frozen correction (two numbers for each day ahead) fitted anew.
- **C. Mapped inputs:** every shifted field brought back to the reforecast's spread by its quantiles, for each day ahead, season and region, then as B.

B and C are fitted on four of the years and scored on the fifth, each year once. The one number is the skill against the climate for days 3, 4 and 5 together. The simpler one stays unless the other is better with its whole 95 % range (blocks of 8 days). What is taken is then fitted on all
five years and frozen, with checksums, like the first time.

**It ends here** if with the best repair the skill of days 3 to 5 together isn't above 0 with its whole range, is 0 or less in more than one of the five years, or "15 % or more" doesn't come true between 0.8 and 1.25 times as often as said. Then 2026 stays closed.
A day ahead whose own range isn't above 0, or whose "15 % or more" is outside 0.8 to 1.25, is dropped for good.

**3. Once: March to August 2026.** The program for it refuses to run without the frozen, pushed file, refuses to run twice, and is rehearsed on March to August of 2025 (flattering: fitted on it). It passes as written in `RULES.md`: days 3 to 5 together above 0 with the whole range,
"15 % or more" between 0.8 and 1.25. A day ahead is offered only if it also passes both by itself. Nothing is repaired afterwards with 2026.

**SPC beside it,** shown and never a reason to pass. Since 2020 it gives day 2 only by kind of storm, not as one chance, so only days 3 to 7 can be compared. Its new intensity groups of March 2026 are for days 1 to 3 and change nothing in the steps used here (5, 15, 30, 45, 60 on day 3; 15 and 30 after it).
For change 17 "draws nothing" means on day 2: no area, not even "marginal". Changes 15 to 17 stay in force whatever comes out.
