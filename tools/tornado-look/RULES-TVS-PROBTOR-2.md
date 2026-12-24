# ProbTor and the TVS marker, a real test on fresh days

Written 2026-12-24 02:00 UTC, before any count it asks for. The second look (RULES-TVS-PROBTOR.md) failed because many storms had no ProbSevere storm within 5 km. This rule is new, so it gets new days.

## The rule
A TVS mark is shown weaker only if all of this is true at the moment it would first show:
1. There is a ProbSevere file whose time is at most 10 minutes ago. The newest one that was uploaded by then counts.
2. At least one storm outlined in it lies within 10 km of the TVS (the outline, not its middle). The TVS is moved with its storm's motion from the radar scan to the time of the file.
3. The highest ProbTor among those storms is below the threshold.
4. No tornado warning is in effect at the TVS's place.

Otherwise it stays as strong as today: a late or missing file, no outlined storm near, or a warning.

## Counting
TVS marks, truth and "right" as in `../tornado-proof` (`judge.py`): a mark holds 30 minutes, moves with its storm, and those within 10 km of each other are one. Version 1's storm list, so only TVS from the nearest radar within 150 km. ETVS (higher up) isn't tested.

## Threshold
On version 1's 72 choice days only: the highest one, from 1% to 100% in steps of 1, at which at most 5 of 100 of the right marks are shown weaker, and at most one. If less than a third of the wrong marks is weakened then, the answer is no and nothing is frozen.

## Fresh days
None of them in an earlier draw, among the choice days or in the closed time of `../tornado-proof`. Drawn with seed 20261226.
- **100 random days** of 2021 and 2022.
- **800 random tornadoes** of 2021 and 2022, outside the choice days. Those two years are the only ones left whose big days nobody drew before.
- **ProbSevere 3.0**, which replaced the old version on 2025-08-05 and is what an app would get today: all free days from 2025-08-06 to 2025-12-11 outside the earlier draws. They are few and quiet, so they are only a check: reported, without a limit.

## Limits, all of them
1. At most 5 of 100 right marks weakened on the 100 random days.
2. At most 5 of 100 at the 800 tornadoes, with the upper end of the 90% range at 7 or less.
3. On the random days at least a third of the wrong marks weakened, and right out of 100 of the strong ones higher than before, with the range of the difference above zero.

Ranges: blocks of 5 days drawn again, 2,000 times. Also reported: the same without moving the TVS to the time of the file.
