# Lightning: the tries on the open days

Counted 2026-12-25 by `PLAN.md` with `learn.py` and `judge.py`: 150 open days, every day scored by models that hadn't learned from it or the 3 days around it. 419,605 first strokes. Ranges are 99%, blocks of 5 days drawn again. All lines are in `open-days.txt`. **The 60 check days are still closed; frozen since: `final/`.**

**Over the MRMS chance only.** NOAA's LightningCast, made for storms without lightning yet, isn't in a public archive that was found and wasn't compared. So nothing here is "better than NOAA".

**The safety line:** thunder heard means go inside, whatever the number says. A low chance is never "safe".

## A. First strokes in the next 30 minutes, at the ground NOAA's 50% within 10 km covers (0.43 of 100)
| Try | Seen, of 100 | More than the MRMS chance | Without the 3 biggest days | |
|---|---|---|---|---|
| 0. MRMS chance, 50% | 20.0 [18.5 to 21.3] | | | |
| 1. Strokes and flashes, moved on | 40.5 [37.7 to 43.3] | +20.5 [17.0 to 24.2] | +19.9 [16.5 to 23.5] | passes |
| 2. Radar aloft and cloud tops | 38.6 [36.4 to 40.9] | +18.6 [15.8 to 21.6] | +18.3 [15.4 to 21.4] | passes |
| 3. From the storm to the place | 37.2 [34.0 to 40.2] | +17.2 [13.6 to 20.7] | +16.6 [13.2 to 20.3] | passes |
| 4. All three | **46.2 [43.9 to 48.5]** | **+26.2 [23.3 to 29.2]** | +25.9 [23.0 to 28.9] | passes |

**More than half of them, 54 of 100, are still not seen by the best try at this level.**

**Read with it:** "first strokes" are places at a moment, not storms. And about half of the gain needs no learning, see `BEFORE-THE-COUNT.md`: 150 days, same ground, first strokes seen of 100 (places at a moment): the MRMS chance 20.0 [18.5, 21.3]; moved along with the storm, nothing learned 33.7 [31.4, 35.7]; the model 46.2 [43.9, 48.5], more than the moved chance 12.5 [11.2, 13.8].

## B. An honest chance for the place
| Try | Farthest off, 10 to 90, all places | No stroke yet / with one | Brier better than the MRMS chance's curve | than the simple rule's curve | |
|---|---|---|---|---|---|
| 1 | 2.8 points | 2.7 / 2.8 | 42.3 [40.4 to 44.3] of 100 | 36.6 [34.9 to 38.3] | passes |
| 2 | 4.4 | 4.4 / one number only | 32.0 [30.6 to 33.5] | 25.3 [24.2 to 26.4] | passes |
| 3 | 2.2 | **9.8 / 13.6** | 27.2 [24.9 to 29.4] | 19.9 [17.7 to 21.9] | passes as written, **but not honest apart** |
| 4 | **2.6** | 2.5 / 2.9 | **48.0 [46.6 to 49.6]** | **42.9 [41.7 to 44.1]** | passes |

- **Does "60 of 100" come true 60 times?** Try 4: where it said 55, it came 53 [52 to 54]; 65 → 62 [62 to 63]; 75 → 72 [72 to 73]; 85 → 83 [82 to 84]; 96 → 96 [95 to 96]. It says 1 to 3 points too much between 45 and 85, more than chance would. That is inside the 5 points fixed before. The frozen version, learned on fewer days, is further off (`final/RULE.md`).
- **Try 3 shows why the places had to be split:** right in the mean, but where it says 65, places without a stroke yet get 56 [54 to 58] and places with one 70 [68 to 72]. The mean hides it, so on its own it isn't a chance to show anybody.
- A curve on the MRMS chance is right in the mean too, and up to 28.5 points off for places without a stroke yet.

## The gain is large, so it was doubted
Checked after the result (`gain.py`, `there.py`); no new try, nothing changed.
- **Nothing from the future:** every file counts from its real upload, half a minute before "now"; the strokes to be forecast begin after "now". Where an upload time is lost a usual delay stands in: one of about 610,000 files looked at.
- **Is it only lightning the satellite sees already?** No. 80 of 100 first strokes come where it had seen no flash within 10 km in the last ten minutes. Of those the MRMS chance sees 14.8 [13.6 to 15.9], try 4 39.5 [37.1 to 41.8].
- **Is it only the last minutes?** No. Of the 65 of 100 that come 10 to 30 minutes later: 14.6 [13.5 to 15.7] against 38.9 [36.6 to 41.2].
- **Would the distance to the nearest flash do,** nothing learned? It sees 19.9 [19.0 to 20.8], as many as the MRMS chance. No.
- **Missing MRMS grids?** Only 0.5 of 100 first strokes. Without those times +26.5 [23.5 to 29.4].
- **Where most of it comes from:** try 3 uses the MRMS chance itself and the storm's motion, and already gains 17 of the 26. The MRMS chance is made for a storm, not for a place 20 minutes ahead of it. This is mostly a chance for a storm turned into one for a place, not a proof that its makers' forecast of the storm is poor.

## Not tested
- LightningCast; the 60-minute chance; anything outside the 48 states; places farther than 40 km from where people live; times when the radar or the satellite fail.
- "Struck" is the ground network's word, and it misses some strokes.
- Whether the numbers hold on days nobody has looked at. That is what the check days and new days are for.

## No fifth try
None of the four points to one that the plan would need: try 4 passes both outcomes. It is frozen in `final/`, learned from the 93 open days more than 3 days away from every check day.
