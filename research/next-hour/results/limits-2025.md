# What limits the next hour more: movement, or growth and decay?

Measured on 25 December 2026 by the rules of NEXT.md, 1: 26 days of 2025, 205 of 208 starts (for three, a scan is missing).

**Neither stands out. Most of what the network misses is smaller than either.**

At 60 minutes, corrected in neighborhoods of 50 km (standard deviation):

| If this had been known | Rain (20 dBZ), error falls by | Storms (35 dBZ), error falls by |
| --- | --- | --- |
| how far off the place was | 11.0 % (9.8 to 12.2) | 7.7 % (6.6 to 8.8) |
| how much it grew or shrank | 11.2 % (10.0 to 12.4) | 7.1 % (6.1 to 8.3) |
| both | 17.6 % (16.0 to 19.3) | 13.6 % (12.1 to 15.1) |
| the motion as measured afterwards | 1.7 % (1.4 to 2.0) | 0.6 % (0.4 to 1.0) |

- **More than four fifths of the error stays even with both known.** It lies in which cell, which edge, which shape: detail finer than some 50 km. A part of the gain above is chance (below), so in truth even more stays.
- **Working out the motion better is hardly worth it.** Even the motion of the whole hour, measured afterwards, takes only 1 to 2 % off. The rest of the gain from shifting comes from storms that appear or die beside the place expected, which looks like movement but isn't.
- In the first 20 minutes movement counts more for rain (growth minus movement at 10 minutes: -1.3 points, -2.0 to -0.7).

**The verdict by the letter, and why it isn't used for storms.** Less chance, growth minus movement at 60 minutes, for 25, 50 and 100 km: rain 0.9 (0.3 to 1.7), 0.0 (-0.4 to 0.4), -0.6 (-1.0 to -0.1): **about even**. Storms -2.9, -2.5, -2.0, all ranges below zero: by the rule **movement**. But the chance taken off there was too large, larger than the whole gain of growth. It comes from a made-up truth whose patches were smoother than real echo, and smooth patches are easy to cure. `limits.py spots`, done after seeing this, on one start of each day at 60 minutes and 50 km:

| | rain: movement, growth | storms: movement, growth | edges per cell with echo, rain and storms |
| --- | --- | --- | --- |
| what came | 10.0, 10.7 | 6.0, 6.5 | 0.26, 0.50 |
| chance, patches of 1 cell | 0.4, 0.2 | 0.3, 0.4 | 0.52, 0.93 |
| chance, patches of 2 cells | 1.8, 1.6 | 1.5, 2.0 | 0.28, 0.51 |
| chance, patches of 4 cells (used above) | 5.5, 6.0 | 4.7, 7.5 | 0.15, 0.28 |

Patches of 2 cells are as ragged as what came. With them the gain less chance is 8 and 9 % for rain, 4.5 and 4.5 % for storms: **about even for both**.

What it can't say: movement had two numbers per place and growth one, shifts went to 40 km only, and only `net_a` was asked. Another network could lack other things.

## All numbers

26 days, 205 starts

By how many percent the Brier score falls when that piece of the truth is known. "By chance": the same with a made-up truth in which the chances are exactly right.

**20 dBZ, everywhere**

