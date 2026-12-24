# The final rules for the closed days

Written 2026-12-24, before any closed day was opened; second version, after a fresh reader said CHANGE FIRST (what changed stands at the end). The program is `final.py`, the order of steps `closed.sh` (locked). Where this differs from `PLAN.md`, this holds, and the difference is named below.

## The question
Several swirls stand along one line at the same minute, and one makes its first tornado 8 to 13 minutes later. Does **height and rain core, taken together,** turn out higher for the tornado's swirl than its strength alone would say?

## What is compared
- **Closed days:** 1,075 days in 370 spells of 2016 to 2025 (`closed-spells.txt`, seed 20261225), and all 640 storm days in 201 spells of 2013 to 2015 (`closed-early-spells.txt`). The early years were added before opening: only the model wind for "shear across the front" had forced a start in 2016, and that sign is no longer tested. Scans came every 4.6 to 5.1 minutes in the middle then (only file times were looked at). 546 and 192 of the days were used by other tests here; the result without them is shown. On none of them did anybody look at swirls of lines.
- **A set** as in `PLAN.md`, with the two repairs from the open days: every swirl is the strongest within 6 km of itself, and every swirl passes the **check for real swirls**. The line is read by eye by two blind readers; line = both say line.
- **The check for real swirls** (`real.py`), the same for all, from the lowest scan at zero only: 6.43 + 4.38 x ln(raggedness of the wind within 3 km, m/s) - 9.28 x (share of the 5 km around with wind) must be -0.99 or less. A tornado's swirl that fails takes its set out.
- **How many:** 8,152 tornadoes stand on the closed days, 6,075 on the open ones, so about 375 sets are expected (350 with both values). That's a guess, not a count.

## One test
**"Together"** = the mean of two numbers, each less its mean and divided by its spread on the open days (never fitted again): height in km of the highest tilt that still shows the swirl (4.008, 2.322), and the rain core's KDP (2.570, 1.080). Odds for one SD, conditional logistic regression within the set, strength and distance from the radar accounted for, ranges from whole spells. One test, so there's nothing to correct for (Holm over one).

## The verdict
Every range below is from drawing whole spells again, 2,000 times; it's the printed one, and the one that decides. (Only in 7 the fake's own share is calculated.)

**YES**, if all nine hold (`final.py` prints each and gives the verdict itself):
1. The whole range above **1.15**, with at least 90 sets.
2. Above 1 with nothing accounted for; with strength measured as shear; without the biggest spell; where no warning was out.
3. At least 1.15 with only others within 3 m/s of the same strength.
4. Among many people (6,334 or more within 10 km) at least two thirds of the effect.
5. With the warning accounted for, the whole range above 1.15.
6. With each swirl's strength just before the tornado accounted for, at least 1.15 and the range above 1.
7. More than the wrong-swirl fake: the range of the difference above zero.
8. At most 1 in 5 false swirls among the tornado swirls and among the others, for both readers.
9. **With "a swirl of its own" accounted for, at least 1.15 and the range above 1.**

For 8 and 9 two blind readers read **every** swirl of the closed sets (swirl of its own, spot on a long band of wind change, false, unsure) before any result is worked out. Without both readings, complete, there's no verdict.

**NO:** the whole range below 1.35, with at least 90 sets.
**UNDECIDED, but seen again:** no yes, but the range is above 1, and 7, 8 and 9 hold. It's not a yes, must not be told as one, and stands in no headline.
**UNDECIDED:** everything else.

Only shown, never a finding: the four signs each by itself, EF1 and more, 2013 to 2015, 2016 to 2020 and 2021 to 2025, hidden tornadoes, only swirls of their own, "own" by itself, how often the right swirl comes first, the "merely getting stronger" fake.

## What the open days gave, and how these rules came about
This is where the freedom was used, so the open numbers are too kind.

| odds for one SD | before the check (405 sets) | with it (280 sets, 139 days, 102 spells) |
|---|---|---|
| reaches higher | 1.71 (1.43 to 2.11) | 1.50 (1.19 to 1.92) |
| heavier rain core | 1.58 (1.28 to 1.94) | 1.48 (1.13 to 1.99) |
| more shear across the front | 1.47 (1.14 to 1.93) | 1.07 (0.83 to 1.41) |
| narrower | 1.07 (0.92 to 1.26) | 1.11 (0.92 to 1.37) |
| **height and rain core taken together** | 1.86 (1.49 to 2.36) | **1.62 (1.26 to 2.10)** |

