# A network that learns from raw scans what makes a forecaster warn

Written 2026-12-25 09:50 UTC, before anything was loaded or counted. The parent session asked for it, path 2 had the idea (the blind look at 48 storms, `tools/tornado-eyes/RESULT.md`), the keeper set the days and the gate (09:39 UTC). It is this session's **try 10 of 10**. An experiment: it runs nowhere and never touches an official warning.

**Question.** There are many more tornado warnings than tornadoes. Does a small network that learns from them what a forecaster sees also tell which places get a tornado, at the same chance of the paths we have?

**Warnings are something it learns from, never an input.** Live and in every test only scans go in. The known risk: it learns the forecasters' mistakes as well.

## Days
- **Learn:** the 663 days of 2020-10-14 to 2022-12-31 (`older-days.txt`). None is closed or a compare day. If they are too few: days before 2020-10-14, after telling the keeper.
- **Gate:** the 232 days of the join (2023 to 2025, `tornado-together/counted/days.txt`). Nothing is learned from 2023 on.
- **Never:** the 307 days of VERSION-2.md, exam, compare and closed days, 2026.
- The warnings come as half-year files that hold other days too; those are dropped while loading.

## What it learns
- **Places:** the storms of path 1's table on the learning days with a first chance of 0.02 or more, at `at_tornado`'s place.
- **Yes:** ten minutes after the moment a tornado warning covers the place (moved on with the storm). So part of the yes moments lie before the warning is out. From each storm and warning up to three: one drawn from those before it was issued, two from those while it was in effect, 5 minutes or more apart.
- **No:** no tornado warning within 10 km of the place from now to 30 minutes later, nor in the 30 minutes before. Every storm and half hour gives one at random.
- **As many no as yes in every range of path 1's chance** (0.02, 0.05, 0.1, 0.2, 0.4), as far as there are enough, and the same weight for both sides in each range. So path 1's chance tells it nothing and it has to find what forecasters see beyond that.
- Tornadoes are not used while learning.

## What it sees
- Four looks: the volumes that begin nearest to 0, 8, 16 and 24 minutes before the newest one that was there in time, each within 4 minutes. **Always the volume's first low cut and its first cut one tilt higher, never the extra low scans.** Moments without all four are left out, on both sides and in the gate alike.
- Each look: 40 × 40 km around the moved place, half-kilometre points, the storm's motion up. Two tilts with reflectivity, velocity without the storm's motion, spectrum width, correlation, and the change of velocity across the beam (highest of the point). The network gets 36 km; the rest is room to move and turn while learning.
- Beside it only the beam's direction in the picture and the distance to the radar.
- **Not given, because forecasters steer the radar:** times between scans, scan pattern, number of rays, fold speed, elevation angles, how many extra scans there were, whether a look is missing.
- **Control:** a small model that gets only those left-out numbers (and distance). How well it guesses the warning on days it hasn't learned from says how big that trap is.

## The network
As in `tornado-ahead/learn.py`: four steps of two 3 × 3 convolutions, the highest value of each, one small layer. Five networks, each without one fold of the learning days (3 days clear); the pass with the lowest loss on the left-out fold is kept, at most 15 passes. Their mean is the score. One design, no second one if it fails.

## Step 1: the cost, on 40 days drawn by lot from the 663 (seed 20261225)
Time and size of loading and cutting; how many examples all days would give; speed of learning. **If all of it together takes more than about two days here, it stops and says so.**

