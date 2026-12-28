# The last rules, before 2022 to 2024 are opened

Written 2026-12-28 11:41 UTC. Changed 2026-12-28 12:31 UTC after a fresh reader's findings (branch readers-december-28, readers/river-crest.md), still before anything was opened.

**What has been touched of 2022 to 2024:** the collection keeps one packed file per gauge for 1980 to 2024, so `levels.py` had each whole file in memory for a moment and cut it at 2022-01-01. Nothing later was kept, printed or looked at, but for one thing PLAN.md already names: the last three hours of one gauge's file, on the first day, to see how the file is built. No rain of those years was loaded. They're opened once, after this is pushed and read.

**PLAN.md stands as it is.** No limit, no band and no question was changed after the open years were seen. What's new only makes a "yes" harder. One thing in it can't happen: the floor of 0.5 h is never reached, because the heaviest three hours lie wholly before the crest, so the smallest number is 1.5 h. Fixed from here on: `numbers.csv` (every gauge's number; not changed by the reading), `closed.py`, `fetch.py`, `lags.py`, `count.py`.

## What the open years gave (2018 to 2021)
- 700 gauges were drawn. 58 fall out: more than 3 of 10 of their high waters came without 10 mm of rain. **642 stay**, with 7,817 high waters, 7,634 of them with 10 mm or more.
- **Own number, judged by the gauge's other high waters: right 62 in 100 times.** The size's number: 34 in 100. One number for all: 26.
- At one gauge the hours vary a lot: the middle 8 of 10 lie between 0.7 and 1.75 times its number.
- 182 of 642 gauges (28%) are picked for question 3.
- What tells it best without a record: all six land figures together (area, slope, length, shape, built-up land, dams), 37 in 100, hardly more than size alone. With the storm (above all how long it rained) 41. No rule comes near a gauge's own record.
- **Flood stage comes well before the crest:** 6.5 hours after the heaviest rain (middle), up to 50 km² only 1.5. In every size the lowest tenth is at 2.5 hours or less. One flood in 25 was over the bank before the middle of the heaviest rain, one in 11 within an hour after it.
- **What chance gives:** the heaviest three hours put at every place of each crest's own window. A gauge's number would be right 33 in 100 times; at picked gauges 38 (43 with a number up to 3.5 h, 36 above). By size, small to large: 40, 39, 31, 33, 28, 30.
- Fake test, the rain of ten days before: only 23 in 100 crests have 10 mm at all, against 98. Only 58 gauges have six or more such crests; there a gauge's number from the wrong rain is right 33 in 100 times, its number from the right rain 55.
- **The slip rule hits the smallest rivers:** up to 50 km² it threw out 10 crests at or above flood stage and kept 170, about 6 in 100; in all other sizes together 2. Gaps took 72 in all. The rule stays. But some of the 10 will be real flash floods, so **beside every number for rivers up to 50 km² it says that the fastest floods may be missing.**
- A circle in place of the outline is as good: 63 in 100, the same crest within an hour 97 in 100 times.

Rehearsal, numbers from 2018 to 2020 judged on the 415 floods of 2021: question 1: 63 (56 to 70), question 2: +28 (+20 to +38), question 3: 76 (65 to 86). Numbers dealt out within a size: 6 points worse than the size's number, as it should be. **With the new conditions question 3 is undecided there:** 71 at picked gauges with a number above 3.5 h, 72 with every gauge weighing the same. Question 1 is undecided too. The limits stay all the same.

## What will be done, in this order
1. `python3 closed.py open-them`: levels of 2022 to 2024 for the 642 gauges and their crests. A gauge at or above flood stage in more than 5% of these hours is left out and named. Crests thrown out by the slip rule and by gaps are counted by size. High-water level and flood stage are those of the open years. (Tested on the open years: the same crests at 642 of 642.)
2. `python3 fetch.py closed`: the rain for them, at most 4 downloads at a time. First it compares the description of each year's rain files with that of 2021 and stops if they differ. `python3 lags.py closed`.
3. `python3 count.py closed`: once. The output goes into the repository as it comes.

The whole chain was tried with 2020 and 2021 in place of the closed years, with one gauge's zero shifted by 5 ft: it was left out and named.

## How the count is made, where PLAN.md leaves room
- Every flood weighs the same. A flood without 10 mm of rain can't be judged; how many there are is said, for all and for the picked gauges, apart from those with rain unknown. Question 3 is also shown with them counted as wrong.
- **Ranges:** 20,000 draws, by days and by gauges; the lower of the two lower ends and the higher of the two upper ends count.
- Five-day blocks are counted in hours since 1980 divided by 120; a flood belongs to the block of its crest. One block holds the whole country.
- The size's number is a median in which every gauge weighs the same.
- "Picked" is worked out by leaving one high water out at a time. It's in `numbers.csv` and doesn't change.
- Length of the river, for the rule without a record: the distance from the gauge to the farthest point of its land, because the collection has no river length.
- The rule without a record is `by_land` in `numbers.csv`: each gauge's value comes from the other gauges.
- A gauge without levels in 2022 to 2024 has no floods there and doesn't count. How many there are is said.

## Question 3: when a "yes" counts
PLAN.md's limits (at least 75, lower end at least 70, at least one gauge in five picked), **and at least 75 also in each of these four**; if one is below, it's "undecided":
1. picked gauges with a number above 3.5 h alone (the fast ones are right almost by themselves),
2. every picked gauge weighing the same,
3. without the gauge with the most floods,
4. without the biggest block of days.

## What follows from it
**No line about the crest on a flood warning's page, whatever comes out.** (Decided 2026-12-28 by the session that leads this project.) "Highest 6 to 12 hours later" would read as "I have 6 hours".

**If question 3 says "yes"**, at most a look back on the gauge's own page may be proposed, not built. Its exact words:

> Looking back at N floods after rain here since 2018: the water reached flood stage as early as A hours after the heaviest rain. It was highest mostly B to C hours after the heaviest rain. The next flood can be faster. Creeks and roads nearby can flood sooner. Never walk or drive through flood water.

- N: the gauge's floods with 10 mm or more that rose through flood stage, 2018 to 2024. A: the smallest hours to flood stage among them, rounded down.
- B to C: the tested band and nothing else, the gauge's number from 2018 to 2021 minus and plus 2 hours or a third, whichever is more.
- Only at picked gauges with a number above 3.5 h, with N at least 5 and A at least 3.
- Only in size classes in which such gauges had at least 20 floods in 2022 to 2024 and the lowest tenth of the hours to flood stage is at least 3.
- For all gauges that qualify, or for none. `count.py` lists them; none is taken out or added by hand. The list may be empty.

**If question 3 says "no" or "undecided":** no such look back, whatever questions 1 and 2 say. In each case an entry for Discoveries, or under "What didn't work". It doesn't call it new that a river has its own number (forecasters have long worked with one), only how often it holds in later years.

## Weak points known beforehand
- The window ends at the crest, so some "right" comes by itself. The chance per flood is printed beside every question; question 2 compares two numbers that both have it.
- The gauges were picked out of the same years their numbers come from. That's why only the closed years count.
- Whether a crest will come at all isn't asked here.
