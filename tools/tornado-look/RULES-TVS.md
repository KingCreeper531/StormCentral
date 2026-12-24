# Second question: can the network make the TVS marker more honest?

Written 2026-12-24 00:01 UTC, before the counts it asks for were made. It is separate from the first question (RULES.md) and changes nothing there.

**When this was added.** The first question was frozen at 23:42 UTC on 2026-12-23 and the proof began at 23:45. This question was asked at 23:43 but only read at 23:48. By then 651 radar volumes of early 2023 had been through the network, and more followed while this was written. No person and no script had read or counted any of those scores.

**What it is.** The app's TVS marker is right in 2.5 of 100 cases. A TVS mark with a low network score would be shown weaker or left out.

## Rules
- TVS marks, storms, truth and times as in RULES.md.
- **The network's score at a mark:** the newest score of that storm that is ready half a minute after the TVS mark begins (the marker waits for the calculation), at most 12 minutes old. That is the same scan's score when the files came on time.
- **Without such a score** the mark stays as it is.
- **Under a tornado warning** the mark always stays as it is: a warning in effect at that moment whose polygon holds the storm's place.
- All others are "lowered" when the score is below the threshold.
- **Lost:** a right mark that is lowered. A tornado is lost when no right TVS mark of it is left.

## Choosing, on the 72 choice days only
- The highest threshold at which at most 5 of 100 of the right marks are lost, and at most one. Tried: 0.001 to 0.020 in steps of 0.001, then the thresholds of the first question.
- **Useful** means that at least a third of the wrong marks are lowered. If it's less, nothing is frozen and the answer is no.
- Threshold and hash go into `frozen-tvs.json` and `frozen-tvs.sha256`, pushed before any proof score is read.

## Verdict on the proof days
It holds only if all of these do:
1. On the 60 random days at most 5 of 100 of the right marks are lost.
2. The same for the right TVS marks at the 800 drawn tornadoes (more right marks, so the better test of this).
3. At least a third of the wrong marks of the random days are lowered, and right out of 100 rises with the 90% range of the difference above zero.

Reported with it: marks a day and right out of 100 before and after with ranges, and the lost marks and their tornadoes by strength.