| | 10 min | 20 min | 30 min | 45 min | 60 min | by chance, 30 min | by chance, 60 min |
| --- | --- | --- | --- | --- | --- | --- | --- |
| motion afterwards | 3.7 (3.2 to 4.3) | 3.0 (2.7 to 3.3) | 1.5 (1.3 to 1.8) | 1.6 (1.4 to 1.9) | 1.7 (1.4 to 2.0) | 0.0 (0.0 to 0.0) | 0.0 (0.0 to 0.0) |
| growth, 200 km squares | 1.0 (0.9 to 1.1) | 1.3 (1.1 to 1.4) | 1.6 (1.5 to 1.7) | 2.1 (2.0 to 2.3) | 2.7 (2.4 to 3.0) | 1.2 (1.1 to 1.4) | 1.0 (0.9 to 1.1) |
| movement, 25 km | 7.8 (6.7 to 9.0) | 10.6 (9.5 to 11.9) | 11.4 (10.0 to 12.9) | 14.2 (12.8 to 15.7) | 16.1 (14.7 to 17.5) | 9.8 (9.5 to 10.1) | 11.1 (10.7 to 11.5) |
| growth, 25 km | 6.4 (5.8 to 7.1) | 9.4 (8.3 to 10.6) | 11.6 (10.3 to 13.0) | 14.9 (13.3 to 16.6) | 17.8 (15.9 to 19.7) | 13.8 (13.3 to 14.2) | 11.9 (11.6 to 12.2) |
| both, 25 km | 12.4 (11.1 to 13.8) | 16.5 (15.0 to 18.1) | 17.9 (16.1 to 19.8) | 21.8 (19.8 to 23.8) | 24.6 (22.5 to 26.7) | 18.5 (18.1 to 18.9) | 18.3 (17.8 to 18.9) |
| movement, 50 km | 5.2 (4.3 to 6.1) | 6.9 (6.1 to 7.8) | 7.0 (6.1 to 8.1) | 9.3 (8.2 to 10.5) | 11.0 (9.8 to 12.2) | 4.5 (4.3 to 4.7) | 5.8 (5.5 to 6.1) |
| growth, 50 km | 3.9 (3.5 to 4.3) | 5.6 (5.0 to 6.4) | 7.0 (6.2 to 7.9) | 9.2 (8.2 to 10.3) | 11.2 (10.0 to 12.4) | 7.3 (6.9 to 7.6) | 6.0 (5.8 to 6.3) |
| both, 50 km | 8.6 (7.5 to 9.7) | 11.5 (10.4 to 12.7) | 12.2 (10.9 to 13.6) | 15.4 (13.9 to 16.9) | 17.6 (16.0 to 19.3) | 10.5 (10.1 to 10.9) | 10.3 (9.8 to 10.7) |
| movement, 100 km | 3.4 (2.7 to 4.0) | 4.0 (3.5 to 4.5) | 3.3 (2.9 to 3.9) | 4.8 (4.3 to 5.5) | 5.9 (5.1 to 6.7) | 1.3 (1.2 to 1.4) | 2.1 (1.9 to 2.3) |
| growth, 100 km | 2.0 (1.8 to 2.3) | 2.8 (2.5 to 3.2) | 3.5 (3.2 to 3.9) | 4.6 (4.2 to 5.1) | 5.8 (5.2 to 6.3) | 3.2 (2.9 to 3.4) | 2.5 (2.4 to 2.7) |
| both, 100 km | 5.3 (4.5 to 6.1) | 6.6 (6.0 to 7.3) | 6.5 (5.8 to 7.3) | 8.7 (7.9 to 9.6) | 10.3 (9.3 to 11.4) | 4.2 (4.0 to 4.5) | 4.3 (4.0 to 4.6) |
| growth minus movement, 25 km | -1.4 (-2.1 to -0.8) | -1.2 (-1.7 to -0.7) | 0.2 (-0.2 to 0.6) | 0.7 (0.2 to 1.2) | 1.7 (1.0 to 2.5) | 4.0 (3.4 to 4.5) | 0.8 (0.6 to 1.0) |
| the same, less chance | | | -3.7 (-4.3 to -3.2) | | 0.9 (0.3 to 1.7) | | |
| growth minus movement, 50 km | -1.3 (-2.0 to -0.7) | -1.3 (-1.8 to -0.8) | 0.0 (-0.4 to 0.4) | -0.1 (-0.5 to 0.3) | 0.2 (-0.2 to 0.6) | 2.8 (2.4 to 3.1) | 0.2 (0.1 to 0.4) |
| the same, less chance | | | -2.7 (-3.2 to -2.3) | | -0.0 (-0.4 to 0.4) | | |
| growth minus movement, 100 km | -1.3 (-1.8 to -0.8) | -1.2 (-1.6 to -0.7) | 0.2 (-0.2 to 0.5) | -0.2 (-0.6 to 0.1) | -0.1 (-0.6 to 0.3) | 1.9 (1.7 to 2.1) | 0.4 (0.3 to 0.6) |
| the same, less chance | | | -1.7 (-2.1 to -1.4) | | -0.6 (-1.0 to -0.1) | | |

