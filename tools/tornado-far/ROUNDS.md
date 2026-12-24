# The storms the nearest radar can't see well

Rules: `../tornado-proof/RULES.md`. Closed days (`../tornado-ai/closed-days.txt`), the off-limits spans, everything from 2026 on and the 200 compare days are never opened here. Ranges are 90%, over blocks of 5 days.

## First gate: counting only (written before counting)
Three kinds of extra look:
- **A. a second weather radar** within 100 or 130 km of the storm, working at that time;
- **B. an airport radar** (TDWR) within 60 or 90 km, with files of its lowest tilt (TV0) in that half hour;
- **C. a fresher low scan** of the radar already used: one of its extra lowest scans (SAILS), or simply the lowest tilt before the second one is through.

Counted for every tornado on open days with a place and a time in Storm Events, by how far the nearest weather radar is, and for the ones path 1 missed as far as its list of them can be had. For C: at every minute of the 30 before touchdown, how old is the look path 1 would have had (start of the volume, both tilts, 15 seconds, 40 seconds to calculate), and how old the newest low scan that could have been read by then?

**The most an extra look can bring** is the number of missed tornadoes that have one at all, at a storm that is in the tables. That is a hard upper end: it takes for granted that every such look would show the tornado, and that no mark is wasted. Beside it stands a sober one: that those tornadoes would be found as often as the well-seen ones of the same count are.

An extra look that could bring less than 5 of 100 tornadoes at the most is not followed further.

### What the lists say (2026-12-24)
4,356 tornadoes on 1,232 open days (`count.py`, `count_show.py`), of 100:

| nearest weather radar | tornadoes | second radar within 100 / 130 / 150 km | airport radar within 60 / 90 km | newest low scan 2 minutes or more younger than the newest whole look, at touchdown |
|---|---|---|---|---|
| all | 4,356 | 4 / 21 / 39 | 12 / 21 | 49 |
| within 60 km | 1,508 | 6 / 21 / 37 | 22 / 32 | 50 |
| 60 to 100 km | 1,452 | 7 / 29 / 48 | 10 / 20 | 49 |
| over 100 km | 1,396 | 0 / 12 / 32 | 4 / 10 | 49 |

A storm farther than 100 km from the nearest radar has no second one within 100 km, by definition. So **neither a second radar nor an airport radar can do much for the far ones.** Airport radars mostly stand where a weather radar is near already; in 12 of 100 they are the nearer one.

In the half hour before touchdown the newest look is 5.1 minutes old in the middle if one waits for both tilts and their guides, and 2.8 with every low scan.

**On path 1's 140 newer days** (`missed.py`: 768 tornadoes, 163 found at 2.7 marks a day, 605 missed, 331 of them at a storm in its tables), the most that each could bring, in tornadoes of 768:

| | hard upper end | sober: found as often as others in the tables (163 of 494) |
|---|---|---|
| C, low scan younger by 2 minutes or more | 174 (23 of 100) | 57 (7) |
| A, second radar within 130 km (within 100 km: 20) | 92 (12 of 100) | 30 (4) |
| B, airport radar within 90 km (within 60 km: 46) | 70 (9 of 100) | 23 (3) |
| any of them | 241 (31 of 100) | 80 (10) |

The upper ends overlap. 60 more missed tornadoes had an airport radar within 90 km, but no storm in the tables.

**Early marks.** 13 of path 1's 159 right marks at 2.7 a day come before a warning or without one. Had each of them come 2.3 minutes earlier, it would be 43 of 159 (27 of 100), and hardly more with 4 or 6 minutes. So many warnings go out in the few minutes before our mark. That is what C could be worth, and more than the found tornadoes say. It is an upper end too: a younger scan doesn't always show it already.

**Order: C, then A, then B.** None is under the bound of 5 of 100 at the hard end. The Level III store has the unfolded velocity of every lowest scan (N0G; TV0 at airports), 0.1 to 0.3 MB each and there 25 to 50 seconds after the scan's start on usual days, so all three can be read with one small program and without Level II.

## Second gate: rules (written before a scan was read)
**Days.** 60 of path 1's 140 newer days, drawn by `draw.py`. The other 80 stay unread until the ideas and settings are fixed.

