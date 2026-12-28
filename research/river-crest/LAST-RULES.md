# The last rules, before 2022 to 2024 are opened

Written 2026-12-28 11:41 UTC. Changed 2026-12-28 12:31 UTC after a fresh reader's findings (branch readers-december-28, readers/river-crest.md) and 2026-12-28 12:47 UTC after a second look (river-crest-2.md), still before anything was opened.

**What has been touched of 2022 to 2024:** the collection keeps one packed file per gauge for 1980 to 2024, so `levels.py` had each whole file in memory for a moment and cut it at 2022-01-01. Nothing later was kept, printed or looked at, but for one thing PLAN.md already names: the last three hours of one gauge's file, on the first day, to see how the file is built. No rain of those years was loaded. They're opened once, after this is pushed.

**Changed against PLAN.md, after the open years were seen and before the closed ones are opened:**
1. **A gauge can fall out because of its closed hours:** when it stands at or above flood stage in more than 5% of the hours of 2022 to 2024. PLAN.md gave the closed years no say in the choice. This can raise a share as well as lower it. So the crests of these gauges are kept and marked, and question 3 is printed once more with them, only to look at.
2. **No line on the flood warning's page,** whatever comes out. PLAN.md allowed one after question 3.
3. **Ranges from 20,000 draws, with the lower of the two lower ends and the higher of the two upper ends.** PLAN.md had 2,000 draws and the wider range. This makes a "yes" harder, and a "no" too.

Question 3 also has further conditions for a "yes" (below). The limits, the band and the three questions are PLAN.md's. The floor of 0.5 h is never reached: the heaviest three hours lie wholly before the crest, so the smallest number is 1.5 h. Fixed from here on: `numbers.csv` (every gauge's number, unchanged since the first version of this page), `closed.py`, `rain.py`, `fetch.py`, `lags.py`, `count.py`.

## What the open years gave (2018 to 2021)
- 700 gauges were drawn. 58 fall out: more than 3 of 10 of their high waters came without 10 mm of rain. **642 stay**, with 7,817 high waters, 7,634 of them with 10 mm or more.
- **Own number, judged by the gauge's other high waters: right 62 in 100 times.** The size's number: 34 in 100. One number for all: 26.
- At one gauge the hours vary a lot: the middle 8 of 10 lie between 0.7 and 1.75 times its number.
- 182 of 642 gauges (28%) are picked for question 3.
- What tells it best without a record: all six land figures together (area, slope, length, shape, built-up land, dams), 37 in 100, hardly more than size alone. With the storm (above all how long it rained) 41. No rule comes near a gauge's own record.
- **Flood stage comes well before the crest:** 6.5 hours after the heaviest rain (middle), up to 50 km² only 1.5. In every size the lowest tenth is at 2.5 hours or less. One flood in 25 was over the bank before the middle of the heaviest rain, one in 11 within an hour after it.
- **What chance gives:** the heaviest three hours put at every place of each crest's own window. A gauge's number would be right 33 in 100 times; at picked gauges 38 (43 with a number up to 3.5 h, 36 above). By size, small to large: 40, 39, 31, 33, 28, 30.
- Fake test, the rain of ten days before: only 23 in 100 crests have 10 mm at all, against 98. Only 58 gauges have six or more such crests; there a gauge's number from the wrong rain is right 33 in 100 times, its number from the right rain 55.
- **The slip rule hits the smallest rivers:** up to 50 km² it threw out 10 crests at or above flood stage and kept 170, about 6 in 100; in all other sizes together 2. Gaps took 72 in all. The rule stays. But some of the 10 will be real flash floods, so **beside every number for rivers up to 50 km² it says that the fastest floods may be missing.** `count.py` prints it with a star.
- A circle in place of the outline is as good: 63 in 100, the same crest within an hour 97 in 100 times.

Rehearsal, numbers from 2018 to 2020 judged on the 415 floods of 2021: question 1: 63 (56 to 70), question 2: +28 (+19 to +38), question 3: 76 (65 to 86). Numbers dealt out within a size: 6 points worse than the size's number, as it should be. **With the new conditions question 3 is undecided there:** 71 at picked gauges with a number above 3.5 h, 72 with every gauge weighing the same. Question 1 is undecided too. The limits stay all the same.

## What will be done, in this order
1. `python3 rain.py 2022 2023 2024`: are the rain files built like those of 2021? It stops at another size, block, number type, factor, missing value, unit or number of hours. Any other difference is only printed.
   - **It stopped at its first run, before any level was opened** (`closed-files-first.txt`): the files of 2024 note the missing value, -32767 as in the other years, in a different field, and they're packed more tightly. The script had compared the fields one by one. Now it compares the value itself, as the rule says. The reading of the rain is unchanged.
2. `python3 closed.py open-them`: levels of 2022 to 2024 for the 642 gauges and their crests. High-water level and flood stage are those of the open years. It names the gauges that are left out, says how many have no levels, and counts by size the crests that the slip rule and gaps threw out.
3. `python3 fetch.py closed`: the rain for them, at most 4 downloads at a time. `python3 lags.py closed`.
4. `python3 count.py closed`: once.

The outputs of 1, 2 and 4 go into this folder whole, as they come. Already here: `open.txt`, `rehearsal.txt`, `closed-test.txt` (the function of step 2 on the open years: the same crests at 642 of 642) and `stand-in.txt` (steps 2 to 4 with 2020 and 2021 in place of the closed years and one picked gauge's zero shifted by 12 ft: it was left out and named. Its shares mean nothing, because the numbers were made from the same years).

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
PLAN.md's limits (at least 75, lower end at least 70, at least one gauge in five picked), **and at least 75 also in each of these seven**; if one is below, it's "undecided":
- picked gauges with a number above 3.5 h alone (the fast ones are right almost by themselves),
- every gauge weighing the same: at all picked gauges, and at those above 3.5 h,
- without the gauge with the most floods: at all picked, and at those above 3.5 h,
- without the biggest block of days: at all picked, and at those above 3.5 h.

## What follows from it
**Nothing in the app says anything about the crest or the hours to it, whatever comes out:** not on a warning's page, not on a gauge's. (Decided 2026-12-28 by the session that leads this project.) "Highest 6 to 12 hours later" would read as "I have 6 hours". A clear "yes" could lead to a job of its own, with its own reader.

The answers go on the Discoveries page, whichever way they come out, with the sentence that a river can be at flood stage before the rain is over. The entry doesn't call it new that a river has its own number (forecasters have long worked with one), only how often it holds in later years.

## Weak points known beforehand
- The window ends at the crest, so some "right" comes by itself. The chance per flood is printed beside every question; question 2 compares two numbers that both have it.
- The gauges were picked out of the same years their numbers come from. That's why only the closed years count.
- Whether a crest will come at all isn't asked here.
