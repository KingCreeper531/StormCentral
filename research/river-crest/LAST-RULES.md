# The last rules, before 2022 to 2024 are opened

Written 2026-12-28 11:41 UTC. Nothing of 2022 to 2024 has been loaded: no level, no rain. They're opened once, after this is pushed and somebody who hasn't worked on it has read it.

**PLAN.md stands as it is.** No limit, no band and no question was changed after the open years were seen. Fixed from here on: `numbers.csv` (every gauge's number), `closed.py`, `fetch.py`, `lags.py`, `count.py`.

## What the open years gave (2018 to 2021)
- 700 gauges were drawn. 58 fall out: more than 3 of 10 of their high waters came without 10 mm of rain. **642 stay**, with 7,817 high waters, 7,634 of them with 10 mm or more.
- **Own number, judged by the gauge's other high waters: right 62 in 100 times.** The size's number: 34 in 100. One number for all: 26.
- At one gauge the hours vary a lot: the middle 8 of 10 lie between 0.7 and 1.75 times its number.
- 182 of 642 gauges (28%) are picked for question 3.
- What tells it best without a record: area, slope and built-up land together, 37 in 100, hardly more than size alone. With the storm (above all how long it rained) 41. No rule comes near a gauge's own record.
- **Flood stage comes well before the crest:** 6.5 hours after the heaviest rain (middle), up to 50 km² only 1.5. One flood in 25 was over the bank before the middle of the heaviest rain, one in 11 within an hour after it.
- Fake test, the rain of ten days before: only 23 in 100 crests have 10 mm at all, against 98. Only 58 gauges have six or more such crests; there a gauge's number from the wrong rain is right 33 in 100 times, its number from the right rain 55. **So up to a third of "right" can come without any tie between rain and crest.** The size's number (34 over all gauges) is hardly more than that.
- A circle in place of the outline is as good: 63 in 100, the same crest within an hour 97 in 100 times.

Rehearsal, numbers from 2018 to 2020 judged on the 415 floods of 2021: question 1: 63 (56 to 70), question 2: +28 (+20 to +38), question 3: 76 (64 to 86). Numbers dealt out within a size: 6 points worse than the size's number, as it should be. **So question 1 may well end undecided; its limits stay all the same.**

## What will be done, in this order
1. `python3 closed.py open-them`: levels of 2022 to 2024 for the 642 gauges and their crests. High-water level and flood stage are those of the open years. (Tested on the open years: the same crests at 642 of 642.)
2. `python3 fetch.py closed`: the rain for them, at most 4 downloads at a time. `python3 lags.py closed`.
3. `python3 count.py closed`: once. The output goes into the repository as it comes.

## How the count is made, where PLAN.md leaves room
- Every flood weighs the same. A flood without 10 mm of rain can't be judged; how many there are is said.
- Five-day blocks are counted in hours since 1980 divided by 120; a flood belongs to the block of its crest. One block holds the whole country.
- The size's number is a median in which every gauge weighs the same.
- "Picked" is worked out by leaving one high water out at a time. It's in `numbers.csv` and doesn't change.
- Length of the river, for the rule without a record: the distance from the gauge to the farthest point of its land, because the collection has no river length.
- The rule without a record is `by_land` in `numbers.csv`: each gauge's value comes from the other gauges.
- A gauge without levels in 2022 to 2024 has no floods there and doesn't count. How many there are is said.

## What follows from it
- **Question 3 "yes":** a line for picked gauges may be proposed, not built. It gives a range and not a number, says it's about past floods, that the water is over the bank hours before the crest, never that there's time, and gives way to a weather service forecast.
- **Question 3 "no" or undecided:** no line, whatever questions 1 and 2 say.
- In each case an entry for Discoveries, or under "What didn't work".

## Weak points known beforehand
- The window ends at the crest, so some "right" comes by itself (see the fake test). Question 2 compares with that; questions 1 and 3 don't.
- The gauges were picked out of the same years their numbers come from. That's why only the closed years count.
- Whether a crest will come at all isn't asked here.
