# Can a mark stand in a better place?

An experiment, not a warning. **Final, 2026-12-25, 03:35 UTC, agreed with the keeper and pushed before any scan was read for it.** Asked for by the parent session after `tornado-ahead` had sorted idea 6's wrong marks (WRONG-MARKS.md there): 19 of 179 stood at the wrong neighbor, 8 just outside 10 km, 4 were a little early.

**Question.** Idea 6's chance stays as it is. Does the rotation measured in the newest scan say better where its mark should stand, and how it should move?

## What is known already
- The step from the list's place to where the tornado usually is (5 km behind, 3.7 km right) is in every version.
- A shift learned from the TorNet map brought +14 on the choosing days and +5 on the 280 others (tornado-when): no.
- **The ceiling:** at most 31 of 378 marks can be helped (tornado-ahead); a perfect shift of up to 10 km would mend 32 (tornado-when).

## Days
- **Learning, and every setting:** the 663 open days of 2020 to 2022, path 1's first chance at 2.7 marks a day. No value of the TorNet network, which may know these days.
- **One count:** the 140 choosing days, idea 6 at 2.7 a day.
- Never: the 280 other days, the reserve, exam, compare and closed days, the blocks.

## What is measured
In the newest scan that was there (its last ray plus 15 seconds, its files, plus 40 seconds) and up to three before it within 30 minutes: rotations within 15 km of the expected place in the lowest tilt, each with its place, shear, half the difference of the fastest winds on both sides (vrot), and the same at the second tilt nearby. A rotation's strength is the weaker of the two tilts.

## The three changes, each with few settings
- **a) Place.** If a rotation of at least V m/s lies within D km of the expected place, the mark stands at the strongest of them, plus a fixed step along and across the motion: the middle of (tornado minus rotation) on the learning days. V: 10, 15, 20. D: 5, 10, 15.
- **b) Motion.** The rotation's track over the scans it can be followed through (at least 3, at least 8 minutes, each within 5 km of where it was expected), joined with the list's motion by a share W: 0.5 or 1. The difference is capped at C m/s: 3, 6, 10.
- **c) Which of two.** With another listed storm within 25 km whose own newest scan shows a rotation: the mark goes to the other one if its shear grew faster over the last 6 to 15 minutes by more than G (in the logarithm): 0, 0.25, 0.5, and its rotation is at least as strong.

Settings are picked on the learning days by right marks, in the usual five folds, 3 days clear; what counts is the left-out folds together.

## Tries
a, b and c are tries 3, 4 and 5 of ten. They are decided on the learning days alone. **What has more right marks there on the left-out folds, also without the three biggest days, goes into one version, try 6.** Only that meets the 140 days, once. If nothing does, or if together they bring less than 5 of 100 more right marks than today's place does there, it stops here and the 140 days stay unopened. At most two hours in all.

## The bar for try 6 (named before)
Right marks at 2.7 a day on the 140 days, new minus idea 6, by the common `gain.py`:
1. at least 5 of 100 more than idea 6's right ones: **10 more than 199** (settled by the parent session, 03:32 UTC, before anything was read);
2. the 95% range above zero (10,000 draws of blocks of 5 days);
3. above zero without the three biggest days;
4. "to come" doesn't fall, with and without those days.

ProbTor's marks get the same rule beside it. **Whatever comes out is a gain of the place, not of the forecast** (GAIN.md, point 6).

**Expected:** rather a no. 10 is a third of the ceiling, and every wrong move costs a right mark.

## Added by the keeper (03:35 UTC, before any scan was read); it counts where it differs from the above
1. **A pass on the 140 days is a lead, not a gain.** Idea 6 was picked there, and this idea was made to mend exactly those marks. It would be for the version after this one, with one count of its own on the 280 days (99.5% range).
2. **Places.** The measured rotation is the real place and isn't moved by `at_tornado`. The base stands at `at_tornado`'s place. Both files are made that way and `gain.py` runs without `--listed`. First the base has to give 199 of 378 again.
3. **Only what was there:** a scan counts from its last ray plus 15 seconds (and its files) plus 40 seconds. The rotation is carried from the scan's time to the mark's with the motion known then. Without a rotation in the newest scan: the old place.
4. **The stop, as a number:** on the learning days, on left-out folds, the one version needs at least **3 more right marks on 100 marks** and at least 5 of 100 more than today's right ones. Less, and the 140 days stay unopened.
5. **c)** is decided by its own count here. But if `tornado-ahead`'s gate on the size of the rotation (TIGHT.md) fails, c) is dropped.
6. The level is set anew for 2.7 marks a day on both sides.
7. Today's rebuild of TORP stays out of this.

## The ceiling on the learning days (03:39 UTC; it knows the future, and no measured rotation has met an outcome yet)
Today's place has 1,790 marks and 426 right ones there (the same number of marks as `tornado-ahead` counted). If every mark stood where it meets a tornado (`place_ceiling.py`):

| moved if the tornado lies within | more right marks | on 100 marks | of 100 of today's right ones |
|---|---|---|---|
| 12 km | 23 | 1.3 | 5.4 |
| 15 km (the reach of a) | 53 | 3.0 | 12.4 |
| 20 km | 78 | 4.4 | 18.3 |
| 25 km (the reach of c) | 95 | 5.3 | 22.3 |

