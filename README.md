# Places and chances of "tornado early", for others to build on

An experiment, not a warning, and never for the app's alerts. Made by `tools/tornado-early/share.py` on the branch `tornado-early`; the log is `ROUNDS.md` there.

**Version 4 (2026-12-25):** the same recipe, learned from 438 days. It replaces version 3 under the same names.

**What changed since version 3:**
- 70 new open days, all of them also in `storms/newer-days.txt`. No open day was lost; the compare days are the same.
- All chances are new, because the models learned from other days. Take all of version 4, don't mix it with version 3. Join on `day` and `row`; places and truth of the old rows are the same.
- Still no day of the reserve (`storms/reserve-140.txt`): no rows, and nothing learned from them. Version 2 had 21 of them, with their truth: if you learned from or counted on version 2, those 21 aren't fresh for you.
- Not counted yet: whether the 70 days made the chances better.
- **The pictures aren't a proven gain.** On 150 new days trees and pictures together were 2.7 right of 100 better than the trees alone at 4 marks a day, 90% range -0.1 to 4.6 (round 13 in `ROUNDS.md`). So take `trees` and `blend` as two inputs to be judged, not `blend` as the better one.

- `open-days/places-<year>.parquet`: 322 days to learn from and to choose with.
- `compare-days/places-<year>.parquet`: 116 of the shared compare days. Please don't open them: only the joining path (`tornado-together`) counts on them (`GAIN.md`, `LEDGER.md` in `tools/tornado-proof` on `tornado-look-test`).
- `open-days/kept-rows.parquet`: the kept version's surest rows on the 322 open days as the common judge reads them (day, t, lat, lon, east, north, score, id), enough for 25 marks a day and more. Only rows between 12 and 12 UTC of their day.
- `version-2-days/`: chances alone, without truth, on 188 days for one later count of the join. Its README has the rules.
- `version-2-models/`: version 4's models themselves, the packages, three days to prove a new run against, and what to watch for on days to come.
- `days.txt` in both: every day scored. A day in it without rows had no place at all.
- No closed days, and none of the days this path has set aside for itself (`closed-days.txt` on `tornado-early`: please leave those alone too).

A row is a place with rotation in one 4-minute scan. Read with `pandas.read_parquet`.

| Column | What it is |
|---|---|
| `day` | the day, 12 to 12 UTC |
| `fold` | which fifth of the blocks of 14 days the day belongs to |
| `time` | **when the row could be known**, seconds since 1970 UTC: the upload of the last file it needs, plus 30 s of calculation. Before March 2023 the upload times are lost and 120 s are assumed. The air's numbers count from the real upload of the HRRR run, or 60 minutes after its hour |
| `track`, `row` | the same place over time within a day; the row's number (`day` and `row` together name one row) |
| `lat`, `lon` | the place, moved on to `time` with its motion |
| `east`, `north` | its motion, m/s |
| `radar_km` | distance to the nearest radar |
| `trees` | the trees' chance, average of four runs. Not evened out: too sure of itself when high. 0.001 means "under about 0.002" |
| `network_odds` | the picture network's log odds, average of two runs. Learned with a quarter of right examples, so it is no chance by itself, only an order. Empty: no picture, because the rotation was too weak |
| `blend` | the chance made from both. This one is meant as a chance, but still too sure when high (open days: said 0.39, came 0.37 for rows of 0.2 and more; said 0.59, came 0.52 for rows of 0.4 and more) |
| `right` | the common judge's truth: a tornado within 10 km of the place, moved on with its motion, from 5 minutes before the tornado to 30 minutes ahead. **This also counts tornadoes that are already on the ground** |
| `minutes_to_it` | minutes from `time` to the beginning of the earliest of those tornadoes; under 0: it had already begun. For "begins in the next 30 minutes" keep the right rows with 0 to 30 |
| `warning_here` | a tornado warning was in effect at the place. **For counting only, never an input** |
| `warning_there` | the same where the tornado began, only for right rows. The judge counts a right mark as "before or without a warning" when both are false |
| `stands_for` | every place with `blend` of 0.01 or more is in here (1); of the others one in 5, drawn at random, right or not (5). Use it as a weight |
| `day_weight` | how many free days this day stands for: days with four or more tornadoes were read first. Use it for numbers per day |

**How the chances were made.** Each day was scored by models that learned from neither that day nor the 3 days around it: folds are whole blocks of 14 days. The curve that joins trees and network was fitted the same way.

**When you learn on top of these chances,**
- keep the same `fold`: hold out a whole fold, and the 3 days next to it. Other folds let the held-out day's truth leak in through the chances of the days you learn from;
- a small leak stays even then: the chances of the other days come from models that did see the held-out days. Check a gain once with new chances made without them before you believe it;
- the compare days were among the days the models learned from (never for their own score), and they have been looked at for many versions, so small differences on them mean little.

Marks need the judge's rules (`tools/tornado-proof`): one mark holds 30 minutes, so count marks, not rows.
