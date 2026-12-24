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

## Changes

- After scoring the simple methods on the choose days: the app's own formula picks 4 km for measuring motion on this grid, where the app on a real screen would use about 2.6 km. Both 2 km (`app_fine`) and 4 km (`app`) were run. 2 km is a little better at every lead, so it stands for today's app from here on, which makes the bar higher, not lower.
