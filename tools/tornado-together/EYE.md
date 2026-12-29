# A second, lower level: "keep an eye on this storm"

The rule for a count, written 2026-12-29, 16:42 UTC, before anything of it was counted. **It starts only when the keeper of the proof has said yes and named the days.** It is a count and nothing else: versions 1 and 2, their levels and the live program stay as they are, nothing is learned, chosen or tuned, and nothing goes into the app.

**The question:** if marks were also shown at lower levels, what would a person gain that the official warnings don't give already, and what would it cost? And does one of our marks inside an official tornado warning say anything about that warning?

**Brought to the keeper's conditions, 2026-12-29, 16:47 UTC, still before any count** (`../tornado-proof/THREE-TESTS.md`, part 3, branch tornado-look-test, 9fb268b6b; the two crossed). New: the three limits, the weights, when a warning is "there", the comparison with ProbTor. Where this rule and theirs differ, theirs holds. **The keeper said yes to this rule, with six points, at 16:45 UTC; they are in since 2026-12-29, 16:48 UTC.** The program is `eye.py`, tried on made-up tornadoes and warnings with known answers (`test_eye.py`).

## The keeper's three limits
It is worth going on **only if one of the low levels meets all three, for marks without a warning,** weighted to ordinary days:
1. at least 15 of 100 right, the low end of the 90% range at 10 or more
2. more right marks than ProbTor at the same number of marks without a warning, the 99% range above zero. ProbTor at listed storms decides, the stronger of its two ways; the other one is shown. Its threshold is moved in every draw until the numbers are equal. Only days whose ProbSevere files are there
3. at least 3 of 100 tornadoes that such a mark had before touchdown and no warning did

If several do, the one with the most tornadoes in point 3 is taken. Then the keeper counts that one level once on block 1's days. If none does, it ends here. It would never be called a tornado mark: it misses 25 of 100 right, and that rule isn't bent.

**What point 3 doesn't say:** a low level has the strong marks' tornadoes too. What the low level really adds stands in C, group 3, and is told beside it.

## Fixed, whatever comes out
- **A warning without our mark never says "quiet", "weak" or "less likely".** Not in the app, not in a note, not by leaving something out where another warning has it without a word about why.
- **The AI never reads warnings.** They meet only here in the count, and later at most on the screen.
- **Nothing of it is shown** before the live proof is counted and the owner has said yes.
- **These levels and no others.** If none is any good, that is the answer.

## Days
Asked for: the 232 used days (`counted/days.txt`), 1,743 tornadoes. The 307 days that are shut, the off-limits weeks and everything from 2026 on stay shut.
- The files of tornadoes and warnings hold whole years. The program drops everything that didn't begin in the hours of a named day (12 to 12 UTC) as soon as it is read, before any sum. Nothing about the rest is kept or printed.
- **At the edge to a day that isn't named** something would be missing. So no mark, warning or tornado counts that begins in the first 60 minutes after such an edge or the last 60 minutes before it (11 to 13 UTC). How many that are is said.
- **These days are used up.** Both paths were built with them in sight, version 2's line was learned on them (in folds), and many counts were made on them. Every number here is a hint and probably a little too good. It can't prove anything.

**Already known from these days** (`WHERE-LOST.md`, `ALONE.md`, `ROUNDS.md`), so not a surprise and not a finding: 53 of 100 tornadoes had an official warning before touchdown. At 2.7 marks a day the joined list has 19 of 100 before touchdown. 57 of 100 of the tornadoes that neither path found had no warning. About two thirds of the wrong marks that both paths share stood under a warning.

## Lists and levels
Each day by the model that hasn't learned from it. The tables as they were when version 2's levels were set, only their rows of the named days: version 1 SHA-256 d8104c96..., version 2 9e58a571... (in full at the end).

| | strong, only to compare with | low 1 | low 2 | low 3 |
|---|---|---|---|---|
| version 1 | 0.25 | 0.189 | 0.093 | 0.05 |
| version 2 | 0.279 | 0.214 | 0.10706 | 0.0658 |