## Step 2: the gate, on the 232 days
- **Rows:** the join's `line` (`counted/line.parquet`), which holds both paths. **From half the marks' level on**: 0.2, where that file begins. All chances only beside it.
- **Yes:** a tornado begins 3 to 30 minutes later (common judge). On the ground, over or nearer: left out. **No:** the rest.
- **Pairs** of a yes and a no with nearly the same `line` (steps of 0.1 in the logit) and the same range of distance to the radar (60, 120 km). Every tornado weighs the same. Ranges: 10,000 draws of blocks of 5 days.
- **Held against, in the very same pairs:** the line itself (should be 50) and network A of `tornado-ahead/nets2`.
- **Passed** if all hold:
  1. better than A: the 99% range of the difference lies above zero;
  2. also above zero (middle value) without the three days with the most tornadoes;
  3. its own number has a 99% range above 50;
  4. **the unwarned places alone** (no warning in effect at the place at that moment, tornado or not): above 50 in the middle. If it only wins among the warned, it knows what a warned storm looks like, and there the forecaster already is.
- **Shown beside it, deciding nothing:** the warned places alone; tornadoes 10 minutes or more ahead; the distances; pairs of the same day; the control in the same pairs; how well it guesses warnings on left-out days, before and after they were issued.
- What the gate can see is worked out with made-up scores before any real score is looked at. The keeper reads the plan again before the count.

## Step 3, only if the gate opens
No count on marks now. It would go as one column into a version 3, which gets days of its own from the keeper.

## What a no would not say
That scans hold nothing more: only that this small network with these days doesn't find it.

## What it costs (measured 2026-12-25 10:05 UTC, 4 cores, no graphics card; 40 days by lot)
- **Loading and cutting:** 1,851 volumes in 6 minutes (0.19 seconds each, 6.5 MB loaded and thrown away), 1,846 usable; 3,966 looks of 64 KB. 977 of 1,008 moments have all four looks in time, 537 yes and 440 no.
- **All 663 days:** 13,592 moments (7,601 yes from 2,477 warnings, 1,962 of them before the warning was out; 5,991 no), 13,358 with four volumes on both sides alike (98 of 100); 24,805 volumes, about 80 minutes; 3.4 GB.
- **Learning:** 273,000 weights, 196 examples a second: about 1.2 hours for five networks with 15 passes.
- **The gate's scans:** at most 22,374 rows of the line, estimated at 1 to 2 hours.
- **Together about 5 hours of computing, far below two days.** So it goes on.

**Corrected after the 40 days, before anything was learned:** a whole patch of echo could lie on the wrong fold of the velocity (3 of 100 pictures); now it takes the fold nearest to the storm's own motion (0.5 of 100 left). Above a chance of 0.4 there are only 11 no moments beside 204 yes, so that range teaches little.

## The gate made exact (2026-12-25, before any network was learned; `gate_rows.py`, `gate.py`, `score.py`, `old_a.py`)
- **From half the marks' level on: a line of 0.25** (the levels at 2.7 marks a day lie between 0.46 and 0.53). From 0.2, where the file begins, only beside it.
- One row a storm and ten minutes, by lot: 322 tornadoes on 68 days with a yes, 952 yes rows; 4,122 no rows. Unwarned places: 111 tornadoes, 1,629 no rows. 98 of 100 rows have all four volumes.
- **Network A** wants path 1's first chance, and rows of path 2 have none. It gets the line instead; inside a pair both have nearly the same.
- Only rows that both networks can score are counted; how many of each side are missing is shown.
- **Control:** small trees on the times between looks, volumes in the last hour, tilt angles, fold speed and distance.
- **What it can see** (made-up scores, 20 each): the 99% range reaches about 4 below its number and 4.5 below the lead over A. With a true number near 60 (about 6 more than an A at 53) it passes the first and third condition in 95 of 100, near 57 in 30, near 55 in 5. For the unwarned alone the 99% range reaches 7 below. **So a result up to about 57 is told as "not shown", not as "there is nothing".**
- The line itself wins 47 [43 to 52] in these pairs, so the steps are narrow enough.