**What is read.** For each storm of path 1's table with a first chance of 0.01 or more (the network's bound): the velocity of the lowest scan within 7 km of the storm's place, moved back to the scan's start from the first row that could know the scan. Rotation as in path 1's `turn.py`: turning, rotation speed (m/s), largest jump between beams; and the same for the wrong direction, as a check for noise. A file counts from its upload; the row's own 40 seconds are the calculation. Newest value at most 12 minutes old, and the highest and the mean of the last half hour.

**Ideas, at most six:**
1. every low scan of the nearest radar (C);
2. the next two radars within 150 km (A);
3. airport radars within 90 km (B);
4. to 6. open, written down here before use.

**A gain at this gate:** a regression on path 1's second chance and the new columns, learned in its folds, gives the held-out days a better likelihood than the same regression on the second chance alone, with the whole range above zero, also without the biggest day. Idea 2 and 3 are counted on the storms that have such a look, and on top of idea 1. Also shown: among rows of the same chance (20 steps), how often a right one has the higher value than a wrong one (0.5 is chance), for all right rows and only those whose tornado hasn't begun.

**A gain at the end:** on all 140 days, and on the 80 unread ones alone, at 2.7 marks a day: more right marks, or more early right marks, with the whole range above zero, and not fewer of the other kind. Shown at 0.7, 1.4, 2.7, 5 and 8 a day, for all storms and for those over 100 km from the radar.

### Ideas 1 to 3 on the 60 days (`low.py`, `join.py`, `gate.py`)
42,714 scans, none unreadable, 6.8 GB, 0.12 s of a processor core each with the download. Looked at in pictures first (`picture.py`): on 2024-05-25 the airport radar 43 km away shows a couplet far more sharply than the weather radar at 107 km; on both nights parts of the airport radars' picture are range folded, up to right beside the storm's hook. `test_sweep.py`: an artificial vortex of 25 m/s reads 16 to 23 m/s at 30 to 120 km, and 7 to 10 when it turns the wrong way.

| | rows | likelihood per 100 right rows | without the biggest day | same chance: right row has the higher rotation speed | not begun yet | wrong direction (noise check) |
|---|---|---|---|---|---|---|
| 1. every low scan, nearest radar | 52,395 | +5.7 (1.5 to 12.7) | +10.4 (5.9 to 13.8) | 0.630 (0.599 to 0.683) | 0.586 (0.554 to 0.635) | 0.541 |
| 2. second radar within 150 km, on top of 1 | 22,284 | +1.5 (-3.2 to 10.9) | +7.1 (0.5 to 14.0) | 0.647 (0.614 to 0.696) | 0.654 (0.596 to 0.692) | 0.493 |
| 2. only within 130 km | 11,583 | -1.8 (-7.9 to 2.6) | -2.8 (-10.0 to 3.6) | 0.641 (0.596 to 0.689) | 0.625 (0.558 to 0.683) | 0.522 |
| 3. airport radar within 90 km, on top of 1 | 9,211 | -27.5 (-35.5 to -16.3) | -27.3 (-38.5 to -10.5) | 0.661 (0.605 to 0.719) | 0.637 (0.559 to 0.660) | 0.583 |
| 3. only within 60 km | 4,347 | -65.4 (-77.7 to -35.4) | -61.7 (-84.7 to -6.2) | 0.730 (0.676 to 0.811) | 0.640 (0.593 to 0.768) | 0.672 |

**By the rule: idea 1 passes, 2 and 3 don't.** But the two measures say different things about 2 and 3. At the same chance a second radar and an airport radar do tell right from wrong, also before the tornado begins. The regressions of their own fail because each learns up to 13 weights from the few storms that have such a look, and is too sure of itself on others. At airports the wrong direction also stands out (0.58 and 0.67): part of what they show is simply wild wind or noise.

**Idea 4 (written before its result): all radars in one measure.** No weights of their own for each kind of radar. For each row the mean and the highest of the newest rotation speeds of all radars that see the storm (nearest, second, third, airport), and the same of their half-hour highest ones; where only the nearest sees it, these are its own values. Learned on all rows, beside path 1's second chance and idea 1's rotation speed (newest, half-hour highest) and wrong direction. A gain: against the same regression without the four, a likelihood with the whole range above zero on the rows with at least one other radar, also without the biggest day.

