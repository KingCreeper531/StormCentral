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
- **Missing satellite files:** a two-minute step without all of its 20-second files gets no count, because the next step could look like a jump. A file counts as missing if none of its flashes is there, over the whole lower 48, while the files of the 10 minutes around bring 5 or more on average.
- **Missing days:** the program stops if a drawn day has no data or came only in part: fewer than 700 storm files (795 are a full day), more than 10 unreadable ones, or more than 5 of 100 satellite files missing. Such a day is downloaded once more. If it's still not whole, it goes into `missing.json`. A day can only be left out with its reason in `missing.json`, then the weights of its group are worked out again. A day whose files came and hold no storm stays in, with no marks.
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
2. **Look-alikes, the strictest one (A only).** In each set the tornado storm is taken out. The storm most like it in rotation, flash rate, size and age stands in for it. If it gives as much, a jump only says "a big storm with much lightning".
3. **Jumps dealt out again** at random within each set. It must give 1.

## What counts
Ranges are 95%, from redrawing the five-day blocks. Holm's correction over the four.

| | Yes: all of these | No | Undecided |
|---|---|---|---|
| A | p below 0.05 after Holm; odds ratio 1.3 or more; larger than for the fake tornadoes **and** larger than for the look-alikes, both ranges of the ratio above 1; range above 1 without the biggest day | the whole range is below 1.5 | everything else |
| B, D | the same without the look-alikes | the whole range is below 1.5 | everything else |
| C | p below 0.05 after Holm; gain of 1 of 100 or more; the whole range above 0; above 0 without the biggest day | the whole range is below 1 of 100 | everything else |

`verdict.py` works all of this out from the result file: every condition as "holds" or "FAILS", then yes, no or undecided. Nobody decides by hand. "Without the biggest day" leaves out the day with the most tornadoes on a storm. All ranges that decide come from 1,000 draws.

"Yes" goes before "no" if a result meets both. If a result meets neither, what's missing is named.

**The jump or the lightning?** Even with a "yes" for A, "the jump itself" may only be said if two more numbers have their whole range above 1: the jump beside rotation *and* flash rate, and the same as a ratio over the look-alikes. Otherwise it reads "storms with much or growing lightning".

**Beside any answer** stands ProbTor at the same number of marks (open days: right 7.9 times in 100, rotation and jump 4.1), so nobody takes the jump for the better tool.

**First sentence of any answer:** the plain shares, before how many of 100 tornadoes there was a jump and before how many there was none, and how often other rotating storms had one at the same minutes. **A yes for A** always comes with its split east and west of 95° W. On the open days it was 2.25 (1.46 to 3.39) east and 0.80 (0.29 to 1.81) west, so on the Plains it may not hold.

**The answer in one sentence** follows from A and C together. A yes with C no: "it goes together, but as a warning sign it's no better than looking for stronger rotation".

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
- **After the open days:** 343 of 1,161 tornadoes gave a set, so the closed days should give about 1,000.

**A, with every condition** (`power.py 1000 200`, before the closed days were opened). Made-up jumps and tornadoes on the real open sets, 200 rounds for each line. The jumps follow rotation, size and flash rate as the real ones do, and more lightning goes with tornadoes as it really does.

| True effect of the jump itself | A measures | look-alikes measure | A's "yes", of 100 | "the jump itself" too | A's "no" |
|---|---|---|---|---|---|
| 1.0 (nothing) | 1.19 | 1.20 | 1 | 0 | 88 |
| 1.2 | 1.41 | 1.21 | 36 | 33 | 12 |
| 1.3 | 1.53 | 1.24 | 57 | 56 | 0 |
| 1.4 | 1.67 | 1.26 | 86 | 86 | 0 |
| 1.5 | 1.78 | 1.27 | 92 | 91 | 0 |
| 1.75 | 2.09 | 1.29 | 100 | 100 | 0 |

- So A finds an effect of 1.4 about 86 times in 100. The look-alikes are what decides: without them nothing at all would pass p in 46 of 100.
- It's a little too hopeful: real days differ more from each other than the made-up ones, and the open days' own sets were used.
- **B and D**, scaled from the open ranges only: about 1.4, four times out of five. Being larger than for the fake tornadoes needs somewhat more.
- **C**, worked out by the fresh reader from the open range at three times the days: a true gain of 0.3 of 100 ends as "no" in about 73 of 100 and as "yes" in 1. A true gain of 1 is a "yes" in 50, and 1.5 in 97.

