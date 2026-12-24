# The open days: what came out, and what was changed after it

78 open days, December 24, 2026. These days were for building, so nothing here is a result yet. The closed days decide. All numbers: `result-open.json` (`show.py result-open.json`). Ranges are 95%, from redrawing the five-day blocks.

1,161 tornadoes, 1,015 of them on a storm outline, 343 usable for A and D (on 53 days, in 38 blocks), 286 for B.

**Before 57 of 100 tornadoes there was a jump, before 43 there was none.** Other rotating storms at the same minutes: 41 of 100 (each tornado's set counts once; all storms thrown together it was 45, as first reported). So a missing jump says nothing good.

## The four numbers

| | Real | Fake tornadoes | Real over fake |
|---|---|---|---|
| A, against other rotating storms, beside rotation | 1.77 (1.31 to 2.36) | 1.09 (1.00 to 1.18) | 1.63 (1.20 to 2.23) |
| B, against the storm's own earlier half hours | 1.42 (1.03 to 2.03) | 0.87 (0.59 to 1.18) | 1.64 (1.08 to 2.67) |
| D, beside ProbTor | 1.49 (1.06 to 2.05) | 0.91 (0.77 to 1.06) | 1.64 (1.11 to 2.49) |

1 means no difference. Jumps dealt out again at random: A 0.95 (0.76 to 1.21), B 0.81 (0.61 to 1.15). Without the biggest day (the one with the most tornadoes on a storm): A 1.82 (1.32 to 2.45), B 1.41 (0.98 to 2.07), D 1.55 (1.09 to 2.10).

**C, whole days.** Right means a tornado of that storm began within 30 minutes. All at the same number of marks, about 19 a day (14 to 26), where they're compared:

| Mark | right of 100 |
|---|---|
| a jump in any storm (140 a day) | 0.8 (0.5 to 1.1) |
| a rotating storm (179 a day) | 1.1 (0.8 to 1.5) |
| rotation and jump | 4.1 (2.9 to 5.3) |
| stronger rotation, no lightning looked at | 3.8 (2.6 to 5.2) |
| ProbTor | 7.9 (5.7 to 10.4) |

Rotation and jump minus stronger rotation: 0.3 of 100 (-0.6 to 1.3). Minus ProbTor: -3.8 (-5.3 to -2.6).

## How much of it is only "much lightning"?
- The first fake tornadoes were too easy: their storms have much less lightning (49 of 100 pass 10 flashes a minute, tornado storms 80). So a stricter fake was added: from each set the storm most like the tornado storm in rotation, flash rate, size and age.
- **Look-alikes:** 1.30 (0.91 to 1.78). So part of the 1.77 is the kind of storm, not the tornado. Real over look-alikes: 1.37 (1.13 to 1.73).
- **With the flash rate accounted for:** real 1.41 (1.04 to 1.99), look-alikes 0.99 (0.67 to 1.38), real over look-alikes 1.43 (1.13 to 1.85). B falls to 1.19 (0.82 to 1.77).

## What the rules would say
`verdict.py result-open.json`: A yes, B undecided (p after Holm and the biggest day fail), C undecided, D yes, "the jump itself" may be said. The open days don't decide anything. This was only to try the program.

## Days with fewer than 15 tornadoes
55 tornado storms (B 45), far too few: A 1.33 (0.43 to 4.37), B 1.42 (0.50 to 6.88), D 1.45 (0.47 to 3.62).

## Missing satellite files
36 of 61,698 two-minute steps, on 12 of the 78 days, lacked a file of 20 seconds. They now have no count instead of too low a one. No main number changed by more than 0.01.

## Checks of A

| | odds ratio |
|---|---|
| EF1 and stronger | 1.52 (0.97 to 2.43) |
| sun up / dark | 1.61 (1.08 to 2.28) / 1.96 (1.20 to 3.54) |
| east / west of 95° W | 2.25 (1.46 to 3.39) / 0.80 (0.29 to 1.81) |
| GOES-16 / GOES-19 | 1.92 (1.43 to 2.81) / 1.43 (0.76 to 2.46) |
| ProbSevere 2 / 3 | 1.85 (1.39 to 2.62) / 1.52 (0.60 to 3.02) |
| strong rotation only | 1.70 (1.15 to 2.52) |
| jump at least 10 minutes ahead | 1.47 (1.09 to 1.94) |
| without storms that grew by half | 1.78 (1.29 to 2.47) |
| only storms within 500 km | 2.10 (1.48 to 2.84) |
| place accounted for | 1.80 (1.36 to 2.34) |
| only storms that pass 10 flashes a minute | 1.41 (1.04 to 2.06) |
| without days used by other tests | 1.90 (1.43 to 2.46) |
| beside rotation and surroundings, no lightning | 1.70 (1.31 to 2.19) |
| the same and the ground network's flash density | 1.45 (1.12 to 1.91) |
| no jump at all, only twice the flash rate | 1.30 (1.09 to 1.54) |
| the ground network's jump (NOAA's own) | 2.20 (1.59 to 3.12) |
| a sudden drop | 1.34 (0.77 to 2.20) |
| each sigma more | 1.04 (0.97 to 1.10) |

## Tried and dropped
- Nothing was dropped. Added after the first look: the look-alikes, ProbTor on whole days, "only storms that pass 10 flashes a minute", B beside the flash rate, D and B without the biggest day.
- The limits for C were changed (`PLAN.md`, Changes).
