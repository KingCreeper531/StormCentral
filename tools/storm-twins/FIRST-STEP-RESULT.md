# The second try ends at its first gate

2026-12-25, by the rules in `FIRST-STEP.md`, pushed before any scan was read. Only open days. The 1,108 closed days are still closed, and the four signs were never looked at. There is no second round.

**Gate 1 failed.** 100 hidden pictures of storms of their own, 35 that made a tornado half an hour later and 65 that didn't. How often a viewer called the rotation false (noise, folding, edge of the data):

| | Tornado storms | Quiet storms | Apart (10 points allowed) |
|---|---|---|---|
| Viewer A | 3 of 35 (9 of 100) | 16 of 65 (25) | **16.0** |
| Viewer B | 3 of 35 (9 of 100) | 12 of 65 (18) | 9.9 |

Both had to be at 10 or less. The viewers are AI, started fresh; they said the same at 83 of 100. Their words were pushed (34c7a7e7) before the key was read.

**Gate 2 is on the edge, and decides nothing any more.** The error of the rotation is 0.44 SD, that of its trend 0.49. On made-up data a sign that does nothing passes in 3.0 of 100 rounds with 88 sets (3 allowed) and in 3.4 with 216. But two radars looking at the same storm disagree by 0.79 SD (33 storms), much more than the scans of one radar show. So the true error is probably larger.

## What it does and doesn't mean
- **We couldn't make the comparison fair a second time.** Quiet storms still have false rotation more often, now 10 to 16 points instead of 24.
- **It isn't proof that the groups differ.** With 35 and 65 storms a gap like viewer A's comes by chance about 6 times in 100, one like viewer B's 25 times. The sentence written beforehand, "storms that later make a tornado already differ half an hour before", says more than these numbers carry. They carry: "we couldn't show that they are alike".
- **Something got better:** a swirl of its own was seen in 54 and 49 of 100 tornado storms and 43 and 42 of 100 quiet ones. In the first try it was 18 of 31 against 13 of 69.

## Why more days wouldn't save it
- **Such storms are rare.** It took 202 open days instead of 50 to find 35. Of 468 tornadoes with a radar at a good distance, 381 had no steady rotation of 10 m/s near the ground in the storm's place half an hour before.
- **There are few partners.** Only 10 of the 35 had a quiet storm of its own within reach at the same moment.
- **The closed days would give about 85 such tornado storms** (estimate, from 39 on all 228 open days that qualify). To see even a doubling of the odds takes about 105, by `SECOND-TRY.md`.

So this ends here, and the closed days stay free for a better question.

## Not tested
Rotation higher up in the storm, squall lines (40 tornadoes and 1,039 quiet rotations were set aside), weaker rotation, times nearer to the tornado, radars nearer than 25 or farther than 100 km, days with fewer than 3 tornadoes.

## Changed or worth knowing
- 202 days instead of 50, as the rules said for the case that fewer than 35 storms are found.
- The quiet storms of moments whose tornado storm wasn't found were let in as pictures, before any picture was drawn. Otherwise there would have been too few.
- The check for false rotation came from line-swirls unchanged. It was made for swirls in lines, so it may fit storms of their own less well.

Files: `near.py`, `near_sets.py`, `near_pics.py`, `near_error.py`, `near-says-A.csv`, `near-says-B.csv`, `first-step-days.txt`.
