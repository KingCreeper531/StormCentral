# The rules: sudden rises of lightning and tornadoes

Written on 2026-12-24, before any jump was compared with any tornado. Seen until then: how many jumps one day has in all, that the satellite's and the ground network's flash counts go together (rank correlation 0.83 on that day), and the rotation of storms at tornadoes on nine open days.

## The question
When the lightning in a rotating storm, as the weather satellite sees it, suddenly shoots up, does a tornado follow more often? Does that add anything to the rotation the radar already shows?

## Days
- A day runs from 12 to 12 UTC, October 15, 2020 to August 31, 2026: 2,147 days. Five-day blocks were drawn as open (a third) or closed (two thirds), seed 20261224, from the calendar and the number of tornadoes alone (`draw.py`, `days.json`).
- Within each part, days were drawn by their number of tornadoes. Each has a known chance and counts with its weight, so whole random days can be worked out.

| Tornadoes that day | open: drawn of | closed: drawn of | tornadoes on the closed ones |
|---|---|---|---|
| 0 | 16 of 378 | 50 of 744 | 0 |
| 1 to 4 | 16 of 207 | 50 of 397 | 96 |
| 5 to 14 | 16 of 86 | 60 of 198 | 490 |
| 15 or more | 30 of 44 | 93 of 93 | 2,842 |

- Days other tests here used are marked. Those tests used other data (no satellite lightning).

## Data
- **Storms:** the storm outlines of NOAA's ProbSevere, every two minutes. They carry the rotation measured by all radars together: the 98th percentile of the shear in the lowest 2 km within the outline. Changed from the proposal (the radars' storm lists): these outlines have a place on the map, so flashes can be counted inside them.
- **New numbers:** the tracker often renumbers a storm. A new number whose outline lies at least half on a storm of the file before goes on with that storm's past.
- **Flashes:** the lightning mapper of GOES-East (GOES-16, from April 7, 2025 GOES-19), every flash, given to the nearest outline within 8 km (one pixel). NOAA has already moved the positions for an assumed cloud height.
- **Tornadoes:** NOAA's Storm Events, pieces joined over county lines, given to the nearest outline within 10 km at that minute. Only tornadoes whose storm had none in the hour before.
- **Rotating:** the highest rotation of the last 30 minutes is at least 0.007 per second, where NOAA's own ProbTor text begins to say "moderate". From 0.009 ("strong") it's given as well.
- **Judged:** at least 10 of the 15 two-minute steps have enough history for the jump rule.

## The jump
The published rule, unchanged: means of two minutes; the change to the mean before; a jump if it is larger than twice the standard deviation (of a sample) of the five changes before, at more than 10 flashes a minute. It ends when the change is zero or below. Jumps at most 6 minutes apart are one.

As published, no mean is taken off. So a storm growing evenly also counts as one jump.

## Four answers, one main number each
**A. Tornado storms against others.** Each tornado storm against all other rotating storms of the same day at the same minutes that had no tornado from an hour before to 30 minutes after. Number: the odds ratio of "a jump in the 30 minutes before", with rotation accounted for (low-level as a smooth curve, its trend, mid-level) and beam height, size and age.

**B. The same storm against itself.** The half hour before the tornado against the storm's earlier half hours, up to 6 hours back. The same number, with rotation and beam height accounted for.

**C. Whole days.** A mark is set when a rotating storm has a jump, at most one in 30 minutes for each storm. It is right if a tornado of that storm begins within 30 minutes. Number: right of 100 marks, minus right of 100 for rotation alone at the level that gives the same number of marks. Also given: right of 100 jumps in any storm, and of 100 rotating storms.

**D. Beside ProbTor.** As A, with NOAA's ProbTor accounted for in place of the rotation. ProbTor knows how much lightning there is, not whether it jumped.

## Fake controls
1. **Fake tornadoes, the important one.** Storms without a tornado, at the minute their rotation first reaches the level usual at a tornado (0.009 per second, from the open days, `frozen.json`). The same calculation as A, B and D. If it gives as much, a jump announces rotation, not a tornado.
2. **Jumps dealt out again** at random within each set. It must give 1.