1. **The stop rule was touched.** In the blind look at 60 swirls, 11 and 11 of 30 others were false (noise, folding, edge of the data), but only 5 and 4 of 30 tornado swirls. The repair was written down and pushed first (`PLAN.md`). Its limits were set on 240 blind readings of false or not false, without tornado or sign. The new blind look at 60 others passed: tornado swirls 3 and 2 of 30 false, others 1 and 1.
2. **Part of the first result was only "this one is real".** Every tested sign shrank, and shear across the front went. By the plan's rules for four or three signs, each single sign would be **undecided** now (Holm over three 0.072, 0.16, 1).
3. **"Together" was made after that,** because one test on two signs that both held shows more than two tests. The plan didn't have it. It was tried once and kept; no other mixture was tried.
4. **The people limit** first stood in the program as a guess of 10,500, with which "reaches higher" missed condition 4 before the check. It was then set to the plan's middle value of the open days' tornado swirls, 6,334. That condition is noisy.
5. **Condition 6 is new.** The planned fake "merely getting stronger" has only 16 to 20 sets and can't decide anything (reaches higher 1.09, 0.48 to 2.49; before the check).
6. **The wrong time** (40 minutes earlier still) had 8 sets: too few to say anything. Zero 5 minutes later and earlier, with the check: reaches higher 2.13 (1.58 to 2.86) and 1.58 (1.19 to 2.09); rain core 1.51 (1.16 to 1.97) and 1.17 (0.83 to 1.67). So the rain core is not shown for 13 to 18 minutes before. Narrower rises to 1.49 (1.19 to 1.86) at 3 to 8 minutes before: a lead, no finding, and later than asked.
7. **A swirl of its own?** Two blind readers read all 903 open swirls (`open-read.csv`; alike in 87 of 100, kappa 0.76). A swirl of its own: 38% of the tornado swirls, 12% of the others; the rest mostly a stronger spot on a long band. The rule for it was pushed before the reading (`PLAN.md`). With it accounted for, "together" falls from 1.62 to **1.43 (1.11 to 1.84)** and passes. The readers aren't perfect, so a part of what's left can still be that. "Own" by itself gives 1.69 (1.43 to 2.06) with strength accounted for: a **lead** for another test, found by looking, no finding here.
8. **Which of the two counts isn't settled.** Height with the rain core accounted for 1.39 (1.07 to 1.80), the rain core with height accounted for 1.28 (0.97 to 1.79).
9. Later years are weaker: 2016 to 2020 1.94 (1.31 to 3.21), 2021 to 2025 1.40 (0.97 to 1.92).
10. No height or no rain value: 9 of 280 tornado swirls, 43 of 623 others. So 280 sets become 259.

## What the closed days can show
- Condition 1 with about 350 usable sets: true odds of 1.35 pass in about 30 of 100, 1.43 in 50, 1.50 in 66, 1.62 in 87. A full yes is rarer: the fresh reader's made-up data with 260 sets gave the bar in 27, 54 and 75 of 100, but a full yes in 13, 29 and 50 (odds found 1.34, 1.46, 1.55).
- Drawing the open spells again, 1.34 times as many: a full yes in 77 of 100, which takes the open number for the truth and is too kind. **"Undecided" is quite likely,** and it wouldn't mean "no".
- With nothing there, a clear no comes in about 75 of 100.

The number for "only swirls of their own on both sides" stands in the yes itself, whatever it is (open days: 0.70, 0.31 to 1.72, 39 sets). Its last half sentence goes only if that range lies above 1. It decides nothing: about 50 sets are too few.

## Of what use it is
On the open days strength alone puts the right swirl first in 70 of 100 sets (37 by chance), and strength with "together" also in 70. In the other 30 the strongest swirl was not the one. A yes would be about how such storms work, **not a better pick**. That sentence stands beside every yes.

## How a yes would be worded
> In lines with several places of strong turning wind at once, height and rain core, taken together, were higher at the place that made the tornado 8 to 13 minutes later than at the others of the same line, also at the same strength (odds X, from Y to Z, N lines on D days). Which of the two counts isn't settled. Most of those places, P of 100 of the others, were a stronger spot on a long band of wind change and no swirl of their own; with that accounted for the odds are Q. Among swirls of their own only, N sets, it was R (from S to T), so whether this holds for real swirls is open.
> It doesn't help to pick the right one: the strongest was the one in A of 100 lines, and in the other 100 minus A it was NOT. With both signs added it's B.
> **This holds for a small part only:** about 1 in 8 of the tornadoes in lines 15 to 100 km from a radar (280 of 2,373 on the open days). The others had no clear swirl ten minutes before (766), came from a swirl that already had a tornado (755), had no other swirl to compare with (347), or dropped out by eye or by the check. Nothing is said about them, or about anything farther than 100 km.
> **No swirl is harmless.** Swirls that stayed low, with little rain, made tornadoes too, and many tornadoes in lines had no swirl to see ten minutes before. In a warning, take shelter, whatever the radar picture shows.

It says "goes together with", never "causes". It doesn't go into the app as a hint about any storm on the map.

## What goes on the website if it's no yes (fixed before opening, changes no rule)
- **UNDECIDED, but seen again:** "Not proven: height and rain core, taken together, were again somewhat higher at the tornado's swirl, but not clearly enough for our own rules, and it doesn't help to pick the right one. No swirl is harmless."
- **UNDECIDED:** "We couldn't tell." The odds come only further down, with their range.
- **NO:** "Height and rain core, taken together, don't tell the tornado's swirl apart in any way that matters, beyond its strength (odds below 1.35). No swirl is harmless."

## What the fresh reader changed (first version: commit e0ed416)
Condition 9 and reading every swirl; "taken together" instead of "higher and heavier rain"; `closed.sh` stops at any error, prints no single sign before the reading, and the verdict reads the readings itself; one kind of range decides and is printed; years, hidden tornadoes and missing values are shown; the other side of "strength alone"; 2013 to 2015. The bar of 1.15 and the people limit stayed.

The fresh reader said OPEN to dc368f4 on 2026-12-24, asking only for the sentence about swirls of their own in the yes, and for shown numbers from 40 sets on.
