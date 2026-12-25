# LightningCast and ours, side by side

By the rules of `LIGHTNINGCAST.md`. LightningCast is NOAA's and the University of Wisconsin's own published model, version 1.4.4, run here on archived pictures. First ones seen, of 100, on the same ground, 99% ranges. Places at a moment, not storms.

## The answer: the 50 check days
Counted once, 2026-12-25, with nothing changed since the rules (282 times; all lines in `cast-check-days-count.txt`).

| Question | Ours | LightningCast | Difference | Without the 3 biggest days | |
|---|---|---|---|---|---|
| S, its own: a flash seen from space in 60 minutes | 67.4 [65.4 to 69.4] | 65.8 [62.4 to 68.6] | +1.6 [-0.8 to 4.1] | +1.8 [-0.6 to 4.5] | **no difference shown** |
| M, between: a stroke in 60 minutes | 27.4 [24.8 to 30.0] | 26.6 [23.4 to 29.5] | +0.8 [-2.3 to 3.9] | +1.5 [-1.6 to 4.4] | **no difference shown** |
| A, ours: a stroke in 30 minutes | 43.9 [40.1 to 47.8] | 36.8 [32.7 to 40.5] | **+7.2 [3.2 to 11.2]** | +8.0 [4.1 to 11.9] | **ours ahead** |

- **For the next hour LightningCast is as good as ours,** as far as these days can tell. Ours is ahead only for the question it was made for. **So not "better than LightningCast".** Ours was narrowly ahead in S on the open days; that didn't hold here.
- By day (18 to 22 UTC) the 60-minute questions are level: S -1.5 [-3.9 to 1.0], M -0.5 [-4.1 to 3.0]. By night (02 and 04 UTC) ours is ahead in S, +5.6 [2.6 to 9.3]; in M +3.1 [-1.0 to 7.9] shows nothing.
- In A beside them, same days: the MRMS chance 20.1 [18.5 to 21.8], moved along 32.0 [29.0 to 35.0].
- **Places with no flash within 25 km yet** are only 22 of 100 in A (19,887 of 89,231), and there most are missed by everybody: ours 19.0 [14.5 to 24.5], LightningCast 12.1 [9.3 to 14.9], the moved chance 9.6 [6.7 to 12.4]. The 44 of 100 is mostly lightning that spreads, not lightning that begins.
- Our side had been counted on these days before (`RESULT.md`), LightningCast not. The numbers differ a little from there because the days and times differ.

## On the 37 open days (counted 2026-12-25 03:59 UTC, 208 times; all lines in `cast-open-days.txt`)
| Question | Ours | LightningCast | Difference | Without the 3 biggest days | |
|---|---|---|---|---|---|
| S, its own: a flash seen from space in 60 minutes | 66.3 [64.4 to 68.1] | 63.9 [60.9 to 66.4] | +2.4 [0.5 to 4.4] | +2.8 [0.7 to 5.0] | ours ahead, narrowly |
| M, between: a stroke in 60 minutes | 28.6 [26.7 to 30.7] | 27.0 [23.6 to 30.7] | +1.6 [-0.9 to 3.9] | +1.6 [-1.2 to 4.5] | no difference shown |
| A, ours: a stroke in 30 minutes | 45.7 [43.2 to 48.1] | 37.3 [33.2 to 41.4] | +8.4 [5.6 to 11.3] | +9.1 [6.3 to 12.1] | ours ahead |

S is on the ground LightningCast's 50% covers, M and A on that of the MRMS 50%. Not all three: **so not "better than LightningCast".**
- **By day it is level with ours on the two 60-minute questions** (18 to 22 UTC: S -0.9 [-3.1 to 1.9], M -0.3 [-3.5 to 2.6]), with nothing but one satellite's pictures. By night, when two of its four channels are blind, ours is ahead in all three.
- **It is well ahead of the MRMS chance** in all three, and in A also of the moved one: 37 against 33.

## Is it fed rightly?
It said 55 where 36 came, which looked wrong, so it was tested before the check days were counted (`cast_check.py`, one learning day). It was taught "any part of a flash at this spot", our count takes a flash's middle within 10 km. By its own yardstick 14, 35, 55, 75, 97 said were 12, 30, 46, 59, 77 (any part within 4 km) to 21, 47, 67, 84, 99 (within 6 km) come. **So it is fed rightly, and its numbers may not be called too high.** Question S is its question in our measure; its exact one isn't counted here.