## What this can't show
- A, B and D count every tornado the same, so they speak mostly of big days: 288 of the 343 open sets come from days with 15 tornadoes or more. Only C speaks of ordinary days. The result says so, and gives A, B and D once for days with fewer than 15 tornadoes, as information.
- Tornadoes nobody reported count as none, mostly where few people live.
- Tornadoes from storms without radar rotation, too young to be judged, or following another one of the same storm within an hour, aren't in A, B and D. Together that is about three of four.
- The satellite misses many flashes on the Great Plains and in storms with hail.

## What may be said
"Goes together with", never "causes". "No jump" must never sound like "no tornado". If jumps turn out to be rarer before tornadoes, it is written as: many tornadoes come without any jump, so go by the warnings.

## Said in advance, after the first reading of these rules
- **Beside ProbTor, nothing may mean "already in it".** ProbTor counts lightning, but by what could be read, no jump. ProbSevere's files carry a jump from the ground network as a value of its own. There is no ProbTor without lightning in the files. So the jump is also tested beside what ProbTor is made of, once without its lightning (rotation, wind shear, spin near the ground, energy) and once with it. Only if the jump adds something without the lightning and nothing with it may be said "it's already in there".
- **Who the compared tornadoes are**, from the open days (`who.py`). The result holds for those only, and the text says so. The same table is made for the closed days.

| Of 100 | compared (344) | all others (817) |
|---|---|---|
| EF unknown | 12 | 15 |
| EF0 | 29 | 29 |
| EF1 | 39 | 43 |
| EF2 and stronger | 19 | 13 |
| dark (19 to 7) | 38 | 40 |
| west of 95° W | 20 | 19 |
| south of 35° N | 41 | 29 |
| November to March | 33 | 30 |
| 10 minutes or longer | 34 | 24 |

  They're a little stronger, longer and more southern than the rest. Their storms are old (half were at least 138 minutes old, none under 30) and show rotation. Missing: tornadoes of young storms, of storms without radar rotation, the second and later ones of a storm within an hour, and 146 that weren't on any storm outline. Whether a storm was part of a squall line isn't in the data. The outline's size is the only hint: 16 of 100 were larger than 1,000 km², other rotating storms 12 of 100.
- **The satellite's view:** all storms of a set are seen at the same minute by the same satellite. Beside that: only storms within 500 km of the tornado storm; the place accounted for; day and dark apart.

## Changes
- **After the open days, before the closed ones** (all numbers in `OPEN.md`):
  - The look-alikes were added as a condition for A. The first fake tornadoes sit in storms with much less lightning (49 of 100 ever pass 10 flashes a minute, tornado storms 80), so that control alone was too easy. This makes a "yes" harder.
  - C: "yes" from a gain of 1 of 100 instead of 2, "no" below 1 instead of 3. The old limits were set without knowing that all marks are right only about 4 times in 100. With them, "no" would have been certain before looking.
  - C also gives ProbTor at the same number of marks. It has no part in yes or no.
  - The jump beside the flash rate decides on the wording (see "The jump or the lightning?").
  - After the parent session's reading: C's "yes" also needs the whole range above 0; A, B and D once for days with fewer than 15 tornadoes; ProbTor beside every answer.
  - The closed days may be downloaded before they're opened. Until `OPENED.md` exists, only the number of files that came and that are missing is written down, and `tracks.py` and `sets.py` refuse to calculate with them.
  - After a fresh session read commit 83738e0: `verdict.py`; the stop at missing days and at a missing `frozen.json`; 1,000 draws for "without the biggest day" (was 250); the power worked out again with all conditions (`power.py`); no count for steps with missing files; the split by place and the plain shares beside any answer.
  - While the closed days were downloading (none opened): the download stopped at 2022-11-04, on six satellite files in a row with no time in them (16:35 to 16:37 UTC). A file like that now counts as missing, as the rule for missing files already says, and its name is written down. Nothing else changed.
  - After the reader's OPEN for commit 4e9487e, set from file numbers alone: the limit for days that came only in part. All open days meet it. A yes for A is told together with how much it lies over the look-alikes, because nothing at all already measures about 1.19.
  - The jump rule, the sets, the four main numbers and everything they account for are as written before the first result.
- Before any result: storms from ProbSevere instead of the radars' storm lists; a storm's past goes on under a new number (without that only half of the tornado storms could be judged, with it three of four); "rotating" from 0.007 instead of 0.010, chosen from NOAA's wording and the number of usable storms.