- **0.093 and 0.05 come from results on these very days** (version 1, `where-lost.md`): 0.093 is the middle of the highest chances of the tornadoes it scored too low, 0.05 the middle chance 22 minutes before touchdown of those it found too late. So they, and version 2's partners of them, will look a little too good. That stands beside every number. 0.189 is version 1's own weaker level, set earlier.
- Version 2's last two were found as `levels.py` did it: as many marks as version 1 (4,581 and 7,920 on the 232 days, every day once). Only marks were counted, no tornado and no warning (`eye.py levels`, `eye-levels.json`).
- Marks begin, hold 30 minutes and move by the common judge (`../tornado-proof/judge.py`), each level by itself. Right: a tornado within 10 km, from 5 minutes before to 30 minutes after the mark begins.
- Tornadoes: Storm Events. Warnings: Iowa State's archive, tornado warnings only, the first outline, from the issue to the real end.

## A. Marks with and without a warning
For each level of both versions, the marks in two groups:
- **Under a warning:** the place where the mark begins lies inside a tornado warning that is in force at that moment or was in the 10 minutes before. This decides, for ProbTor's marks too.
- **Without one:** all others.

For each group:
1. marks a day
2. right of 100; beside it only those with a touchdown still to come
3. tornadoes with a right mark before touchdown
4. of those, how many had **no warning before touchdown**: no warning was issued before the touchdown that held the place of the touchdown and was in force then or in the 10 minutes before
5. for the marks without a warning: at how many of 100 a warning is issued within the next 30 minutes whose outline holds the mark's moved place at that moment, and after how many minutes in the middle; at how many a warning **or** a tornado comes, and at how many neither

**Two more lines for "without a warning":** a stricter one, only marks with no such warning within 10 km either; and a looser one, none in force at the moment the mark begins. A mark just outside the outline of its own storm's warning is no news to anybody.

## B. Warnings with and without our mark
Every official tornado warning. **With a mark:** at some minute while it is in force, the moved place of a mark that still holds lies inside the outline. The moment that counts is the first such minute, or the issue if the mark was there already.

**What happens:** a tornado touches down after that moment, within 30 minutes, inside the outline or within 10 km of it. A tornado that is on the ground already doesn't count; how many warnings had one is said.

**Two ways, both shown:**
- **The simple one, four boxes:** warnings with a mark from its moment, warnings without one from their issue; touchdown or none.
- **The fair one, and it decides.** The simple one compares unlike things: a warning that is in force for long has more time to get a mark, and its clock starts later. So each warning with a mark is laid beside all warnings that, the same number of minutes after their own issue, are still in force and have no mark yet. Both get the same 30 minutes from there. A warning that gets its mark later counts as "without" until then. The share without is the mean over the moments of the marks.

**Worth telling only if** in the fair way the share with a mark is at least **1.5 times** the share without **at the low end of the 90% range**, and the middle is still at least 1.5 without the three biggest days. **One test decides: version 2 at low 2.** The other five and the strong level are shown and decide nothing, because among six one can pass by luck. (Low 2 is the middle one; the keeper agreed.)

The numbers are told either way, with their ranges. If it isn't reached, nothing is concluded from them. If it is, that is a lead for days of its own and for the live proof. It goes nowhere into the app, and it is no verdict on the Weather Service.

## C. What a person with the app would gain
Of 100 tornadoes, each in the first place that fits, for each version and low level:
1. **an official warning** before touchdown (as in A, point 4)
2. no warning, but **a strong mark** before touchdown
3. neither, but **a low mark** before touchdown: this is what the low level adds
4. **nothing**

Group 3 also with 5 minutes or more to go, because a mark reaches a screen a little later than it is made. Beside it, by itself: tornadoes with a warning before touchdown where the low mark came before the warning and no strong mark did, and by how many minutes in the middle.

**The price beside it, always in the same table:** how many more marks a day a person would see (low marks that begin where no strong mark holds within 10 km), how many of 100 of them have no tornado, and **how many such marks without a tornado come with each tornado of group 3**.

Strong marks aren't in the app today either. So for a person of today groups 2 and 3 are both new, and both are shown.

No number says "enough" here. That is for the parent session and the owner, with the price beside it.

## For all three
- 90% ranges from 10,000 draws of blocks of 5 whole days, also without the three days with the most tornadoes. EF2 and stronger apart. Groups under 20 are named, not interpreted.
- **Weighted to ordinary days, and that decides** (`eye-weights.csv`, the keeper's `version-3-days/weights-232.csv`, made on December 25 for version 2's count); beside it every day counted once. The 232 days were partly picked because they were stormy, so without weights the shares are too good. No shut day is read for them.
- Before the result is told: a made-up list without any skill (the same marks, moved to another named day at the same hour) has to show no gain in the fair way of B, and the program is tested on made-up warnings and tornadoes whose boxes are known.
- ProbTor's rows of the 232 days are made by the proof's own `prepare.py`, without reading any tornado or warning.
- One count. If a mistake is found afterwards, both results stand here with the reason.

