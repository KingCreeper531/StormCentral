# The rules: does the updraft's column of large drops announce a stronger storm?

Written 2026-12-25, before any column was put beside what a storm did next. Seen until then: how many places have a number for the column (97 of 100 on 87 days).

**No tornado is used, in any form:** no report, no warning, no mark that knows one. The tables hold such columns; the programs read the others by name.

## The question
At the same strength now, and with the same growth up to now: does a storm with a larger or growing column get stronger in the next 15 and 30 minutes more often?

## Data
- **The column** is ready: `updraft/` on the branch `tornado-tables`, made by the session of path 2. Area in km² within 10 km of a place where, about 1 km above the melting level, ZDR is 1 dB or more above the storm's own middle value and the echo 25 dBZ or more; and the same 10 minutes before. It comes from NOAA's merged grids. **It is an area, not a height.** Each number counts from when its files were there.
- **Which storms:** only places with some rotation in NOAA's grids, and with at least 1 of 100 by a model that looks for dangerous rotation. **So this is about rotating storms, not about every shower.**
- **What the storm does:** NOAA's ProbSevere outlines at every quarter hour, a file every 2 minutes in the archive. The hail index (MESH, in inches) and the liquid water by height (VIL density, g/m³), each the highest value in the outline.
- **One storm, one row, every quarter hour:** a place belongs to the outline it lies in, or to the nearest one within 10 km. If an outline has several places, the largest column counts. The column's number may be 5 minutes old at most.
- **The same storm later:** the outline with the same number 15 and 30 minutes on. If that number is gone: the outline that holds the storm's middle, moved on with its motion. If there's none: it's gone, and that counts as "not stronger".
- The highest echo isn't in NOAA's files before August 2025, so it isn't asked. After August 5, 2025 the liquid water is given in another way; those days count for the hail index only.

## Days
The 252 open days of path 2 (`all-days.txt`): October 2020 to December 2025, no closed, compare or reserve day of the tornado work. They were chosen there with many tornado days among them, so they aren't average days. Blocks of five days in a row are drawn into two halves with the seed 20261225 (`draw.py`): **one half to choose with, one half opened once,** after everything below is fixed and the program is pushed.

## Four ideas, one main number each
| | what gets stronger | when | stronger means |
|---|---|---|---|
| A | hail index | 15 minutes | 0.25 inch more |
| B | hail index | 30 minutes | 0.25 inch more |
| C | liquid water by height | 15 minutes | 0.5 g/m³ more |
| D | liquid water by height | 30 minutes | 0.5 g/m³ more |

- **The rival:** a logistic regression that knows the storm's hail index and liquid water now, how both changed in the last 15 and 30 minutes, the outline's size, km to the nearest radar and the season. That is "what has been growing goes on growing", at its best.
- **With the column:** the same, and the column now (logarithm), its change over 10 minutes, and whether there is one at all.
- Both are learned on the first half only. On the second half each calls the storms it holds likeliest, as many as make **10 false alarms on 100 storms that don't get stronger**.
- **The main number:** how many more of 100 storms that get stronger are called with the column than without it.

## What counts
95% ranges, from drawing the five-day blocks again (4,000 times). Holm's correction over the four.
- **Yes:** p under 0.05 after Holm; **at least 5 more of 100**; above zero without the day with the most storms; and more than the fake column gives, with the whole range of the difference above zero.
- **No:** the whole range lies below 5 more of 100.
- **Undecided:** everything else. If both fit, "yes" goes first.

**The fake column:** each storm gets the column of another storm of another day with about the same liquid water and distance. It must bring nothing.

## Storms whose column can't be seen
Too far from the radars, no height near the melting level, or no file in time: they are **not** "no column". They stay out of the four numbers, and it's said how many they are and how often they got stronger.

## Shown beside it, deciding nothing
- In plain shares: at the same strength now, how many of 100 storms with no, a middling and a large column got stronger.
- By season (December to February and so on), by distance (under 60, 60 to 120, over 120 km), before and after August 5, 2025.
- Column now alone, its change alone. Only storms with no hail index yet. Only storms that weren't growing before.
- The other false alarm rates, 5 and 20 of 100.

## What may be said
"Goes together with", not "causes". Nothing that lets anybody feel safe. A no for this area in merged grids isn't a no for the column's height in one radar's own scans.

## Tried on made-up storms first (`test_count.py`, before any real number)
8,820 invented storms in each half on 126 days, three rounds, four numbers each.

| made-up world | more of 100 found | range, to each side | answers (of 12) |
|---|---|---|---|
| empty: the column stands for nothing | 0.5 | 2.1 | 12 no |
| the column only helped shape the growth so far | 1.9 | 3.4 | 5 no, 7 undecided |
| a small effect | 5.8 | 3.8 | 8 yes, 4 undecided |
| a clear effect | 12.1 | 3.8 | 12 yes |
| the same, but the column badly measured | 5.1 | 3.1 | 6 yes, 6 undecided |

- The fake column brings between -0.5 and 0.3 everywhere.
- **A badly measured column can turn a clear effect into a small one.** So a "no" here is a no for this way of measuring.
- What can be seen with real storms depends on how many there are; that is written here after the first half has been looked at, before the second is opened.
- "Nothing" had first given 1.9, because the invented column still knew a little about the growth before. That was the world's mistake, not the count's; both worlds are kept.

## After the first half, before the second is opened (2026-12-25, 07:59 UTC)
- 252 days loaded, 206 of them with such storms: 24,357 storms at quarter hours. The column can be seen at 96.5 of 100. In the first half 104 days, 11,733 rows. All in `first-half.txt`.
- Learned on one part of the first half and judged on the other: 0.2 (A), -0.2 (B), 1.2 (C) and 1.5 (D) more of 100, ranges between 3 and 5 to each side.
- **So the second half can see an effect of about 5 and more,** hardly a smaller one.
- In plain shares a large column does go with growth: at the same liquid water now, 5 of 100 storms without a column gain liquid water in 15 minutes, 14 of 100 with a large one. Much of that is in what the rival knows already, for instance the storm's size.
- **Nothing is changed:** no input, no limit, no setting. The program is the one pushed before (0e994c6).