## Changed after the keeper's and the parent session's additions (2026-12-25 10:01 UTC, before any scan of the gate was read or anything learned). These replace what is said above
- **The rule for the network now.** From a line of 0.25 on, at the same line and distance, it passes if all hold:
  1. it wins more often than the line itself in the same pairs: 99% range of the difference above zero; also above zero in the middle without the three biggest days;
  2. it wins more often, in the middle, than network A and than the simple opponent;
  3. **among the warned places alone** and 4. **among the unwarned alone**: above 50 and above the line, in the middle.
  The first plan asked for the 99% range against A; the keeper's rule asks for it against the line. How the network stands to A is shown with its 99% range all the same.
- **The simple opponent, "growth of the couplet"** (storm-eyes-b), measured in one way only: at every look's **first tilt**, velocities unfolded as for the network, median over 3 gates along the beam, the largest cyclonic difference between two beams at the same range, at most 2.5 km apart, both within 5 km of the moved place; none: 0. **Growth = the newest look less the mean of the two about 16 and 24 minutes before it.** Extra low scans aren't used, unlike in their version. A moment without all four looks isn't counted, for nobody. Same rule for it, without point 2. It needs no learning, so **it is counted first, alone, as soon as the scans are read.**
- **The 48 storms** of the two blind looks are left out of every pair: all rows within 60 km and an hour of them, and every row of the 34 tornadoes that belong to those: 879 rows of the file.
- **What is left:** from 0.25 on 303 tornadoes on 65 days (893 yes rows), 3,944 no rows; unwarned 104 tornadoes and 1,561 no rows. What the gate can see stays about as worked out above.

### And after the keeper's reading (09:57 UTC; put in at 10:15 UTC, nothing learned or counted yet)
- **No moments from 0.2 on:** every one ten minutes apart instead of one a storm and half hour, weighted so that a storm counts once: 742 instead of 174 beside 1,066 yes. Above 0.4 there are still only 36 beside 204. **There the network is hardly taught, and a no at the gate would partly mean that.** Now 14,160 moments, 25,070 volumes.
- **Network A** gets the first chance that has the same rank a day among path 1's rows (of its learning days) as the line has here: 0.058 for a line of 0.25, 0.135 for 0.5, 0.221 for 0.7. So it stays in the range it knows.
- **The control's thirds:** the noise of velocity and spectrum width, and what is folded in range, change with the scan pattern and can't be hidden. So the network's number is also shown among pairs in the same third of the control, and in each third. If its lead sits only where the control differs, that is said.
- **What the gate sees with this rule** (30 made-up scores each): the 99% range against the line reaches about 6 below. A useless score passes in 0 of 100, a true number of 52 in 13, of 55 in 60. The line itself wins 47.5 [43 to 52] in these pairs, among the unwarned 44.6 [38 to 50].
- **The simple opponent's own bar** (keeper, 10:00 UTC): the same rule without point 2. A pass makes it a lead for a version 3, measured just this way; a no closes it, and no other tilt, distance or time is tried. It belongs to try 10. **From here on the network's design, days, rows and rule don't change; this is pushed before the opponent's number is seen.**

### A fifth condition for the network (keeper, 10:47 UTC; written before any number of the network exists)
**Its own 99% range lies above 50 as well.** The line wins only 47.4 in these pairs, so a score of pure chance would lead it by 2.6. The other conditions stay. It can only make a pass harder.

**Before the count the keeper sees,** from left-out learning days: how well network and control guess the warning, before and after it was issued and in each third of the control; how alike the two are; the checksums of the networks and of the gate's scripts. **If the network guesses warnings no better than the control, it stops there** and the 232 days aren't looked at again.

**How often it passes with all five conditions** (`power.txt`, 30 made-up scores each, finished before any network was learned): true number 50: 0 of 100; 52: 10; 55: 53; 57: 93; 60 and more: 100. So a result up to about 57 is told as "not shown", not as "there is nothing".

**Learning began 2026-12-25 12:30 UTC:** 25,070 volumes read, 62 unusable; 13,550 of 14,160 moments have all four looks in time, 7,250 yes and 6,300 no.
