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

## The gate: NOT PASSED (one count, 2026-12-25 13:41 UTC, `count.txt`). Try 10 of 10, closed
Of 100 pairs at the same line and distance, the place with a tornado to come has the higher number (99% ranges):

| | network | line | network A | growth | control |
|---|---|---|---|---|---|
| **all, line from 0.25** (293 tornadoes, 64 days) | **50.4 [45.7 to 56.6]** | 47.5 | 55.6 | 51.7 | 54.9 |
| without the three biggest days (210) | 51.5 [46.0 to 57.4] | 46.2 | 55.9 | 51.4 | 53.5 |
| warned places alone (229) | 50.8 [45.0 to 58.7] | 49.4 | 57.1 | 53.0 | 51.9 |
| unwarned places alone (99) | 47.6 [39.7 to 55.5] | 44.7 | 53.2 | 50.2 | 58.3 |
| pairs in the same third of the control | 49.9 [45.3 to 56.3] | 48.1 | 56.4 | 52.5 | 51.0 |

Against the line +2.9 [-3.8 to 10.2]; against A -5.2 [-10.2 to 1.5]; against growth -1.3 [-6.8 to 5.4]. Five of seven conditions missed. Its middle value is a coin.

**It isn't that the network broke on newer days** (looked at afterwards): in the same rows it still tells warned from unwarned places at the same line, 58.6 [54.0 to 62.4]. So it brought over part of what makes a warning likely; whether that is what forecasters see isn't shown. At the same chance of the two paths it says nothing more that shows about which place gets a tornado. The keeper counted `counted.parquet` again with code of its own: the same numbers.

**What this says.** What this small network learned from warnings adds nothing that shows, above all not among the warned. **What it doesn't say:** that forecasters know nothing more (a warning itself goes with 1.6 to 2.6 times as many tornadoes at the same chance, path 2), nor that scans hold nothing more. A true number up to about 55 could still hide in the range. And above a chance of 0.4 it was hardly taught: 36 no moments.

**Beside it, deciding nothing:** the old network A, which learned from tornadoes, has 55.6 [50.0 to 61.7] here. It was closed after its own count, where marks didn't get better (`tornado-ahead/SECOND.md`), and stays closed. The control has 54.9 [49.3 to 59.7]: how the radar is run says a little about where a tornado comes, but that is the forecaster again.

`counted.parquet`: every row with line, distance, truth, warned or not, and all scores.
