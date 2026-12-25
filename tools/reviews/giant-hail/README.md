# Giant hail: can storm strength alone pass the final rules?

Made for the fresh reading of `research/giant-hail/PLAN.md` (branch question-giant-hail, commit dbb6c7a1), before its closed days were opened. Made-up storms only.

One hidden strength drives the hail, NOAA's hail size (MESH), the spread at the top and the pair; each has its own error. The pair knows nothing else. 200 sets with 3 small storms, 610 fake sets, 300 rounds a line, the numbers alone set roughly like the open days' (MESH 2.9, spread 2.1, pair 2.4 there). `null2.py`, rules 1 to 3; "link": how closely MESH follows strength (1: exactly).

| The fake event is | link | pair beside the tools | fake | passes rules 1 and 2 | passes 1 to 3 |
|---|---|---|---|---|---|
| highest MESH at T, which follows the earlier MESH | 0.9 | 1.33 | 1.01 | 65 of 100 | 39 |
| | 0.8 | 1.42 | 1.00 | 87 | 69 |
| | 0.7 | 1.55 | 1.02 | 99 | 90 |
| the largest report among small storms | 0.9 | 1.33 | 1.33 | 65 | 3 |
| | 0.8 | 1.42 | 1.42 | 87 | 3 |
| | 0.7 | 1.55 | 1.53 | 99 | 5 |

The last three lines are too kind: they let reports of 1 to 1.5 inches follow strength as closely as 2 inches do.

Run: `python null2.py <folder with giant-hail's clogit.py> <this folder>`.