**Idea 5 (written before its result): the network looks at the next radar.** The TorNet network at the same storms in the volumes of the second-nearest working weather radar within 150 km, read as path 1 reads the nearest one's (newest value, half-hour highest, mean). Days of 2023 and later: it hasn't seen them. A gain: as for idea 4, on the rows with such a look, on top of idea 1. If both pass, they are counted together, and that is no new idea.

**Idea 4's answer: it passes this gate.** Likelihood per 100 right rows over idea 1, rows with at least one other radar: +6.4 (3.8 to 8.6), without the biggest day +6.1 (2.7 to 9.6); with the nearest radar over 100 km away +6.5 (3.2 to 11.0), without the biggest day +6.9 (1.7 to 14.4); only storms whose tornado hasn't begun +6.9 (-0.9 to 12.7), so not clear there; only rows with an airport radar +3.3 (-4.3 to 11.0), not clear. Over path 1, all rows with a look: +8.6 (4.1 to 15.9).

**In marks that is little.** On these 60 days at 2.7 a day 80 right marks to path 1's 76 (+4, -4 to 13), 6 early ones to 3, far ones 27 to 24. A better likelihood isn't yet a better list of marks.

### The bar from here on (2026-12-24, before ideas 5 and 6 have an answer)
The keeper's `GAIN.md` replaces this log's rule for the end: **the one number is right marks at 2.7 marks a day, on all of path 1's 140 newer days,** learned and judged in its folds. A gain: the 99% range of the difference (10,000 draws of blocks of 5 days) above zero, and still above zero in the middle without the three biggest days. Shown beside it, deciding nothing: the 80 days not looked at before, early right marks, far storms, other numbers of marks. The second gate stays what it was, a sieve at 90%. "Far" is decided by the storm's place in the table at that moment.

**What people steer.** Forecasters switch the extra low scans on. How many there are, or that there are any, is never an input. The last count is also made with the scans at the start of each volume only.

### Can the network live on small files? No
`small.py`: its whole input for two tilts can be had as Level III (1.2 MB instead of 5.6), only spectrum width is missing. On the same volumes as Level II, without looking at any tornado: the map's middle agrees with 0.71 to 0.79 (correlation) with a fixed width of 2 to 3 m/s, 0.81 at best with a width guessed from the velocity around each gate, 0.04 without any. Too far off. So the network keeps reading Level II.

**Idea 6 (written before its result): the network on the extra low scans of the nearest radar.** Between two volumes the lowest tilt comes from the newest extra scan, cut out of the same Level II file; the second tilt is that volume's, taken where the storm was then. Same decoder, same guides (the Level III velocity of that very scan). A look counts from the last of its files and its last ray plus 15 seconds. The newest look of either kind counts at each row: value, half-hour highest and mean. A gain at the gate: over ideas 1 and 4 (and 5, if it passes), likelihood with the whole 90% range above zero on the rows whose newest look is an extra one, also without the biggest day.

### Trying to break ideas 1 and 4 (`break.py`, the 60 days, likelihood per 100 right rows over path 1)
| | idea 1 | idea 4 | idea 4, not begun |
|---|---|---|---|
| as it is | +5.0 (0.3 to 12.4) | +8.6 (4.1 to 15.9) | +11.0 (5.6 to 17.4) |
| only the scans that begin a volume | +2.8 (-0.2 to 7.6) | +5.7 (2.2 to 11.6) | +5.8 (0.7 to 10.7) |
| every scan known 3 minutes later | +0.5 (-1.6 to 3.9) | +2.0 (-0.5 to 6.4) | +3.3 (-0.7 to 8.9) |
| values of another storm of the same hour and distance | -0.4 (-2.1 to 0.4) | -3.1 (-5.4 to -1.1) | -0.4 (-2.7 to 2.6) |

What they add belongs to the storm, not to the kind of day, and it is mostly **youth**: three minutes later nearly all of it is gone.

**A bound for idea 6, set before its first result:** extra scans are looked at only for storms with a second chance of 0.03 or more at that moment (a mark needs 0.41 at 2.7 a day and 0.16 at 8). That is a third of the rows, and what a live version would do as well.

