# Does the updraft's column announce a stronger storm?

2026-12-25, 08:13 UTC. The rules were pushed before any number (838a182), the program before the first look (0e994c6), the second half was opened once.

## The answer
**A little, and not as hoped.** At the same strength now, storms with a **large** column gain liquid water in the next 15 minutes more often. A **growing** column says hardly anything. And it is no announcement one could lean on: of 100 storms it calls, 78 don't get stronger.

**In plain numbers** (second half, 102 days, 12,624 storms at quarter hours): of 100 storms with the same liquid water now, 4 without a column gained a good deal more in 15 minutes, 8 with a middling one, 14 with a large one.

## The four numbers
How many of 100 storms that get stronger are found, at 10 false alarms on 100 that don't. The rival only knows how strong the storm is and how it has grown so far, its size, the distance and the season.

| what gets stronger | rival | with the column | more | 95% range | after Holm | by the rules |
|---|---|---|---|---|---|---|
| hail index, 15 minutes | 28.3 | 31.5 | 3.2 | -0.4 to 5.1 | 0.18 | undecided |
| hail index, 30 minutes | 23.7 | 25.8 | 2.1 | -1.5 to 4.9 | 0.24 | no |
| **liquid water, 15 minutes** | 25.9 | 32.4 | **6.5** | **2.5 to 9.1** | 0.022 | **yes** |
| liquid water, 30 minutes | 24.4 | 28.1 | 3.7 | 1.0 to 6.2 | 0.056 | undecided |

The fake column (another storm's, of another day) brings between -0.5 and 0.7. Without the biggest day the yes has 5.3.

## Why the yes is a small one
- **Few calls are right.** For the liquid water after 15 minutes: 316 of 1,417 calls with the column (22 of 100), 253 of 1,354 without it (19 of 100). Picking storms blindly gives 8 of 100.
- **It is the column's size, not its growth.** The column now, alone, brings 6.7 more; its change over 10 minutes, alone, 1.5 (-0.2 to 3.8). So "the column shoots up, now the storm will grow" isn't shown.
- **A cleverer rival takes part of it away** (added after the result, decides nothing): if the rival knows the height of the melting level too, 4.4 are left (2.0 to 7.3); with small decision trees in place of lines 3.8 (-0.6 to 6.4). Both are under the 5 that were asked for.
- **It isn't only the kind of day** (added too): the column of another storm of the same day, with about the same liquid water, brings nothing (-0.6).
- The first half had shown less for the same number: 1.2 (-1.2 to 8.9), learned on half as many storms.

## By season and distance (liquid water, 15 minutes; shown, not decided)
| | storms that got stronger | more of 100 found | 95% range |
|---|---|---|---|
| December to February | 89 | 1.1 | -7.2 to 6.7 |
| March to May | 635 | 5.4 | 1.4 to 8.2 |
| June to August | 222 | 9.5 | 1.9 to 15.2 |
| September to November | 30 | 3.3 | -6.2 to 33.3 |
| radar under 60 km | 320 | 4.1 | 0.3 to 9.1 |
| 60 to 120 km | 487 | 8.0 | 1.7 to 10.9 |
| over 120 km | 169 | 0.0 | -6.0 to 8.9 |

**Storms whose column can't be seen:** 3.5 of 100. They aren't in the numbers; 6 of 100 of them gained liquid water in 15 minutes. That says nothing about a column.

## For next-hour radar
Not worth building in by itself: 63 more growing storms found on 97 days of data, with four of five calls wrong. If a learned forecast of storms is ever made, the column's size is worth one try as an input beside the melting level. It isn't something to show people.

## What wasn't tested
- **The column's height,** which most papers mean. Here it is the area at one level, from NOAA's merged grids. A badly measured column can turn a clear effect into a small one (PLAN.md, made-up storms).
- **Ordinary showers and brand-new storms.** Only storms with some rotation are in here.
- The highest echo; the version of NOAA's files since August 5, 2025 for the liquid water; one radar's own scans; more than 30 minutes.
- The days were picked elsewhere and hold more stormy days than usual.
- Tornadoes: not looked at, in any form.

"Goes together with", not "causes". And no small column means a storm is harmless.

## Do it again
`python draw.py`, `python get.py <repository> all-days.txt <folder> 2` (about 10 minutes), `python count.py open <folder>`, `python count.py once <folder> result.json`, `python after.py <folder>`. What they said: `first-half.txt`, `result.json`, `after.txt`, `test-count.txt`. What is known from others: `KNOWN.md`.

Data: NOAA MRMS and ProbSevere (public domain).
