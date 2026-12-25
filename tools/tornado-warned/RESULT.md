# Results

## The simple opponent: growth of the couplet (counted 2026-12-25 10:46 UTC, `growth.txt`)
**Not passed, so it is closed** (rule in PLAN.md, pushed at 10:14 UTC). Of 100 pairs at the same line and distance, the place with a tornado to come had grown more in **51.6** (99% range 49.0 to 54.5); the line itself wins 47.4 [43.3 to 51.8] there. The difference is +4.2 [-0.7 to 9.1], and most of it is the line lying below 50, not the opponent lying above.

| 99% ranges | tornadoes | growth | more than the line |
|---|---|---|---|
| all, line from 0.25 | 293 | 51.6 [49.0 to 54.5] | +4.2 [-0.7 to 9.1] |
| without the three biggest days | 210 | 51.4 [48.1 to 55.3] | +5.3 [-0.7 to 11.0] |
| warned places alone | 229 | 52.8 [49.7 to 56.3] | +3.7 [-1.4 to 9.9] |
| unwarned places alone | 99 | 50.2 [43.3 to 58.5] | +5.4 [-3.1 to 16.2] |

On the 48 storms where it was thought of it had been 70. 9,596 of 9,956 rows could be measured.

## The network on left-out learning days (2026-12-25 13:37 UTC, no tornado looked at)
In how many of 100 pairs, at the same range of path 1's chance, does the moment with a warning get the higher number?

| | all | before the warning was out | while it was out |
|---|---|---|---|
| **network** | **74.7** | 74.3 | 74.8 |
| control (scan times, pattern, distance only) | 62.0 | 61.1 | 62.3 |
| network in the control's lowest / middle / highest third | 74.0 / 75.3 / 74.5 | 73.2 / 75.6 / 73.9 | 74.3 / 75.1 / 74.7 |

The two hardly go together (order 0.10). **So the network guesses warnings clearly better than the control, from the storm and not from how the radar was run, and as well before the warning as after it.** The trap is there: scan times and pattern alone give 62.

`nets/`: the five networks and the control; kept passes 9, 7, 5, 10 and 8 of 15. `SHA256`: networks, scripts, and the gate's scores, made without the truth and not counted yet.
