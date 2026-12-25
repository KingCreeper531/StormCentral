# The test for next-hour radar

Written down before any method was scored and before anything was trained. A change after that is listed at the end, with its reason.

## The question

From the radar picture of now, where is the echo 10, 20, 30, 45 and 60 minutes later? A new method has to beat all of these:

1. **Persistence**: the newest scan stays as it is.
2. **Today's app**: `src/lib/radar/nowcast.ts`, the real code, run on views like a person's (about 770 km wide plus the app's 15 % margin; only the view itself is scored). The app's own choice of coarsening is used. Where it finds nothing to measure, it's given persistence.
3. **Optical flow**: pySTEPS, dense Lucas-Kanade on the whole country, semi-Lagrangian extrapolation, on the last four scans 10 minutes apart.
4. **Blurred optical flow**: number 3 smoothed more and more with time, with chances learned from the training days by counting. Blur alone wins points in many scores. Anything called "learned" has to beat blur alone too.

## The data

- NOAA MRMS `MergedBaseReflectivityQC_00.50`: the lowest-tilt national picture, closest to what the app shows.
- Scored on a 0.02° grid (about 2 km): the mean dBZ of 2 × 2 cells, below 0 or no echo counted as 0.
- Only places with radar coverage at both times are scored. The whole MRMS grid counts, so also the nearby parts of Canada, Mexico and the sea.
- Forecasts start at half past each hour, 00:30 to 22:30 UTC, 23 a day. Scans come on even minutes, so "45 minutes" is the scan at 44, and forecasts are made for 44.
- Leads 40 and 50 are made too, for arrival times only.

## The days

Whole days at a fixed step, so nobody picks storms. The step brings quiet days, squall lines, winter and summer in the share in which they really happen.

| Set | Days | What for |
| --- | --- | --- |
| Train | every 6th day, 2021-01-03 to 2024-12-10 | learning, counting chances |
| Choose | every 14th day, 2025-01-08 to 2025-12-24 (26 days) | choosing between methods, cut-offs, settings |
| Prove | every 10th day, 2026-01-09 to 2026-12-15 (35 days) | opened once, at the end, for all methods at the same time |

At least two weeks lie between any two sets. The proof days aren't downloaded before the final method, its cut-offs and its weights are committed. While choosing, fewer hours a day may be used. The proof uses all 23.

## Measures

1. **Hits and false alarms** at 20, 35 and 45 dBZ, each lead: hit rate (POD), false alarm share (FAR), critical success index (CSI = hits / (hits + misses + false alarms)), and bias (area forecast / area observed), cell by cell.
2. **FSS** with squares of 1, 5 and 21 cells (about 2, 10 and 40 km), same thresholds and leads.
3. **Chances**: reliability in ten steps, Brier score, and Brier skill against blurred optical flow.
4. **New storms**: cells of 35 dBZ or more with nothing of 35 or more within 40 km at the start. Share caught, and the false alarms made in the same kind of place.
5. **Growing and dying**: blocks of 50 × 50 cells (about 100 km) with some 35 dBZ at the start or the end. Growing: that area is at least 1.5 times larger at the end; dying: at most two thirds. CSI in each group, and area forecast against area observed.
6. **Arrival at a point**: points every 0.24°, below 20 dBZ at the start. Does 20 dBZ or more arrive within the hour (10-minute steps)? Hit rate, false alarm share, mean error in minutes and share within 10 minutes. The same for 35.

A method that gives chances is turned into yes or no with one cut-off per threshold and lead, chosen on the choose days so that its **bias is 1**: it may not win by painting a larger area. The cut-off with the highest CSI is reported beside it, for blurred optical flow as well.

**Groups**, all from the scan at the start, so the outcome can't sort them:
- season, six regions (West, Rockies and High Plains, South Plains, Midwest, Southeast, Northeast);
- by blocks of 250 × 250 cells (about 500 km): *quiet* (under 0.5 % of it at 20 dBZ or more); *line* (a connected area of 40 dBZ or more, gaps up to 6 km closed, at least 150 km long and 3 times longer than wide); *rotating storms* (MRMS 30-minute mid-level rotation track of 0.010/s or more within 10 km of 45 dBZ or more, the stand-in for supercells); *pop-up* (June to August, 16 to 01 UTC, at least 5 separate areas of 40 dBZ or more, none over 60 km long). A block can be in more than one group.

**Ranges**: 95 %, from drawing whole days again 2,000 times. Two methods are always compared on the same drawn days. Hours of one day aren't independent, so they're never counted as if they were.

## What counts as clearly better

On the proof days, with bias near 1 (0.8 to 1.25), against the best of 1 to 3 **and** against 4:

- CSI at 20 and 35 dBZ, at 30 and at 60 minutes: higher in all four, the range of the difference above zero, and at least 5 % higher in relative terms against 1 to 3;
- not clearly worse (range below zero) in any of the 15 pairs of threshold and lead, or at 30 minutes and 20 dBZ in any region or season;
- FSS at 10 km better at the same four;
- chances: positive Brier skill against 4, and no step of the reliability table with at least 1 % of the forecasts above zero off by more than 5 points.

Anything less isn't "clearly beats", and the report says so.

## Win, tie, loss, and what follows

Written on 24 December 2026, after the simple methods and the blurred motion were scored on the choose days, before any score of the network and before the proof days were opened.

A **win** is a difference whose whole range (95 %, days drawn 2000 times) lies on the good side of zero. A **loss** lies wholly on the bad side. Anything else is a **tie**. Nothing is called a win because its middle value is better.

| | Question | Measured by | Win | Loss |
| --- | --- | --- | --- | --- |
| A | Is a method clearly better than today's app, optical flow and persistence? | the section above, unchanged | every point of it | any point missed |
| B | Are the chances of rain (20 dBZ) and storms (35 dBZ) within the hour honest? | said against came, each step holding at least 1 % of the places with a chance of 5 % or more | every step within 5 points | any step off by more than 5 points |
| C | Does the chance map know more than today's picture? | Brier score within the hour, against today's app turned into two honest chances (one where it says yes, one where it says no, counted on training days), 20 and 35 dBZ | win at both | loss at either |
| D | Does it catch more at the same share of false alarms as today's app? | within the hour, 20 and 35 dBZ, cut-off fixed on the choose days | win at both | loss at either |
| E | Is the network better than the blurred motion overall? | Brier skill at 20 and 35 dBZ, 30 and 60 minutes | win at all four | loss at any |
| F | Does it know new storms? | CSI of new storms, 35 dBZ, at 60 minutes, network against blurred motion | win | loss |
| G | Does it know growth and decay? | CSI in growing and in dying blocks, 35 dBZ, at 30 and at 60 minutes, network against blurred motion | win at three of four, no loss | loss at two or more |

What follows, in this order:

1. **B lost** for a method: its percentages aren't shown to anyone. It may be counted anew on more days, but then it needs new proof days.
2. **E and at least one of F and G won**, B and C won, F and G not lost: the network is what's worth building.
3. **E won, F and G not**: the network only blurs better. That is said so, and the blurred motion is built instead.
4. **Network not better**: the blurred motion, if it wins B and C. D is reported either way; if D is lost, there is no claim that it catches more.
5. **C not won** by either: nothing is built.
6. **A** decides only one thing: whether anything may be said to beat today's picture, or take its place. Without A it stands next to today's picture as a chance of rain within the hour, and today's picture stays as it is. On the choose days the blurred motion misses A, so this is expected.

Which of the two blurred versions (optical flow or the app's own motion) goes to the proof as the candidate: the app's own motion, because it is as good and needs nothing new. The other is scored too.

Always reported, whatever they show: small showers in quiet blocks, new storms missed, each region and season, and what wasn't tested.

## Fixed before the proof days

Written on 24 December 2026, before any scan of a proof day was downloaded.

- **The candidate is `net_a`**, the network trained for 100 minutes. A second one, trained 240 minutes longer from there, was better in the first half hour and for storms (35 dBZ), but worse for rain within the hour: 36 % false alarms against 34 % at nearly the same share caught. Rain within the hour is what the map is for, so it was left out, and it isn't scored on the proof days.
- `weights/` holds the network (half precision; chances differ by 0.2 points at most from the full one) and the tables of the two blurred versions. `chosen.json` holds their fingerprints, all cut-offs, and what "within the hour" means for each method, counted on 30 training days.
- Scored once: persistence, today's app (2 km), optical flow, both blurred versions and `net_a`, all 23 hours of the 35 days.
- `proof.py check` gives A to D, `verdict.py` E to G. Where the table above left room, this is how it is read:
  - A: "against the best of 1 to 3" is asked of each of the three, and "against 4" of both blurred versions. A Brier skill has to be a win at every lead, at 20 and 35 dBZ. "Better" at FSS is the middle value.
  - B: the middle value of what came is compared with what was said.
  - D: each method announces from the lowest chance at which its share of false alarms on the choose days wasn't above today's. A win is a win in the share caught, without a clear loss in false alarms. A loss is a loss in the share caught.
- Nothing is changed after the proof days were opened. If something fails, it is reported as failed.

## Changes

- After scoring the simple methods on the choose days: the app's own formula picks 4 km for measuring motion on this grid, where the app on a real screen would use about 2.6 km. Both 2 km (`app_fine`) and 4 km (`app`) were run. 2 km is a little better at every lead, so it stands for today's app from here on, which makes the bar higher, not lower.
- The first measure asks for a yes-or-no picture. For a map of chances that isn't the use, so the table "Win, tie, loss" was added for it before the proof days. The rules for "clearly better" were not changed, though the blurred motion misses them on the choose days.
- While the proof days were being scored, memory ran out after 16 of 805 starts. The scoring went on with fewer processes and the same code, but the tables of that one day (9 January) had been seen by then. Nothing was changed. `groups.py`, the numbers by season and region, was added while the rest was being scored. It only reports and decides nothing.
- After the proof, an independent recount on days of its own found that "within the hour" was counted at six moments, 10 minutes apart: rain or a storm that passed between two of them counted as "didn't come", and the chances were up to 18 points too low. `within.py` counts the same table at every 2-minute scan (`every.py`), on the same training days, without new training. The app uses that one (`within.json`). `chosen.json` and the numbers of the proof stay as they were: B, C and D there are about the six moments.
- The app draws NOAA's own MRMS mosaic by now, the same scans as here, so there's nothing left to test about its tiles.