**35 dBZ, everywhere**

| | 10 min | 20 min | 30 min | 45 min | 60 min | by chance, 30 min | by chance, 60 min |
| --- | --- | --- | --- | --- | --- | --- | --- |
| motion afterwards | 2.0 (1.6 to 2.5) | 1.4 (1.1 to 1.6) | 0.8 (0.5 to 1.1) | 0.7 (0.4 to 1.0) | 0.6 (0.4 to 1.0) | 0.0 (0.0 to 0.0) | 0.0 (0.0 to 0.0) |
| growth, 200 km squares | 1.7 (1.3 to 2.2) | 1.8 (1.5 to 2.2) | 1.9 (1.6 to 2.2) | 2.1 (1.8 to 2.4) | 2.4 (2.0 to 2.7) | 2.7 (2.4 to 3.2) | 2.0 (1.7 to 2.3) |
| movement, 25 km | 5.8 (4.9 to 6.9) | 8.4 (7.6 to 9.4) | 9.4 (8.3 to 10.6) | 10.6 (9.3 to 11.9) | 11.0 (9.5 to 12.5) | 9.8 (9.4 to 10.3) | 8.6 (8.2 to 8.9) |
| growth, 25 km | 6.2 (5.7 to 6.8) | 7.7 (6.9 to 8.7) | 8.8 (7.8 to 10.1) | 10.3 (9.1 to 11.7) | 11.7 (10.2 to 13.5) | 16.0 (14.9 to 16.9) | 12.2 (11.7 to 12.8) |
| both, 25 km | 11.2 (10.2 to 12.6) | 14.8 (13.8 to 16.1) | 16.1 (14.9 to 17.6) | 17.8 (16.4 to 19.5) | 18.8 (16.9 to 20.8) | 23.3 (22.2 to 24.5) | 18.9 (18.2 to 19.5) |
| movement, 50 km | 3.6 (2.9 to 4.4) | 5.3 (4.8 to 6.0) | 6.0 (5.3 to 6.8) | 7.1 (6.3 to 8.0) | 7.7 (6.6 to 8.8) | 5.0 (4.7 to 5.4) | 5.1 (4.9 to 5.3) |
| growth, 50 km | 4.3 (3.9 to 4.9) | 5.0 (4.5 to 5.7) | 5.6 (5.0 to 6.5) | 6.3 (5.6 to 7.3) | 7.1 (6.1 to 8.3) | 9.8 (8.8 to 10.7) | 7.0 (6.5 to 7.5) |
| both, 50 km | 7.7 (6.9 to 8.8) | 10.2 (9.4 to 11.3) | 11.3 (10.3 to 12.6) | 12.8 (11.7 to 14.1) | 13.6 (12.1 to 15.1) | 15.0 (13.9 to 16.2) | 12.2 (11.5 to 12.9) |
| movement, 100 km | 2.2 (1.7 to 2.9) | 2.9 (2.6 to 3.3) | 3.3 (2.9 to 3.8) | 4.0 (3.5 to 4.4) | 4.4 (3.8 to 5.0) | 2.0 (1.8 to 2.2) | 2.2 (2.0 to 2.3) |
| growth, 100 km | 2.7 (2.3 to 3.2) | 3.0 (2.6 to 3.5) | 3.2 (2.9 to 3.8) | 3.5 (3.1 to 4.0) | 3.8 (3.4 to 4.4) | 5.2 (4.6 to 5.9) | 3.7 (3.3 to 4.1) |
| both, 100 km | 4.8 (4.1 to 5.7) | 6.0 (5.4 to 6.7) | 6.7 (6.0 to 7.5) | 7.6 (6.9 to 8.4) | 8.2 (7.3 to 9.3) | 7.5 (6.7 to 8.4) | 6.2 (5.7 to 6.8) |
| growth minus movement, 25 km | 0.5 (-0.3 to 1.1) | -0.7 (-1.1 to -0.3) | -0.5 (-1.0 to -0.0) | -0.3 (-0.8 to 0.3) | 0.7 (0.2 to 1.4) | 6.1 (4.9 to 7.3) | 3.6 (3.0 to 4.3) |
| the same, less chance | | | -6.7 (-7.9 to -5.2) | | -2.9 (-3.7 to -1.9) | | |
| growth minus movement, 50 km | 0.8 (0.1 to 1.3) | -0.3 (-0.7 to 0.1) | -0.4 (-0.9 to 0.1) | -0.8 (-1.2 to -0.3) | -0.6 (-0.9 to -0.2) | 4.7 (3.7 to 5.7) | 1.9 (1.3 to 2.5) |
| the same, less chance | | | -5.2 (-6.1 to -3.9) | | -2.5 (-3.1 to -1.7) | | |
| growth minus movement, 100 km | 0.5 (-0.1 to 1.0) | 0.1 (-0.3 to 0.5) | -0.1 (-0.5 to 0.4) | -0.5 (-0.8 to -0.1) | -0.5 (-0.8 to -0.3) | 3.3 (2.7 to 3.8) | 1.5 (1.1 to 1.9) |
| the same, less chance | | | -3.3 (-3.9 to -2.6) | | -2.0 (-2.6 to -1.5) | | |

