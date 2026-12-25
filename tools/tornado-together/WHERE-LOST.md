# Where the joined list loses its tornadoes

Plan, written 2026-12-25, 09:56 UTC before it is calculated. The third table beside path 1's (`tools/tornado-ai/where-lost.md`, tornado-ai-2) and path 2's (`tools/tornado-early/WHERE-LOST.md`, tornado-early). **It explains, it doesn't choose:** nothing is learned or set, nothing here is a gain. Only the 232 days of `counted/days.txt`, which are used up; 1,743 tornadoes.

**Three lists as counted:** path 1 (idea 6), path 2 (`blend`, version 4) and the join (`line`), each at its own level for 2.7 marks a day, weighted.

1. **Every tornado gets one place in the join,** the first that fits: found **before touchdown** (its first right mark), found **late**; not found: **nobody spoke** (neither path had a place in the 30 minutes before from which a mark would have been right), **only path 1 spoke**, **only path 2 spoke**, **both spoke, too low**, **over the level, but no right mark**. By strength and distance to the radar as in the other tables.
2. **What the join does with what the paths had:** a table of before / late / not found by path 1 and by path 2, and in each field how many the join has before and late. How many it loses that one path had before, and how many it wins that neither had.
3. **Why it loses them:** of those that a path had before touchdown and the join doesn't: did the other path stay silent there, or say little? And the join's highest chance against its level.
4. **Minutes:** 0, 5, 10 and 15 or more before touchdown for the three lists, for a perfect pick between the two paths at their own marks (whichever was first; that has nearly twice the marks), and for the first tornado warning at the place.

90% ranges over blocks of 5 days. Groups under 20 are named, not interpreted.

# What came out (2026-12-25, 10:00 UTC)
232 days, 1,743 tornadoes. `lost.py`; the last part `both_lists.py`. Shares of 100 tornadoes, 90% ranges.

## 1. Where they are
| Of 100 | number | all | EF0, unknown | EF1 | EF2+ | under 60 km | 60 to 100 | over 100 |
|---|---|---|---|---|---|---|---|---|
| **found before touchdown** | 329 | 19 [16 to 22] | 13 | 20 | 35 | 18 | 23 | 15 |
| **found late** | 211 | 12 [10 to 14] | 5 | 14 | 30 | 14 | 14 | 8 |
| nobody spoke | 247 | 14 [12 to 17] | 22 | 9 | 4 | 12 | 11 | 20 |
| only path 1 spoke | 86 | 5 [3 to 7] | 6 | 5 | 3 | 4 | 5 | 5 |
| only path 2 spoke | 270 | 15 [13 to 19] | 18 | 16 | 7 | 18 | 13 | 15 |
| **both spoke, too low** | 549 | 31 [28 to 34] | 34 | 33 | 19 | 30 | 30 | 34 |
| over the level, no right mark | 51 | 3 [2 to 4] | 3 | 3 | 2 | 3 | 4 | 2 |

- **At 86 of 100 tornadoes one of the paths had a place that would have been right in time.** Nobody had one at 14. So here too it is hardly the filters, but the chance.
- **Where both spoke and it was too low,** the join's highest chance was 0.29 of its level in the middle. A quarter was over 0.54. No near misses for the most part.

## 2. What the join does with what the paths had
| Path 1 | Path 2 | Tornadoes | Join: before | late | not found |
|---|---|---|---|---|---|
| before | before | 133 | 123 | 5 | 5 |
| before | late | 56 | 41 | 11 | 4 |
| before | not found | 87 | 48 | 7 | 32 |
| late | before | 82 | 46 | 32 | 4 |
| late | late | 67 | 5 | 62 | 0 |
| late | not found | 103 | 10 | 56 | 37 |
| not found | before | 113 | 39 | 13 | 61 |
| not found | late | 61 | 4 | 20 | 37 |
| not found | not found | 1,041 | 13 | 5 | 1,023 |