## Traps, known before
1. **Warnings and marks come from the same radar.** That a mark lies in a warning with a tornado can simply mean that both saw a strong storm. B shows whether a mark tells more than the warning alone, not that it caught something forecasters missed.
2. **Tornadoes are looked for where warnings were.** Weak ones without a warning are sometimes never found, so marks without a warning look worse than they are. Inside warnings, stronger storms are surveyed more, which makes B look better than it is.
3. **Times of touchdown are off by minutes** and are sometimes set with the warning in mind. Hence also "5 minutes or more".
4. **A warning may say more than its outline:** "radar indicated" or "confirmed", and severe thunderstorm warnings with "tornado possible". Those aren't in the count. Some of group 3 in C had at least such a hint.
5. **"A warning follows" is no proof of being right.** Many warnings have no tornado. It is shown beside the tornadoes, never added to the right marks.
6. **Lower levels include the higher ones.** A low level looks good through its strong marks. That is why C counts only what is added.
7. **"Would gain" is on paper.** Whether a person sees it, and does something sensible with it, isn't in any of these numbers.

## Checksums
- version 1: `d8104c9673709f9f102a62054c4f1dbb3e2302210aadd43f6b29ca410aa2ba50`
- version 2: `9e58a5715bba2254a75e905e5b844e72183f94d3aa4bf8bcab138e6cda71f3b5`

# The check without skill, 2026-12-29, 17:24 UTC, before the count
- **The marks moved to other days** (`eye.py noskill`): no mark was right, no limit was met. For B this check can't say anything: of 3,684 warnings only 1 to 3 held such a mark. By the letter it failed there, because 2 of 2 warnings with a mark at the deciding level had a touchdown ("12 times"). Groups under 20 aren't interpreted, but a check that can't tell is no check.
- **So another one was added** (`eye_random.py`): marks at random minutes inside the real warnings, about 1,000 warnings with one. Twenty times over, the fair way says 1.00 in the middle (0.89 to 1.15) and never reaches the bar; the simple way says 0.72. No mark of either version was read for it, and `eye.py` wasn't changed.
- ProbTor's rows are there for all 232 days, no file broken.

# What came out (2026-12-29, 17:25 UTC, one count, program 511516b26)
Everything: `counted/eye.txt`. 232 used days, 1,722 tornadoes in the hours that count, 238 of them EF2 and stronger. 21 tornadoes and 45 warnings lay at the edges and are left out. Weighted to ordinary days; 90% ranges in brackets.

**By the keeper's limits: yes for one level, version 2 at 0.214 (low 1). What this level adds to the strong marks is very little.**

## The three limits, marks without a warning
| | right of 100 | more than ProbTor at listed storms (99%) | tornadoes only such a mark had in time, of 100 | all three |
|---|---|---|---|---|
| version 1, 0.189 | **14.6** [11.7 to 17.6] | 7.5 [4.3 to 10.9] | 3.6 [2.6 to 4.6] | no |
| version 1, 0.093 * | **8** [7 to 10] | 3.4 [1.7 to 5.2] | 6.5 [5.2 to 8.0] | no |
| version 1, 0.05 * | **5** [5 to 6] | 1.9 [1.1 to 2.7] | 8.8 [7.3 to 10.3] | no |
| **version 2, 0.214** | 16.7 [13.9 to 19.5] | 9.2 [5.4 to 13.2] | 3.5 [2.6 to 4.6] | **yes** |
| version 2, 0.107 * | **10** [9 to 12] | 5.5 [3.3 to 7.2] | 7.5 [5.9 to 9.1] | no |
| version 2, 0.066 * | **7** [6 to 8] | 3.6 [2.6 to 4.6] | 11.5 [9.9 to 13.3] | no |
| to compare: version 2, strong | 20.4 [16.3 to 24.6] | 11.6 [5.0 to 19.2] | **2.9** [2.0 to 3.8] | no |

(*) 0.093 and 0.05 come from results on these very days and look a little too good.

