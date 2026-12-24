# TVS with ProbTor, the rule that goes to the fresh days

Written 2026-12-24 02:08 UTC. The rule before it (RULES-TVS-PROBTOR-2.md) failed on the choice days, because it kept every TVS strong that had no ProbSevere storm near. On those days not one of 556 such marks was right. That idea comes from the choice days, so only the fresh days can show whether it holds. None of them has been opened: until now only the storm lists of the first three were downloaded, and none was read by a person.

## The rule
At the moment a TVS mark would first show, the newest ProbSevere file that was uploaded by then is looked at. The TVS is moved with its storm's motion from the radar scan to the time of the file. The mark is shown **weaker** if
- no storm outlined in the file lies within 10 km of it, or
- the highest ProbTor of the storms within 10 km is 0%.

It stays **as strong as today** if
- the file's time is more than 10 minutes ago, or there is no file, or it can't be read, or it holds no storm at all,
- a tornado warning is in effect at the TVS's place,
- or the TVS is outside the 48 states, where ProbSevere doesn't look (not tested here).

Nothing is left to choose: 1% as the threshold is what the choice days gave, for both ways of treating "no storm near".

## Days, counting and limits
Exactly as in RULES-TVS-PROBTOR-2.md, with the days drawn there (`tvs-rule-days.json`): 100 random days and 800 random tornadoes of 2021 and 2022, and as a check without a limit the free days since ProbSevere 3.0.

1. At most 5 of 100 right marks weakened on the 100 random days.
2. At most 5 of 100 at the 800 tornadoes, with the upper end of the 90% range at 7 or less.
3. On the random days at least a third of the wrong marks weakened, and right out of 100 of the strong ones higher than before, with the range of the difference above zero.

It holds only if all three do.