- **Before touchdown: path 1 has 276, path 2 has 328, one or the other 471, the join 329.** It keeps 174 of the 338 that only one path had before, loses 164, and wins 32 that neither had before.
- **It keeps what both say and loses what one says alone.** Of the 54 it loses from path 1, path 2 was silent at 5 and under half its level at 27. Of the 110 from path 2, path 1 was silent at 32 and under half its level at 34. A line on both chances asks for agreement, and early on the two don't agree yet.
- 63 of the 164 it still finds, but only after touchdown.

## 3. Minutes
| Of 100 tornadoes, before touchdown | any | 5 min or more | 10 | 15 | EF2+, 10 |
|---|---|---|---|---|---|
| path 1 | 16 [13 to 19] | 12 | 8 [6 to 10] | 6 | 17 |
| path 2 | 19 [16 to 21] | 14 | 10 [9 to 12] | 7 | 17 |
| **the join** | 19 [16 to 22] | 14 | 10 [8 to 13] | 7 | 19 |
| the earlier of both paths' marks | 27 [24 to 30] | 21 | 16 [13 to 18] | 11 | 28 |
| first tornado warning | 53 [49 to 57] | 43 | 33 [29 to 36] | 25 | 51 |
| perfect from the first place either path had | 86 [83 to 88] | 82 | 78 [74 to 81] | 71 | 90 |

(Path 1 has 20 before touchdown in its own table: it counts there at another level and with the lists' real times. The warnings aren't held to a number of marks.)

## 4. Added after seeing this: both lists together, at the same number of marks
"The earlier of both" has half as many marks again. So the join was moved to the same number, 1,792 marks on these days:

| 1,792 marks | right | before touchdown | 10 minutes or more |
|---|---|---|---|
| **both lists as they are,** a storm marked by both counted once | 642 | **471** | **275** |
| the join, level 0.254 | 667 | 425 | 222 |
| path 1 alone | 621 | 367 | 194 |
| path 2 alone | 591 | 425 | 242 |

- **Taking both lists beats the join in time, not in right marks:** 45 more before touchdown, 90% [13 to 79], 99% [-3 to 103]; 53 more with 10 minutes, 99% [9 to 106]. Without the three biggest days 46 and 46.
- **That proves nothing.** It was seen on used days, after the fact, and one comparison among several. In look 1 taking both wasn't clearly better in right marks.
- **It changes nothing about version 2** (`VERSION-2.md`): its line, its number and its days are fixed.

## What this says
1. **The join loses the early ones on purpose of its form:** it waits until both agree. Whoever wants minutes and not only right marks has to let one path speak alone when it is sure. That is another aim, and it would have to be written down as the aim first.
2. **The large loss is the same as in the other two tables:** storms that both see and both find ordinary. Joining the two can't mend that, because they fall short on the same storms.
3. **For a third voice:** it is worth most at the 549 and at the 270 where path 1 is silent.

## Which of the two big gaps is left after joining? (asked by the main session, from the same table)
Both, and nearly whole. "Known in time": a place in the half hour before touchdown from which a mark would have been right.

| Of 1,743 tornadoes, at 2.7 marks a day | path 1 | path 2 | the join |
|---|---|---|---|
| found before touchdown | 276 | 328 | 329 |
| **known in time, found late:** "sooner sure" | 221 | 178 | **210** |
| **known in time, rated too low, never found** | 628 | 849 | **905** |
| rated high enough, no right mark | 53 | 51 | 51 |
| no place in time, never found | 534 | 331 | 247 |
| no place in time, found late | 31 | 6 | 1 |

- **"Rated too low" is by far the larger gap, and joining makes it larger, not smaller:** 905, 52 of 100. The join knows of more storms (path 1 alone has no place for 534, the join for 247), but almost all it gains there it rates too low.
- **Of those path 1 rated too low (628) the join finds 51,** 31 of them in time; of path 2's 849 it finds 113, 53 in time.
- **"Sooner sure" stays as well:** of path 1's 252 late ones the join has 61 in time, of path 2's 184 it has 50, but it makes others late. In the middle those storms were known 26 minutes before touchdown, and the highest chance by then was 0.64 of the level.
- Of the strong ones (242 of EF2 and more) 72 are late and 70 too low: there the two gaps are the same size.

The groups differ a little from the other two tables (other levels, other rules for a place), so compare within this table.
