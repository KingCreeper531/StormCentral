# The second try's cheap first step: gates 1 and 2

Written 2026-12-25, before any scan was read for it. Agreed: gates 1 and 2 of `SECOND-TRY.md` on 50 open days. The closed days stay closed, the four signs unlooked at. The marks are those of `SECOND-TRY.md`.

## Days
50 days drawn with seed 20261225 from the open spells before 2020-10-14 (`open-spells.txt`; the closed days are of the same years) with 3 tornadoes or more: `first-step-days.txt`, in the order drawn. If they give fewer than 35 tornado storms of their own, days are added in the drawn order until there are 35.
Up to 4 tornadoes a day, drawn, 30 minutes or more apart, each without another one within 40 km in the 2 hours before. Zero is 30 minutes before it begins.

## Finding rotation (`near.py`). It never knows a tornado
At zero, in the lowest scan of every radar within 300 km of the tornado, by the same rule everywhere:
1. The places with the strongest turning (azimuthal shear), 6 km apart, 25 to 100 km from the radar, with 40 dBZ within 5 km.
2. Rotation speed 10 m/s or more, and so in 3 of the last 4 scans 8 m/s or more, followed back with the echo's own motion.
3. **The check for false rotation is the one of line-swirls (`real.py`), unchanged:** ragged wind and gaps mean false. It was set on 240 hidden pictures of other open days, never on an outcome. tornado-ahead's network isn't used: it learned from tornadoes.
4. A storm of its own: not in an echo of 100 km or longer and three times as long as wide (35 or 40 dBZ). The others are squall lines and stay out.
5. Seen by several radars: the nearest one gives the place. The rotation is the mean of the two nearest.

## Only afterwards the outcome (`near_sets.py`)
- **Tornado storm:** the rotation whose place, moved along to the tornado's beginning, is nearest to it, within 10 km.
- **Quiet:** no tornado within 25 km of its moved place from 2 hours before zero to 30 minutes after the tornado, and still 40 dBZ within 10 km at the tornado's time.
- How many tornado storms the detector finds, and why the others are missing, is told.

## Gate 1: hidden pictures
100 storms of their own at zero, half tornado storms, half quiet (if there are fewer than 50 tornado storms, all of them and more quiet ones), mixed. Two viewers (AI, started fresh, told nothing but the rule) each say for every picture: S a swirl of its own, L a band of wind change, N false (noise, folding, edge of the data), M can't tell. Their words are pushed before the key is read.
**Passed if, for both viewers, the share of N differs by at most 10 points between the two groups.** Also shown: S and L in both groups. They don't decide, but if S differs by more than 10 points, that is said beside the result.

## Gate 2: the error of the rotation
As in the first try: from scan to scan, mean of the last 4 scans and trend over 30 minutes, the high end (`scan_error.py`), without reading an outcome. Then the made-up data with exactly these errors (`clogit.py measured`), 1,000 rounds, as many sets as the closed days would give, by their number of tornadoes.
**Passed if a sign that does nothing reaches p below 0.0125 in at most 3 of 100 rounds.**
Shown beside it: how far two radars disagree about the same storm. That is an error the scans of one radar can't show.

## Then
- One gate fails: stop, and that is written down as the end: storms that later make a tornado differ half an hour before, and "what else?" can't be separated from "how strong?".
- Both pass: gate 3 is counted on these days, how many storms the closed days would give, and nothing larger runs before that number is agreed.
- No second round of either gate, no change of a limit after the first count.
