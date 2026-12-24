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
