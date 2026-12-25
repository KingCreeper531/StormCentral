# A warned storm's path: is the time too late, is a town left out?

Counted 2026-12-25 by RULES-PATH.md, with the app's own functions of main at 1e40c0cb. 316 warnings (277 for severe thunderstorms, 36 for tornadoes, 3 for snow squalls) in effect at 77 of the 240 random moments of 2021 and 2022; 274 of them, at 72 moments, had towns near and enough pictures. Towns: all US places of 500 people and more. "There" means 45 dBZ over 4 square km within 5 km of the town. No tornado reports. Ranges are 90%, moments drawn again.

## The answer
**Yes to both. The times are right in the middle, but at about a third of the towns the storm is there 5 minutes or more before its time. And three of four towns in the warned area that the storm reaches aren't named on its path.**

## 1. The time (1,233 named towns, 138 warnings)
| Told | There already when the time was shown, of 100 reached | 5 minutes or more before the time | 10 or more | 9 of 10 come at most so many minutes before it |
|---|---|---|---|---|
| all | 19 [14 to 25] | 32 [24 to 41] | 19 [13 to 26] | 15 |
| 0 to 5 min | 54 | 10 | 0 | 5 |
| 6 to 15 min | 25 | 37 | 12 | 11 |
| 16 to 30 min | 10 | 35 | 25 | 19 |
| 31 to 60 min | 6 | 33 | 30 | 25 |

- The middle is 1 minute before the time: the path isn't wrong, it tells when the storm's *middle* is level with the town. Its strong rain, hail and wind reach out ahead of that, and other storms of the same warning come before it.
- **By the age of the motion line:** up to 5 minutes old, 9 of 10 at most 13 minutes early; 6 to 15 minutes old, 14; over 15, 20. The ranges are wide and overlap.
- **A place's own line** ("The storm arrives about 2:28 AM, by its motion in the warning"): there already at 29 of 100, 5 minutes or more too late at 25, 10 or more at 10.
- **Named and never reached:** 66 of 100 towns, but 3 in 10 of all named towns belong to one evening with flat storms. Of those inside the outline, with each warning counting the same, it is about 3 in 10.

## 2. Towns left out (2,498 towns inside an outline, 1,153 of them reached before the warning's end)
- **77 [69 to 82] of 100 reached towns weren't named.** Without those where the storm was there already, 63 [53 to 70].
- Why: behind the storm's point 525, beside the cone 325, later than the path goes 35. The warning's point is one spot in a storm that is often 20 km across, and the cone begins only 1.5 km wide on each side.
- **Not being named doesn't mean being safe:** about half of the unnamed towns in the outline are reached.

## What set B said to the proposals
| Chosen on A | A | B | |
|---|---|---|---|
| The time alone comes too late: 5 minutes or more, told 6 to 60 min, over 10 of 100 | 32 | 40 | **holds** |
| "From about" 15 minutes before the time, told 16 to 30 min: 90 of 100 not there earlier | 93 | 75 [60 to 88] | **fails** |
| the same, told 31 to 60 min | 92 | 69 [54 to 84] | **fails** |
| An unnamed town in the outline isn't safer than a named one | 60 against 46 | 43 against 37 | holds by towns. **Not settled:** with each warning the same it is the other way round, 55 against 72 and 56 against 70 |
| 8 km to each side and behind instead of 1.5: at least 15 more of 100 named | 57 against 21 | 61 against 26 | **holds** |
| and not more of them for nothing | 42 against 54 | 54 against 63 | **holds**; each warning the same: 31 against 28 and 30 |

## Proposal
1. **No "from about 2:20 AM".** No fixed step was early enough on both halves; even 20 minutes only reach 91 and 87 of 100 together. An early end that is wrong one time in four would be the same harm again.
2. **Under a warning the early end is now:** "It can be here any minute. The middle of the storm about 2:28 AM." That can't be too late, and the time says what it really is. The same for a place's own line and for the towns in the list. On the map the clock times along the line can stay, as they mark the storm's middle.
3. **A wider cone:** 8 km to each side at the storm, a fifth of the way added as today, and 8 km behind the point (`START_HALF_KM` in `storm-path.ts`, and `along < 0` in `townsInPath`). It names 59 instead of 23 of 100 reached towns. For the ones just beside or behind: "now", not a time.
4. **Beside the list, always:** "Everywhere in the warned area can be hit, not only these places." Even the widest cone tried (10 km, 0.4 of the way) leaves out 3 of 10.

## Not shown
- **Snow squalls:** 3 warnings, no 45 dBZ. Nothing is said about them. Tornado warnings are few (22 named towns, 11 warnings) and look no different; that isn't a proof.
- A storm in the warned area that isn't the warned one counts as well. For somebody there it is the same, but it isn't the path's fault.
- 45 dBZ within 5 km is strong rain near the town, not hail or wind measured in it. With 50 dBZ the times are a little less late (5 minutes or more at 27 of 100 instead of 32) and as many reached towns are left out (79 instead of 77).
- The app names only the towns that its map shows, so on a wide map more are left out than here.
- The words in 2 and 4 follow from the numbers, but whether people understand them wasn't tested.
