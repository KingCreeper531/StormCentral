# Looking at 54 storms with fresh eyes

Written 2026-12-25 09:13 UTC, before the list or any picture was there. 18 storms are about to have a tornado that our numbers called ordinary, 36 are ordinary, half of these with an official warning. I don't know which. I don't open path 2's folders beyond the list itself, no reports, no warnings, no news of the days. If I recognise a famous day from date and place, I write that beside the storm; it can't be helped, but it can be left out when counting.

## What is drawn, the same for each
A square of 40 km around the storm's marked place, moved with the storm so that it stands still; north is up; the radar's direction is an arrow. Rows: the last low scans up to the marked time (about 30, 20, 10, 5, 0 minutes before, nothing later). Columns: reflectivity, velocity without the storm's motion, spectrum width, correlation coefficient. The second tilt (about 0.9 degrees) of the last scan as well. Fixed colours.

## What I look for
Speaks for a tornado in the next 20 minutes (points):
1. **Couplet** (0 to 25): inbound and outbound side by side across the beam, tight (3 km or less), in the place where it belongs: tip of the hook, notch, or the front of a line. Not at the edge of the echo, not in single gates.
2. **Getting stronger or tighter** from scan to scan, or staying in the same storm-relative place over three scans and more (0 to 20). A jump that comes and goes: 0.
3. **Hook, inflow notch or rear clear slot** at the couplet (0 to 15). For a line: a bulge or a break with a notch at its northern side, a hooked front of the line (0 to 15 as well).
4. **Convergence towards the couplet and strong inflow** ahead of the storm, a sharp velocity edge that bends in there (0 to 10).
5. **Depth:** the same couplet in the second tilt, not far shifted (0 to 10).
6. **Spectrum width** high in the couplet's middle, not everywhere (0 to 5).
7. **Correlation** low in the couplet's middle with strong echo: debris (0 to 15; then a tornado is probably there already). Low with weak echo: nothing.

Speaks against (minus):
- velocity badly unfolded, side lobes or three-body streaks, ground clutter close to the radar (up to -20);
- cold outflow ahead of the couplet: a fine line running away from the storm, inflow cut off (up to -15);
- the couplet broad (over 6 km) and the storm shapeless (up to -10);
- the storm falling apart (up to -10).

## The score
0 to 100: my chance of a tornado in the next 20 minutes, where 33 is what one knows without looking (18 of 54). The points are a guide, not a sum that decides; the number is my judgement, given once, storm by storm in the list's order, and not changed after seeing later ones. Beside it: the seven points, and in words what decided it. Storms without usable pictures get 33 and are named.

## How it is counted (by path 2, with the key)
In how many of 100 pairs of one tornado and one ordinary storm is my score higher: against all 36, and apart against the 18 with and the 18 without a warning. With 18 and 36 the 95% range is about 16 wide to both sides, so only from about 66 on is it clearly better than a coin. **Which of the seven points did it** is counted afterwards and is only a hint, because seven are looked at.

## Added 2026-12-25 09:35 UTC, with the list there and before any picture was opened
The list (tornado-early db0b34b5, `tools/tornado-early/eyes/`) has 48 storms, not 54, and doesn't say how many had a tornado. I keep about a third as what one knows without looking. Only sweeps that began in the 30 minutes up to the marked time are drawn (`draw.py` had 32), and only those finished 25 seconds before it. All 48 have pictures. Path 2's README fixes how it is counted: "something to see" from 65 on with a 90% range above 50. None of the days is closed or a compare day. The answers follow as `answers.csv`: number, chance, main_sign, seen, known.

## The answers
`answers.csv`, all 48, given once in the list's order and not changed. I looked at up to eight pictures in one go and wrote their numbers down together, so within such a group I had seen the next ones. "known: yes" (14 storms) means that from date and region I know the day as one with many tornadoes in the news: March 31, 2023; April 2, May 6, 25 and 26 and July 8 (Hurricane Beryl), 2024; April 2, 2025. While scoring I had marked only 7; I set the mark for all storms of such days at the end, the chances stayed as they were. I don't know of any of these storms what came of it. No trained program was used, the numbers are from the pictures alone. The eight columns at the end are the points of the list above.
