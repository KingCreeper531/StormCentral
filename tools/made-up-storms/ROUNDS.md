# Made-up storms: the log

Rules: `RULES.md`. An experiment, not a warning.

## A storm made farther is like one that is farther (2026-12-25 06:29 UTC)
80 storms of the learning days, each seen at once by a radar 30 to 75 km away and by another 95 to 145 km away (`two-radars.txt`). Middle values:

| | near view | made far | really far | made minus real |
|---|---|---|---|---|
| strongest turning, lowest tilt (0.001/s) | 11.1 | 7.6 | 7.1 | +0.14 |
| strongest turning, second tilt | 11.7 | 7.1 | 6.9 | +0.54 |
| share of the square with echo | 0.94 | 0.85 | 0.83 | +0.01 |
| heavy rain, dBZ | 49.6 | 50.5 | 50.0 | +0.22 |

- **Passed.** 0.14 where near and far differ by 3.91: 4 of 100, a quarter was allowed. The number was counted while the rules were being written and seen only after that sentence was; but it was not pushed first, so take that on trust.
- **What it doesn't show:** storm by storm the two agree only loosely (rank correlation 0.37 at the lowest tilt, the near view itself 0.40). In part that is because the two radars look from different sides and up to 2 minutes apart. So the made storms are right as a crowd, not each by itself.
