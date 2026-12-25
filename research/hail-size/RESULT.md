# What does the radar's hail size mean on the ground?

**It held up.** The radar's number is mostly larger than the largest hail anybody reported, and by how much is steady enough to say in the app. But only with the word **"reported"**: where many people looked, the reports come much closer to the radar.

2016 to 2025, 12 to 12 UTC, the tornado AI's shut days left out. Rules were pushed first (`PLAN.md`), one half of the days looked at (`FIRST.md`), the other opened once (1,389 days, 11,801 half hours of storms with a report and at least 10,000 people within 10 km). All tables: `first.txt`, `second.txt`.

## What people reported (second half)

| Radar says, inches | storms with a report | largest report smaller than the radar, of 100 | usual largest report | more than 1 in 10 reported this or larger |
|---|---|---|---|---|
| up to 0.75 | 3,152 | not asked | 0.75 | 1.00 |
| 1.00 | 1,550 | not asked | 0.88 | 1.25 |
| 1.25 to 1.50 | 2,711 | 83 [82-85] | 1.00 | 1.50 |
| 1.75 to 2.00 | 1,767 | 88 [86-90] | 1.00 | 1.75 |
| 2.25 to 2.75 | 1,244 | 94 [92-95] | 1.25 | 2.00 |
| 3.00 and more | 634 | 97 [95-99] | 1.75 | 2.75 |

Usual and 1-in-10 sizes are the same as in the first half in all six classes, so all pass the rule. Without the day with the most storms nothing changes.

## What makes the table too low
- **Where five places or more reported**, the usual largest report was 1.50 for 1.25 to 1.50 on the radar (first half 1.75), 1.75 for 1.75 to 2.75, and 2.00 for 3.00 and more; 1 in 10 had about 2 to 3 inches. Only 37 of 100 were then smaller in the class 1.25 to 1.50. Those storms are also the worst ones, so the truth lies between the two tables.
- Nobody measures every stone. All sizes here are **lower limits** for the largest one.
- **Between 1.25 and 2.00 the radar says little about the usual size:** dealt out at random among the day's storms, the reports give 1.00 too. What the number does tell is how likely large hail is: 1.5 inches or more was reported at 2 of 100 storms with 1.25 to 1.50, 7 of 100 with 1.75 to 2.00, 20 of 100 with 2.25 to 2.75, and 41 of 100 with 3.00 and more (lower limits again).

## The dangerous side
- Storms with **0.75 or less** on the radar and enough people: 1.5 inches or more reported at 171 of 385,886, **0.04 of 100** (0.09 where over 100,000 people live). Rare, and a lower limit.
- The other way round it isn't so rare: **of the half hours with hail of 1.5 inches or more, 5.6 of 100 [4.9-6.2] had 0.75 or less on the radar.** Without those that had a larger storm beside them: 2.7 of 100 [2.3-3.1].
- So a small number is no all-clear, though the rule set in advance (over 1 of 100) doesn't demand the sentence. I'd say it all the same.

## By season, region, distance
Nearly the same everywhere: the usual size moves by 0.25 at most in the classes from 1.25 up. The Plains (105 to 95 west) have somewhat larger hail for the same number (1-in-10 size up to 0.25 more), the east somewhat smaller. Distance from the radar and day or night change next to nothing. One table for the whole country is enough. West of 105 there are too few storms from 2.25 up.

## What the app could say
The radar's number first and unchanged, from 1.25 inches up:

> **Max hail 1.75 in** (radar's estimate). Under storms like this the largest hail reported was usually about 1 in; more than 1 in 10 had 1.75 in or larger. Larger hail often goes unreported.

| Radar | usually about | more than 1 in 10 had … or larger |
|---|---|---|
| 1.25 to 1.50 | 1 in | 1.50 in |
| 1.75 to 2.00 | 1 in | 1.75 in |
| 2.25 to 2.75 | 1.25 in | 2 in |
| 3.00 and more | 1.75 in | 2.75 in |

- These hold **where hail was reported at all**; most storms had no report (13 of 100 with 1.25 to 1.50 had one, 62 of 100 with 3.00 and more), and no report isn't no hail.
- Up to 1.00: no size from this table, at most "larger hail is possible".
- Never "only", never a smaller number in place of the radar's, never in a warning in a way that calms.

## Weak points
- A report within 10 km can belong to another storm; half hours with a larger storm beside them are counted apart only for the dangerous side.
- The radar's size is the highest of the half hour, also from after the report. In the app one sees the number of the moment, which is often smaller.
- **3,437 reports of 1.5 inches or more had no listed storm within 10 km** (first half 3,420), against 6,114 half hours that had one. About two thirds had one within 20 km, at another radar or a little too far away. For most of the rest NOAA's yearly archive seems to have gaps: on three of the worst days of the first half, Iowa State's list, the one the app reads, had a storm within 10 km for 238 of 249 such reports, for 209 of them with 1.75 or more. They would hardly change the sizes, but the shares "of 100 storms" are a little too low because of them.
- The archive is NOAA's, the app reads Iowa State's list: on one afternoon all 1,875 sizes from 0.75 up were equal.
- Hail under 1 inch is seldom reported, so the two lowest classes are too high in the "usual" column.