**So the stop limit of 3 on 100 marks asks a) for a perfect place.** On these days far more marks have no tornado near at all than on the 140. The keeper is asked before any result whether the number stays. Until there is an answer it does.

## The stop limit changed by the keeper (03:40 UTC, on the ceiling alone, before any measured rotation has met an outcome)
- **Was:** 3 more right marks on 100 marks (54 here) and 5 of 100 of today's right ones (22 here), both.
- **Is: at least 22 more right marks on the learning days** (5 of 100 of today's 426), on left-out folds, **and above zero without the three biggest days.**
- **The keeper's reason:** the first number came from the 140 days, where every second mark is right. Here three of four marks have no tornado near, so the same number on 100 marks asks for a perfect place. 22 is about the same share of the ceiling as was meant.
- **An earlier stop, named now:** of today's marks that have a tornado in the right minutes within 15 km, count those with a rotation of 10 m/s or more within 15 km of the expected place in the newest scan. If that is fewer than half, it stops there and nothing is learned.
- 22 is 42 of 100 of the ceiling. A measured rotation is seldom that good, so a no stays the likely answer.
- The bar on the 140 days is the parent session's: 10 more right marks than 199, the 95% range above zero, above zero without the three biggest days, "to come" not falling. A pass there is a lead only.

## c) is dropped (03:42 UTC, before any count)
`tornado-ahead`'s gate on the size of the rotation failed (its TIGHT.md, ec17f0c8: +1.0 pairs of 100, 99.5% -4.3 to 6.0; getting smaller alone 52.1). By point 5 above c) goes, uncounted. What is left: a), b) and both together. With c) gone, the reach is 15 km and the ceiling 53 more right marks. **The one version is fixed now:** both together if each has more right marks on left-out folds, also without the three biggest days; otherwise the one that has.

## The result (04:02 UTC): no, stopped on the learning days
**The 140 days stay unopened for this idea.** 9,123 scans of the 663 learning days, 1 not usable. The early check passed: 469 of 509 marks with a tornado within 15 km have a rotation in the newest scan (92 of 100).

Right marks at 2.7 a day against today's place (1,790 marks, 426 right, 248 of them with a tornado still to come), on left-out folds:

| | more right | 95% range | without the three biggest days | to come |
|---|---|---|---|---|
| **a) at the measured rotation** | **+17** (4.0 of 100) | 1 to 34 | +15 | +23 |
| b) moving with the rotation's track | 0 | -9 to 10 | +2 | +2 |
| both | +14 | -3 to 31 | +12 | +21 |

- **22 were needed, a) has 17.** By the rule the one version would have been a) alone, because b) has no more right marks. So it stops here.
- **a) isn't nothing:** its 95% range is just above zero, and its two or three neighboring settings do as well (reach 15 km: 445 to 449 of the same marks, picked with the outcome known). It got a third of the ceiling of 53. Said as it is: a small gain of the place, smaller than what was asked for.
- **b) is closed.** The list's motion is as good as the rotation's own over a few scans.
- Tries 3, 4 and 5 of ten are a), b) and both; c) was dropped uncounted.

**Added after the count, decides nothing** (`place_near.py`): for 400 tornadoes on the ground with a rotation in the scan, each counted once, today's place is 5.6 km off in the middle, the measured rotation 3.0 km. Within 2 km: 10 and 31 of 100; within 5 km: 44 and 76; within 10 km: 88 and 94. Only tornadoes within 15 km of today's place are in it, which is kind to both.
- **So the rotation is a better place to draw a mark, but hardly more marks are right by it,** because the judge's 10 km already hold most of them.
- It needs no step to the side: a tornado on the ground lies 0.0 km ahead and 0.6 km to the right of the measured rotation, in the middle.

**Not tested:** idea 6's own marks, the 140 days, other numbers of marks, a smaller circle, the mark moved again with each new scan.

Files: `place_read.py`, `place_count.py`, `place_ceiling.py`, `place_seen.py`, `place_near.py`, `test_place.py`; what they printed: `place-count.txt`, `place-ceiling.txt`, `place-seen.txt`, `place-near.txt`.

## The keeper: a) is a lead for a later version (04:04 UTC)
Above zero at 90%, also without the three biggest days, on left-out folds. **Not for tonight's joined version.** For the version after it: one try, unchanged, told as a gain of the place, with ProbTor's marks moved the same way. b) is closed.

**The one setting, picked on all 663 learning days (`place-setting.json`), so that nobody chooses again:**
- **Which rotation:** in the lowest tilt of the newest scan that was there (at most 12 minutes old), the strongest one within **15 km** of the expected place (`at_tornado`, carried to the same moment), if it has **10 m/s or more**. Its strength is the weaker of the two lowest tilts, as `place_read.py` measures it.
- **Where the mark stands:** the rotation's middle, carried on to the mark's moment with the list's motion, then **0.03 km ahead and 0.59 km to the right** of that motion. It isn't moved by `at_tornado` again.
- **Motion:** the list's, as today.
- **No such rotation, or no scan:** today's place.
- **What there is to expect:** on left-out folds +17 of 426. The +23 with this setting on all days is too good, because it was picked on them.

15 km was the widest reach that was tried and 10 m/s the lowest speed, so the best may lie beyond both. That wasn't tried and would be a new try.
