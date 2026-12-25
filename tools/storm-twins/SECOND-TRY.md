# A second try: what it would look like

**Its first step was tried on 2026-12-25 and failed at gate 1: `FIRST-STEP-RESULT.md`. The rest wasn't started.**

This is the proposal, and every number marked "estimate" is one.

**The question stays:** two storms rotate equally; what was different before the one that made a tornado?

## What changes
| First try | Second try | Why |
|---|---|---|
| Storms from the radars' storm lists | Storms from the rotation itself, near the ground: the lowest scans of Level 2, or NOAA's merged rotation map (MRMS) | Half of the quiet "strongly rotating" storms had hardly any rotation near the ground |
| Rotation from one radar | From two radars where both are near enough, otherwise from more scans | The error was up to 0.57 SD after cleaning. Two independent views would bring it to about 0.40 (estimate) |
| All storms together | Storms of their own only with their like; squall lines as a separate question | 18 of 31 tornado storms but 13 of 69 quiet ones were storms of their own |
| Cleaning afterwards | Noise and false rotation are taken out before the outcome is known, by a rule checked on hidden pictures first, with two viewers | The rule made afterwards failed its check |

The four signs, the fake tornadoes, the closed days and the stop rules stay as they are.

**MRMS or Level 2?** The merged map is quick and already joins several radars, but its archive begins in October 2020, and those days are open. The closed days are from 2013 to October 2020, so they need Level 2. MRMS can only help to build the method.

## Three gates, each with a stop
1. **Hidden pictures.** 100 new ones, two viewers. False rotation at most 10 points apart. Otherwise stop.
2. **The error of the rotation,** with the same test on made-up data: at most 3 of 100 false finds. In the first try errors of 0.33 and 0.52 SD passed, 0.57 and 0.56 failed.
3. **The count.** Enough storms for the effect below. Otherwise stop, with the closed days still closed.

## How many storms, and what they could show
Calculated from the scatter of the first try's sets without squall lines on made-up data, 80% power in the strictest of four tests (estimate):

| Odds ratio per SD to be seen | Tornado storms, all measurable | If 6 of 10 storms are near enough |
|---|---|---|
| 2.0 | about 105 | about 255 |
| 1.7 | about 185 | about 435 |
| 1.5 | about 315 | about 745 |

Beating the fake tornadoes as well needs more. The 1,108 closed days would give about 74 storms of their own by the first try's way. Starting from the rotation itself should find more, because only 98 tornado storms for 2,630 tornadoes came through the lists. **How many more isn't known, and gate 3 has to show it on open days first.** Seeing an odds ratio of 2 needs at least half as many storms again as the first try's way would give, and three and a half times as many for signs that can only be measured near the radar. An odds ratio of 1.5 is most likely out of reach, even with all closed days.

## What it would take (estimate)
- **Reading:** the lowest scans of all radars near storms, about 5 to 10 minutes for a day on 4 cores. 200 open days for the gates: about 17 to 33 hours. The 1,108 closed days: about 4 to 8 days of computing.
- **Before the first gate:** a detector for rotation near the ground and its test, the largest piece of work.
- **Cheap first step:** gates 1 and 2 on 50 open days. That already shows whether the rest is worth it.

## What would speak against it
- If the groups are still unequal after gate 1, better data won't help. Then the honest answer is that storms which later make a tornado already differ half an hour before, and the question "what else?" can't be separated from "how strong?".
- Tornadoes nobody saw, and wrong times in the reports, stay in either way.