### Changed before the final count (2026-12-24 19:21 UTC)
Ideas 5 and 6 have no answer yet, and none of the 80 other days has been read.
- **The 60 days that chose the ideas don't decide.** The one number is right marks at 2.7 a day on days not looked at here: the 80, and path 1's further newer days when its network has seen them. The bar stays: 99% range above zero, and above zero without the three biggest days. The 80 alone are probably too few for that; what they give at 90% is a lead. All 140 are only shown.
- **Places.** The keeper measured that storms of the radars' list lie about 5 km ahead of their tornado and 3.7 km to its left (`at_tornado` in the judge's version 4). Path 1's score and the new ones are always judged at the same places, so a gain here can't come from the place. The marks are counted both ways, at the table's places and at the moved ones; **the moved ones decide,** as that is the judge now.
- **Not tried here:** the rotation is read within 7 km of the table's place, so that the real one often lies at the edge. Reading around the moved place would be an idea of its own, beyond the six allowed.
- The time "19:25 UTC" that stood over the bar above was wrong: it was committed at 19:13.

### Does the listed place lie elsewhere for far storms? (2026-12-24 19:25 UTC)
`offset.py`, path 1's 663 older days, 1,291 tornadoes on the ground, one vote each: the nearest storm of the table within 20 km. A measurement, not an idea. Middle values in km, 90%:

| storm's distance to its radar | tornadoes | behind | to the right | distance as listed | after moving 5 behind and 3.7 right |
|---|---|---|---|---|---|
| under 40 km | 237 | 5.0 (3.5 to 6.3) | 2.4 (1.5 to 3.3) | 9.6 | 7.8 |
| 40 to 70 | 318 | 4.5 (4.0 to 5.3) | 2.9 (2.1 to 3.4) | 8.4 | 6.2 |
| 70 to 100 | 350 | 4.1 (3.1 to 5.0) | 3.4 (2.7 to 3.8) | 8.4 | 6.3 |
| 100 to 125 | 221 | 3.7 (2.8 to 4.7) | 3.4 (3.1 to 3.8) | 8.3 | 6.1 |
| over 125 | 165 | 3.6 (2.6 to 4.3) | 3.4 (2.7 to 4.0) | 7.8 | 5.9 |

**No other place is needed for far storms:** the same move helps at every distance, about 2 km in the middle. Perhaps a little less behind when far, but the ranges overlap. The values are a bit smaller than the keeper's (5 and 3.7) because storms up to 20 km away count here, so more wrong pairs do too, and the table's places are moved on in time.