**20 dBZ, only more than 40 km from any 35 dBZ at the start**

| | 10 min | 20 min | 30 min | 45 min | 60 min | by chance, 30 min | by chance, 60 min |
| --- | --- | --- | --- | --- | --- | --- | --- |
| motion afterwards | 3.6 (3.1 to 4.1) | 2.8 (2.5 to 3.1) | 1.5 (1.2 to 1.7) | 1.5 (1.3 to 1.8) | 1.5 (1.2 to 1.9) | 0.0 (0.0 to 0.0) | 0.0 (0.0 to 0.0) |
| growth, 200 km squares | 1.1 (0.9 to 1.3) | 1.4 (1.3 to 1.6) | 1.8 (1.6 to 2.0) | 2.3 (2.1 to 2.6) | 2.8 (2.4 to 3.2) | 1.2 (1.1 to 1.4) | 0.9 (0.8 to 1.0) |
| movement, 25 km | 9.5 (8.4 to 10.6) | 12.9 (11.5 to 14.1) | 13.8 (12.0 to 15.3) | 16.2 (14.5 to 17.7) | 17.3 (15.5 to 18.8) | 11.4 (11.1 to 11.6) | 11.1 (10.8 to 11.4) |
| growth, 25 km | 7.3 (6.5 to 8.0) | 10.9 (9.5 to 12.3) | 13.3 (11.5 to 14.8) | 16.6 (14.5 to 18.4) | 19.2 (16.9 to 21.3) | 13.6 (13.1 to 14.1) | 11.6 (11.3 to 11.8) |
| both, 25 km | 14.4 (13.1 to 15.7) | 19.1 (17.2 to 20.8) | 20.6 (18.4 to 22.6) | 24.0 (21.6 to 26.2) | 26.1 (23.5 to 28.4) | 19.9 (19.4 to 20.5) | 18.2 (17.8 to 18.8) |
| movement, 50 km | 6.1 (5.2 to 7.0) | 8.2 (7.2 to 9.0) | 8.5 (7.3 to 9.7) | 10.8 (9.5 to 12.0) | 12.1 (10.7 to 13.4) | 5.3 (5.1 to 5.5) | 5.8 (5.6 to 6.1) |
| growth, 50 km | 4.5 (4.0 to 4.9) | 6.6 (5.7 to 7.5) | 8.1 (7.0 to 9.1) | 10.3 (9.0 to 11.4) | 12.0 (10.6 to 13.3) | 7.1 (6.8 to 7.5) | 5.8 (5.6 to 6.0) |
| both, 50 km | 9.9 (8.8 to 11.0) | 13.3 (11.9 to 14.6) | 14.1 (12.5 to 15.7) | 17.2 (15.4 to 18.8) | 19.0 (16.8 to 20.8) | 11.1 (10.7 to 11.6) | 10.1 (9.7 to 10.5) |
| movement, 100 km | 3.7 (3.0 to 4.4) | 4.4 (3.9 to 4.8) | 4.0 (3.3 to 4.6) | 5.5 (4.8 to 6.2) | 6.5 (5.6 to 7.4) | 1.5 (1.4 to 1.6) | 2.1 (1.9 to 2.2) |
| growth, 100 km | 2.3 (2.1 to 2.7) | 3.3 (2.8 to 3.8) | 4.0 (3.5 to 4.6) | 5.1 (4.5 to 5.7) | 6.1 (5.4 to 6.7) | 3.1 (2.9 to 3.4) | 2.4 (2.3 to 2.6) |
| both, 100 km | 5.9 (5.2 to 6.7) | 7.5 (6.7 to 8.2) | 7.5 (6.6 to 8.4) | 9.7 (8.7 to 10.6) | 11.1 (9.8 to 12.3) | 4.4 (4.1 to 4.7) | 4.2 (4.0 to 4.4) |
| growth minus movement, 25 km | -2.2 (-2.8 to -1.6) | -2.0 (-2.6 to -1.3) | -0.5 (-1.0 to 0.0) | 0.4 (-0.2 to 1.1) | 2.0 (1.1 to 2.8) | 2.2 (1.8 to 2.7) | 0.5 (0.3 to 0.7) |
| the same, less chance | | | -2.7 (-3.4 to -2.2) | | 1.5 (0.6 to 2.3) | | |
| growth minus movement, 50 km | -1.7 (-2.3 to -1.0) | -1.6 (-2.1 to -1.0) | -0.4 (-1.0 to 0.3) | -0.5 (-1.1 to 0.1) | -0.1 (-0.6 to 0.5) | 1.8 (1.5 to 2.2) | -0.1 (-0.3 to 0.1) |
| the same, less chance | | | -2.3 (-2.8 to -1.7) | | -0.0 (-0.5 to 0.6) | | |
| growth minus movement, 100 km | -1.4 (-1.9 to -0.8) | -1.1 (-1.5 to -0.6) | 0.1 (-0.4 to 0.5) | -0.4 (-0.9 to 0.1) | -0.5 (-1.0 to 0.1) | 1.6 (1.4 to 1.9) | 0.3 (0.2 to 0.5) |
| the same, less chance | | | -1.6 (-2.1 to -1.1) | | -0.8 (-1.3 to -0.3) | | |