## What counts
Ranges are 95%, from redrawing the five-day blocks. Holm's correction over the four.

| | Yes: all of these | No | Undecided |
|---|---|---|---|
| A, B, D | p below 0.05 after Holm; odds ratio 1.3 or more; larger than for the fake tornadoes, with the range of the ratio above 1; range above 1 without the biggest day | the whole range is below 1.5 | everything else |
| C | p below 0.05 after Holm; gain of 2 of 100 or more; above 0 without the biggest day | the whole range is below 3 of 100 | everything else |

If a range lies below 1 (or 0), that is said as "less often", with the warning under "What may be said".

## Checks, never in place of the main number
Without the biggest day. EF1 and stronger. By day and in the dark. East and west of 95° W. GOES-16 and GOES-19. ProbSevere 2 and 3. Strong rotation only. Jump at least 10 minutes ahead. Without jumps at the moment a storm's outline grew by half within 6 minutes (merging). The flash rate itself instead of the jump, and the jump beside the flash rate. The ground network's jump that NOAA's files carry. A sudden drop (2 sigma down). The size of the change in sigmas. Without days used by other tests.

## The calculation on made-up data
Made-up jumps on the real sets of the first nine open days (37 tornado storms, 1,627 others), with rotation driving both the jump and the tornado. 40 rounds each, so the shares are rough (up to about 15 of 100 either way). Found: how often it passes the strictest of four tests.

| True odds ratio | 400 tornado storms: measured, found | 700 tornado storms: measured, found |
|---|---|---|
| 1.0 (nothing) | 0.99, 0 of 100 | 1.02, 3 of 100 |
| 1.3 | 1.31, 47 | 1.30, 82 |
| 1.5 | 1.45, 72 | 1.52, 100 |
| 1.75 | 1.69, 97 | 1.82, 100 |

- **Rotation measured with an error of half a standard deviation:** nothing becomes 1.02 (400) and 1.08 (700), and 7 of 100 rounds without an effect pass at 700. That's why "yes" also needs 1.3 and more than the fake tornadoes.
- **How many there will be:** one tornado in four gives a usable set. The closed days should give roughly 600 to 900, so an odds ratio of about 1.3 to 1.4 can be seen. The comparison with the fake tornadoes needs somewhat more.
- For C, the smallest gain that can be seen comes from the open days, before the closed ones are opened.

## What this can't show
- Tornadoes nobody reported count as none, mostly where few people live.
- Tornadoes from storms without radar rotation, too young to be judged, or following another one of the same storm within an hour, aren't in A, B and D. Together that is about three of four.
- The satellite misses many flashes on the Great Plains and in storms with hail.

## What may be said
"Goes together with", never "causes". "No jump" must never sound like "no tornado". If jumps turn out to be rarer before tornadoes, it is written as: many tornadoes come without any jump, so go by the warnings.

## Said in advance, after the first reading of these rules
- **Beside ProbTor, nothing may mean "already in it".** ProbTor counts lightning, but by what could be read, no jump. ProbSevere's files carry a jump from the ground network as a value of its own. There is no ProbTor without lightning in the files. So the jump is also tested beside what ProbTor is made of, once without its lightning (rotation, wind shear, spin near the ground, energy) and once with it. Only if the jump adds something without the lightning and nothing with it may be said "it's already in there".
- **Who the compared tornadoes are** is written down before the closed days are opened: strength, hour, place, squall line or not as far as size tells, against all other tornadoes. The result holds for those only, and the text says so.
- **The satellite's view:** all storms of a set are seen at the same minute by the same satellite. Beside that: only storms within 500 km of the tornado storm; the place accounted for; day and dark apart.

## Changes
- Before any result: storms from ProbSevere instead of the radars' storm lists; a storm's past goes on under a new number (without that only half of the tornado storms could be judged, with it three of four); "rotating" from 0.007 instead of 0.010, chosen from NOAA's wording and the number of usable storms.
