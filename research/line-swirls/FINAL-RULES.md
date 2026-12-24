# The final rules for the closed days

Written 2026-12-24, before any closed day was opened. The program is `final.py`, the order of steps `closed.sh` (locked). Where this differs from `PLAN.md`, this holds, and the difference is named below.

## The question
Several swirls stand along one line at the same minute, and one makes its first tornado 8 to 13 minutes later. Do the ones that **reach higher and have a heavier rain core together** turn out to be the tornado's more often than their strength alone would say?

## What is compared
- **Closed days:** 1,075 days in 370 spells (`closed-spells.txt`, seed 20261225). 546 of them were used by other tests here (`closed-days-used-elsewhere.txt`); the result without those is shown beside it. On those days nobody looked at swirls of lines.
- **A set** as in `PLAN.md`, with the two repairs from the open days: every swirl is the strongest within 6 km of itself, and every swirl passes the **check for real swirls**. The line is read by eye by two blind readers; line = both say line.
- **The check for real swirls** (`real.py`), the same for all, from the lowest scan at zero only: 6.43 + 4.38 x ln(raggedness of the wind within 3 km, m/s) - 9.28 x (share of the 5 km around with wind) must be -0.99 or less. A tornado's swirl that fails takes its set out.
- About 280 sets are expected, as on the open days. That's a guess from the open days, not a count.

## One test
**"Together"** = the mean of two numbers, each less its mean and divided by its spread on the open days (never fitted again): height in km of the highest tilt that still shows the swirl (4.008, 2.322), and the rain core's KDP (2.570, 1.080). Odds for one SD, conditional logistic regression within the set, strength and distance from the radar accounted for, ranges from whole spells. One test, so there's nothing to correct for (Holm over one).

## The verdict
**YES**, if all of these hold (each printed by `final.py`):
1. p below 0.05 against odds of **1.15**, upward, with at least 90 sets.
2. Above 1 with nothing accounted for; with strength measured as shear; without the biggest spell; where no warning was out.
3. At least 1.15 with only others within 3 m/s of the same strength.
4. Among many people (6,334 or more within 10 km) at least two thirds of the effect.
5. With the warning accounted for, the whole range above 1.15.
6. With each swirl's strength just before the tornado accounted for, at least 1.15 and the range above 1.
7. More than the wrong-swirl fake: the range of the difference above zero.
8. Two blind readers look at 60 of the swirls (30 and 30, mixed) **before the result is worked out**: at most 1 in 5 false in either group, for both readers. Otherwise no yes is given, whatever the numbers.

**NO:** the whole range below 1.35, with at least 90 sets.
**UNDECIDED, but seen again:** no yes, but the range is above 1 and 7 holds. It's not a yes and must not be told as one.
**UNDECIDED:** everything else.

Only shown, never a finding: the four signs each by itself, EF1 and more, years, hidden tornadoes, how often the right swirl comes first, the result without the check for real swirls, the "merely getting stronger" fake.

## What the open days gave, and how these rules came about
This is where the freedom was used, so the open numbers are too kind.

| odds for one SD | before the check (405 sets) | with it (280 sets, 139 days, 102 spells) |
|---|---|---|
| reaches higher | 1.71 (1.43 to 2.11) | 1.50 (1.19 to 1.92) |
| heavier rain core | 1.58 (1.28 to 1.94) | 1.48 (1.13 to 1.99) |
| more shear across the front | 1.47 (1.14 to 1.93) | 1.07 (0.83 to 1.41) |
| narrower | 1.07 (0.92 to 1.26) | 1.11 (0.92 to 1.37) |
| **higher and heavier rain together** | 1.86 (1.49 to 2.36) | **1.62 (1.26 to 2.10)** |

