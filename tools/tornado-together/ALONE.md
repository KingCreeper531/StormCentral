# May one path speak alone when it is sure?

A candidate for a version 3 and nothing more. Written 2026-12-25, 10:01 UTC, before anything is counted by it, and read by the keeper of the proof before the count. It changes nothing about version 2 (`VERSION-2.md`) and opens no new day.

**Where the idea comes from, and what follows from that.** WHERE-LOST.md showed on the 232 used days that the join waits until both paths agree: of 338 tornadoes that only one path had before touchdown it loses 164. There I also saw that both lists side by side have more tornadoes before touchdown than the join at the same 1,792 marks (471 to 425). So the idea was found on the very days it is now looked at on. **The halves below keep the setting honest, not the idea.** Whatever comes out is at most a lead.

## The aim
**Tornadoes with a right mark before touchdown,** at 2.7 marks a day (days weighted as among the free days, as in the join's own count). Right marks and wrong marks a day stand beside it: few marks are the condition.

## The rule
Every row of either path has up to three voices: the join's chance J, path 1's own chance A, path 2's own chance B. The score is the loudest of them, in log odds:

**score = max( J, A + a, B + b )**

One level for all of it, set so that there are 2.7 marks a day. A large negative a or b means that this path may speak alone only when it is very sure. Marks begin and hold by the common judge's rule, as for every list.
- **a and b** each from: never, -2, -1.5, -1, -0.5, 0, +0.5, +1. And J may be left out (then it is both lists side by side), if a and b aren't both "never". That makes 127 settings.
- **A third voice** gets the same form, C + c, with the same steps for c, a and b staying as chosen. If it comes, it is one more line in the table, by this same rule.
- The join (`line`), A and B are the ones already counted (`counted/`, cb45ded8). Nothing is learned anew.

## How it is chosen and looked at
- **Halves:** blocks of 14 days, `date.toordinal() // 14`, even and odd. A weather system lies in one block, except at an edge.
- On one half the setting with **the most tornadoes before touchdown** at 2.7 marks a day is taken, among those that keep at least 95 of 100 of the join's right marks there. If several are level, the one with the lowest a + b (the least speaking alone).
- It is looked at on the other half, with the level set there for 2.7 marks a day, for it and for the join. Then the halves change over. **The result is both looked-at halves together.** The best setting on all days is never quoted.
- J itself was learned in folds on these days. That holds for the join as well, so the comparison is fair, but it isn't a fresh one.

## What is told
For the join, the rule, path 1 and path 2 alone, and for official tornado warnings at the same tornadoes: before touchdown, 5, 10 and 15 minutes or more; EF2 and stronger; right marks; wrong marks a day. For the rule minus the join: 90%, 99% and 99.5% ranges (10,000 draws of blocks of 5 days), also without the three biggest days, and each half by itself. Beside it the common `gain.py` (days not weighted). The settings both halves chose: if they differ much, the setting isn't to be trusted.

**It is a lead for days of its own if** the 90% range of "before touchdown" lies above zero, the middle stays above zero without the three biggest days and in both halves, and right marks in all are at least 95 of 100 of the join's. Whether it gets such days is for the keeper to say. If not, it is dropped and not tried in another form on these days.

## Changed on the keeper's word (2026-12-25, 10:06 UTC, before any count)
- **a and b only from never, -1, 0, +1,** with J in or out: 31 settings instead of 127. On a half there are about 165 tornadoes before touchdown, and among 127 the choice would mostly pick noise.
- **Two lists run along that need no choice:** both side by side (J out, a = b = 0), and `either` from `join.py` (the higher of both chances, each first set right by itself; counted this morning). **If the chosen rule doesn't have more tornadoes before touchdown than both of them on the looked-at halves together, the simplest is the candidate: both side by side.** The bar for a lead then holds for that one.
- **Right of 100** is shown as well; a proof block asks for 25.
- **Double marks:** how many marks begin while another one still holds within 20 km (within 10 the judge allows none). Path 1 marks where the tornado usually is, path 2 at the rotation.
- **Whatever comes out is frozen at once:** setting, rule for the level, checksum. Whether it or the line gets the one count on the 307 days, the main session and the keeper decide before the reserve is read. Until then nothing about version 2 changes.

# What came out (2026-12-25, 10:10 UTC): not a lead
All numbers: `counted/alone.txt`. 232 used days, 1,743 tornadoes, both looked-at halves together, 2.7 marks a day.

| | right marks | right of 100 | wrong a day | **before touchdown** | 5 min or more | 10 | 15 | EF2+: before, 10 | begun within 20 km of another |
|---|---|---|---|---|---|---|---|---|---|
| **the join** | 544 | 44.1 | 1.50 | **332** | 243 | 181 | 127 | 82, 45 | 293 of 1,181 |
| path 1 alone | 512 | 41.6 | 1.57 | 283 | 205 | 146 | 100 | 77, 43 | 190 of 1,174 |
| path 2 alone | 457 | 37.5 | 1.69 | 330 | 241 | 183 | 123 | 80, 44 | 196 of 1,145 |
| both side by side | 550 | 45.2 | 1.48 | 342 | 247 | 188 | 132 | 92, 53 | 243 of 1,171 |
| `either` | 548 | 44.8 | 1.49 | 319 | 231 | 176 | 124 | 87, 47 | 337 of 1,171 |
| **the rule, chosen on the other half** | 539 | 44.1 | 1.51 | **318** | 232 | 181 | 128 | 82, 48 | 261 of 1,173 |
| first tornado warning, not held to a number | | | | 929 | 742 | 570 | 433 | 170, 124 | |

| Before touchdown, minus the join | all | 90% | 99% | without the three biggest days | even blocks | odd blocks |
|---|---|---|---|---|---|---|
| the rule | -14 | [-34 to +5] | [-47 to +15] | -17 | -14 | 0 |
| both side by side | +10 | [-20 to +43] | [-38 to +62] | +1 | -14 | +24 |
| `either` | -13 | [-44 to +20] | [-62 to +39] | -14 | -25 | +12 |

- **The two halves chose differently:** one took both paths side by side (a = b = -1 without the join is the same order as a = b = 0), the other took the plain join without anybody speaking alone. On their other halves that brought -14 and 0. So there is no setting to be trusted.
- **By the rule the candidate would be "both side by side",** as the simplest. It isn't a lead either: +10 with a range across zero, +1 without the three biggest days, and less than the join in the even blocks.
- **The hint from WHERE-LOST.md doesn't hold at few marks.** 45 more before touchdown were seen at 1,792 marks on these days, half as many again. At 2.7 a day it is 10. Whoever has room for only a few marks takes the surest places, and there both paths mostly agree anyway.
- **Double marks:** 25 of 100 marks of the join begin while another holds within 20 km; with both side by side 21, with the rule 22. So letting both speak doesn't make more of them.
- `gain.py`, days not weighted, both side by side against the join: see the last lines of `counted/alone.txt`.

**By the rule it is dropped** and not tried in another form on these days. Nothing is frozen, version 2 stays as it is. A third voice can still be put in by the same rule if it passes its gate, as one more line.