Version 2 at 0.214 also passes without the three biggest days and with every day counted once. With every day counted once version 1 at 0.189 would pass too; the weighted numbers decide.

## What the level that passed is worth
- **Of its 3.5 tornadoes, 2.6 had a strong mark in time as well. The low level alone adds 1.0 [0.6 to 1.5] of 100:** 16 tornadoes on 232 days. (C counts 18, because it takes marks under a warning too.) The strong level misses the third limit by a hair, 2.9 instead of 3.
- **The price:** 2.5 more marks a day, 75 of 100 of them without a tornado, about 45 such marks for each tornado added. Of EF2 and stronger it adds 2.
- One level out of six passed, on days that were used many times, and its third number isn't safe: the range goes from 2.6 to 4.6.

## Of 100 tornadoes, what a person would get before touchdown
| | an official warning | no warning, a strong mark | neither, a low mark | nothing | more marks a day | such marks without a tornado for each one added |
|---|---|---|---|---|---|---|
| version 2, 0.214 | 53 | 4 | **1** [1 to 2] | 42 | 2.5 | 45 [31 to 70] |
| version 2, 0.107 * | 53 | 4 | **6** [5 to 7] | 38 | 8.4 | 31 [26 to 38] |
| version 2, 0.066 * | 53 | 4 | **10** [9 to 11] | 33 | 16.5 | 37 [32 to 45] |

The lower levels do add tornadoes, but 83 and 89 of 100 of their extra marks have none. That is what the first limit is for.

## A warning after our mark
Where version 2's mark at 0.214 stood without a warning, one followed within 30 minutes at 19 of 100 [15 to 22], after 7 minutes in the middle. At 27 of 100 a warning came or the mark was right. Most stay without either.

## Warnings with and without our mark (goes nowhere into the app)
| | warnings with a mark | touchdown in the next 30 min, with | without, at the same minute | times |
|---|---|---|---|---|
| **version 2, 0.107 (decides)** | 2,129 of 3,684 | 29 [26 to 31] | 17 [15 to 18] | **1.74** [1.60 to 1.93] |
| version 2, 0.214 | 1,535 | 31 [28 to 33] | 17 [15 to 19] | 1.81 [1.68 to 1.96] |
| version 2, strong | 1,280 | 33 [30 to 35] | 17 [15 to 19] | 1.92 [1.77 to 2.09] |

It reaches the bar of 1.5, also without the three biggest days (1.81 [1.64 to 2.01]). But:
- **17 of 100 warnings without our mark still had a touchdown** in the next 30 minutes. That alone forbids any sentence that such a warning is weaker.
- 71 of 100 with a mark had none.
- **Not told apart:** in some warnings a tornado was already on the ground, and where there was one, another is more likely. Our marks stand at such places too. So part of the 1.74 may be "a tornado is there already" and not foresight. At 550 of all 3,684 warnings one was on the ground at the issue.
- Stronger storms are surveyed more. It is no verdict on the Weather Service.

## Closed
**Idea closed on December 29, 2026, by the parent session: it passed its limits, but the gain is too small.** One tornado more of 100 for 2.5 more marks a day, about 45 of them without a tornado for each one gained, isn't worth a second sign on the map. No other level is tried.

**And a no on block 1.** The parent session needed no count there any more (17:26 UTC); the keeper's, by the rule, was written down at 17:30 UTC. Counted once, version 2 at 0.214 on block 1's 170 days, every day with the same weight, with `eye.py` (4822c0b3c) and again with code of their own, the same numbers (`../tornado-proof/THREE-TESTS.md`, part 3, branch tornado-look-test). Marks without a warning:

| | block 1 | limit | |
|---|---|---|---|
| right of 100 | 19 [15 to 24] | 15, low end 10 | met |
| more of 100 than ProbTor at listed storms | 9.9 [99%: 1.8 to 22.1] | above zero | met |
| of 100 tornadoes, only such a mark in time | **2.2** [1.2 to 3.3] | 3 | **missed** |

To the strong marks it adds 10 of 693 tornadoes. So on days on which nobody had chosen anything the level fails, at the limit that was unsafe here already (3.5 [2.6 to 4.6]).

**Open question, not before the live season ends on June 30, 2027:** do warnings with our mark inside have a touchdown still to come more often, when "already on the ground" is kept apart from "still to come"? Until then nothing is done with it.