1. **The stop rule was touched.** In the blind look at 60 swirls, 11 and 11 of 30 others were false (noise, folding, edge of the data), but only 5 and 4 of 30 tornado swirls. The repair was written down and pushed first (`PLAN.md`). Its limits were set on 240 blind readings of false or not false, without tornado or sign. The new blind look at 60 others passed: tornado swirls 3 and 2 of 30 false, others 1 and 1.
2. **Part of the first result was only "this one is real".** Every tested sign shrank, and shear across the front went. By the plan's rules for four or three signs, each single sign would be **undecided** now (Holm over three 0.072, 0.16, 1).
3. **"Together" was made after that,** because one test on two signs that both held shows more than two tests. The plan didn't have it. It was tried once and kept; no other mixture was tried.
4. **The people limit** first stood in the program as a guess of 10,500, with which "reaches higher" missed condition 4 before the check. It was then set to the plan's middle value of the open days' tornado swirls, 6,334. That condition is noisy.
5. **Condition 6 is new.** The planned fake "merely getting stronger" has only 16 to 20 sets and can't decide anything (reaches higher 1.09, 0.48 to 2.49; before the check).
6. **The wrong time** (40 minutes earlier still) had 8 sets: too few to say anything. Zero 5 minutes later and earlier, with the check: reaches higher 2.13 (1.58 to 2.86) and 1.58 (1.19 to 2.09); rain core 1.51 (1.16 to 1.97) and 1.17 (0.83 to 1.67). So the rain core is not shown for 13 to 18 minutes before. Narrower rises to 1.49 (1.19 to 1.86) at 3 to 8 minutes before: a lead, no finding, and later than asked.
7. About half of the swirls that passed, in the readers' eyes, are only a stronger place on a long band of wind change (10 and 11 of 30 tornado swirls, 19 and 19 of 30 others). So "is a swirl of its own" also differs between the groups, and could be part of the effect. It isn't accounted for, and is said beside any yes.

## What the closed days can show
- Passing the 1.15 bar with 280 sets: true odds of 1.35 about 23 in 100, 1.50 about 53, 1.62 about 75. Drawing the open spells again: the bar in 76, the full yes in 65 of 100 (condition 8 not in it). The true odds are probably lower than 1.62, so **"undecided" is the likeliest single miss**, and it would not mean "no".
- With nothing there, a clear no comes in about 64 of 100.

## Of what use it is
On the open days strength alone puts the right swirl first in 70 of 100 sets (37 by chance), and strength with "together" also in 70. A yes would be about how such storms work, **not a better pick**. That sentence stands beside every yes.

## How a yes would be worded
> In lines with several swirls at once, the swirl that made the tornado 8 to 13 minutes later more often reached higher and had a heavier rain core than the others of the same line, also at the same strength (odds X, from Y to Z, N lines on D days). It hardly helps to pick the right one: strength alone does it in A of 100 cases, with both in B.
> **This holds for a small part only:** about 1 in 8 of the tornadoes in lines 15 to 100 km from a radar (280 of 2,373 on the open days). The others had no clear swirl ten minutes before (766), came from a swirl that already had a tornado (755), had no other swirl to compare with (347), or dropped out by eye or by the check. Nothing is said about them, or about anything farther than 100 km.
> **No swirl is harmless.** Swirls that stay low, with little rain, made tornadoes too, and many tornadoes in lines had no swirl to see ten minutes before. In a warning, take shelter, whatever the radar picture shows.

It says "goes together with", never "causes". It doesn't go into the app as a hint about any storm on the map.

## What goes on the website if it's no yes (fixed before opening, changes no rule)
- **UNDECIDED, but seen again:** "Not proven: swirls that reach higher and have a heavier rain core were the tornado's somewhat more often on the closed days too, but not clearly enough for our own rules, and it doesn't help to pick the right one. No swirl is harmless."
- **UNDECIDED:** "We couldn't tell." The odds come only further down, with their range.
- **NO:** "Higher and heavier rain together doesn't tell the tornado's swirl apart in any way that matters, beyond its strength (odds below 1.35). No swirl is harmless."