### Idea 5, the network on the second radar: dropped (2026-12-24 19:31 UTC)
1,796 volumes (6 couldn't be read), only storms with a second chance of 0.03 or more. Likelihood per 100 right rows over idea 1, on the 13,019 rows with such a look: **+2.0 (-11.6 to 7.7),** without the biggest day -2.6 (-18.3 to 8.0); storms whose tornado hasn't begun -25.9 (-66.0 to -11.7); nearest radar over 100 km +5.7 (-18.6 to 13.6). It doesn't pass, and ahead of the tornado it makes the chance worse. Together with idea 4 it is no better than idea 4 alone (+7.2 to +8.6 over path 1). A second radar is worth its measured rotation, not a second run of the network. It isn't looked at on the 80 days.

### Idea 6, the network on the extra low scans: dropped (2026-12-24 20:00 UTC)
4,777 scans, 141 of them unreadable (3 of 100). Over ideas 1 and 4, on the 16,594 rows whose newest look is an extra one: **0.0 (-3.0 to 8.0)** per 100 right rows, without the biggest day +3.4 (-2.1 to 10.6), not begun +1.2 (-4.8 to 9.3). It doesn't pass.

It isn't a broken input: on rows with both, its values rank as path 1's do (0.72; path 1 against itself three rows earlier 0.61), at 2.5 minutes of age against 5.8. At the same chance it does tell a little more than path 1's older look (0.589 to 0.536). But the plain rotation speed of the same scans tells more (0.622), and the network adds nothing to it.

**All six ideas are used up. What goes on is idea 4 (with idea 1 in it),** columns ONE + ALL in `together.py`, a regression with 8 numbers.

### The one test (written and committed before the 80 days are looked at)
`final.py`: learned in path 1's folds on all 140 days, 3 days clear, counted on the 80 days of `other-days.txt`. **The number: right marks at 2.7 a day, at the judge's moved places (5 km behind, 3.7 right), against path 1's second chance at the same places.** Gain: 99% range above zero (10,000 draws) and above zero without the three biggest days. Above zero at 90% only: a lead, to be tried once more unchanged on path 1's further days. Beside it, deciding nothing: other numbers of marks, early marks, far storms, the table's own places, all 140 days, only the scans that begin a volume, and a second draw (learned from a random draw of days with putting back).

### The one test: no gain (2026-12-24 20:02 UTC, `final.py`)
57,144 more scans, none unreadable. 80 days, 393 tornadoes. **At 2.7 marks a day idea 4 has 95 right marks, path 1 has 92: +3, 90% -3 to 10, 99% -6 to 15, without the three biggest days +1.** Not a gain, and not a lead either. Right / early / right at storms over 100 km from the radar:

| marks a day | path 1 | idea 4 | right, 90% | early, 90% | far, 90% |
|---|---|---|---|---|---|
| 0.7 | 37 / 1 / 5 | 34 / 2 / 7 | -3 (-10 to 4) | +1 (0 to 3) | +2 (0 to 5) |
| 1.4 | 61 / 3 / 11 | 60 / 2 / 11 | -1 (-5 to 2) | -1 (-3 to 0) | 0 |
| **2.7** | 92 / 9 / 16 | 95 / 7 / 19 | +3 (-3 to 10) | -2 (-5 to 1) | +3 (-2 to 9) |
| 5 | 126 / 27 / 24 | 124 / 26 / 24 | -2 (-15 to 8) | -1 (-10 to 7) | 0 (-5 to 5) |
| 8 | 146 / 31 / 30 | 155 / 41 / 37 | +9 (-2 to 22) | +10 (3 to 18) | +7 (0 to 16) |

- **Early marks** aren't better where it counts: 7 of 95 right ones at 2.7 a day, path 1 has 9 of 92. The goal is a quarter.
- At 8 a day there are more early marks (99% 0 to 25). That number of marks wasn't named beforehand, and on all 140 days nothing is left of it (56 to 56). Not to be used.
- At the table's own places +6 (-2 to 15) at 2.7 a day. On all 140 days, moved places: +2 (-6 to 11) at 2.7, and fewer right marks at 5 and 8 a day (-17, -31 to -5; -13, -27 to -1). The second draw: +1 (-4 to 7). Only the scans that begin a volume: -1 (-8 to 7). Idea 1 alone: +4 (-3 to 12).
- **What repeats and what doesn't,** likelihood per 100 right rows on the 80 days alone: idea 1 over path 1 +7.6 (2.2 to 10.3), as on the 60. Idea 4 over idea 1 -0.2 (-1.8 to 2.8): the other radars' part doesn't repeat. With an airport radar -4.8 (-9.0 to 1.1); nearest radar over 100 km +4.8 (-1.9 to 14.0), open.

**So:** a younger look at the lowest scan makes the chance of a storm more honest from minute to minute, on both sets of days. It doesn't bring other storms over the level, nor bring them there before the forecaster's warning. The counting gate's upper end (43 early marks of 159 instead of 13) took for granted that a mark comes earlier by as much as the scan does. It doesn't: the young scan mostly doesn't show it yet.

Few people live far from radars, so tornadoes may be missing from the records there. That is the same for path 1 and the new columns.

### What a live version would cost
Only small files: 0.17 MB a scan. Reading one takes 0.02 s of a processor core here, a storm in it 0.001 s; 260 MB of memory with the libraries. Busiest hour of a middle day 75 scans (13 MB, 2 s of a core), of the worst day 547 scans and 3,281 storm readings (90 MB, 15 s). The file lists have to be asked for as well, one a radar and minute. That fits a server with 2 cores and 3.7 GB easily. The network on every extra scan (idea 6) would have been about 2 s of a core and 10 MB each, and it isn't needed.

### Left for others
- Reading the rotation 5 km behind and 3.7 km right of the listed place, where the tornado usually is. Here it was read within 7 km of the listed place, so the real one often lies at the edge. The most likely reason why so little came out, and not tried: the six ideas are used up.