**35 dBZ, only more than 40 km from any 35 dBZ at the start**

| | 10 min | 20 min | 30 min | 45 min | 60 min | by chance, 30 min | by chance, 60 min |
| --- | --- | --- | --- | --- | --- | --- | --- |
| motion afterwards | 0.0 (-0.0 to 0.1) | 0.1 (0.1 to 0.2) | -0.0 (-0.4 to 0.3) | 0.6 (0.2 to 1.0) | 0.6 (0.3 to 1.0) | 0.0 (0.0 to 0.0) | 0.0 (0.0 to 0.0) |
| growth, 200 km squares | 0.3 (0.2 to 0.5) | 0.3 (0.2 to 0.4) | 0.3 (-0.0 to 0.6) | 0.8 (0.2 to 1.4) | 1.2 (0.8 to 1.8) | 0.2 (-0.4 to 0.9) | 1.2 (0.9 to 1.4) |
| movement, 25 km | 0.3 (0.2 to 0.5) | 0.9 (0.6 to 1.3) | 3.1 (1.8 to 4.7) | 6.2 (4.6 to 7.8) | 8.4 (6.2 to 10.6) | 4.0 (2.3 to 6.2) | 6.4 (5.1 to 7.5) |
| growth, 25 km | 4.9 (4.0 to 6.0) | 3.1 (1.9 to 4.4) | 4.7 (3.5 to 6.0) | 7.3 (5.7 to 8.9) | 9.7 (7.5 to 12.1) | 9.8 (8.3 to 11.5) | 10.0 (8.6 to 11.3) |
| both, 25 km | 7.6 (6.3 to 8.9) | 7.2 (6.2 to 8.4) | 9.0 (7.3 to 11.0) | 12.6 (10.5 to 14.4) | 15.5 (12.6 to 18.6) | 16.1 (14.2 to 18.2) | 16.0 (14.8 to 17.1) |
| movement, 50 km | 0.2 (0.1 to 0.3) | 0.5 (0.3 to 0.7) | 1.6 (0.8 to 2.6) | 4.5 (3.2 to 5.8) | 6.2 (4.4 to 8.1) | 2.0 (1.2 to 3.1) | 4.0 (3.2 to 4.7) |
| growth, 50 km | 2.6 (1.8 to 3.4) | 1.2 (0.1 to 2.2) | 2.3 (1.5 to 3.1) | 3.8 (2.7 to 4.9) | 5.3 (3.8 to 6.9) | 4.8 (3.7 to 6.0) | 5.2 (4.3 to 6.0) |
| both, 50 km | 3.6 (2.7 to 4.6) | 4.3 (3.2 to 5.5) | 5.2 (4.0 to 6.6) | 8.6 (7.2 to 10.0) | 11.1 (8.6 to 14.0) | 9.1 (7.6 to 10.7) | 9.9 (9.0 to 10.7) |
| movement, 100 km | 0.1 (0.0 to 0.1) | 0.2 (0.0 to 0.4) | 0.4 (-0.7 to 1.5) | 2.6 (1.7 to 3.5) | 3.6 (2.6 to 4.8) | 0.9 (0.5 to 1.5) | 1.9 (1.5 to 2.2) |
| growth, 100 km | 0.9 (0.5 to 1.3) | 0.5 (0.1 to 0.9) | 1.0 (0.5 to 1.5) | 1.7 (1.0 to 2.3) | 2.5 (1.7 to 3.4) | 1.7 (1.2 to 2.3) | 2.4 (1.9 to 2.9) |
| both, 100 km | 1.1 (0.6 to 1.6) | 1.8 (1.0 to 2.8) | 2.6 (1.6 to 3.9) | 4.6 (3.7 to 5.6) | 6.7 (4.9 to 8.8) | 3.1 (2.3 to 4.0) | 4.6 (4.0 to 5.1) |
| growth minus movement, 25 km | 4.6 (3.7 to 5.7) | 2.2 (1.2 to 3.4) | 1.6 (0.8 to 2.4) | 1.1 (-0.1 to 2.2) | 1.4 (0.4 to 2.3) | 5.8 (4.9 to 6.9) | 3.6 (2.9 to 4.2) |
| the same, less chance | | | -4.2 (-5.6 to -3.0) | | -2.3 (-3.1 to -1.2) | | |
| growth minus movement, 50 km | 2.4 (1.7 to 3.2) | 0.7 (-0.3 to 1.6) | 0.7 (-0.0 to 1.5) | -0.7 (-1.8 to 0.4) | -0.9 (-1.8 to 0.1) | 2.9 (2.0 to 3.7) | 1.2 (0.7 to 1.6) |
| the same, less chance | | | -2.1 (-3.3 to -1.1) | | -2.1 (-2.9 to -1.2) | | |
| growth minus movement, 100 km | 0.8 (0.4 to 1.3) | 0.2 (-0.2 to 0.7) | 0.6 (-0.4 to 1.9) | -0.9 (-2.0 to 0.1) | -1.1 (-1.8 to -0.5) | 0.8 (0.1 to 1.6) | 0.5 (0.2 to 0.9) |
| the same, less chance | | | -0.2 (-1.7 to 1.6) | | -1.7 (-2.4 to -1.0) | | |
