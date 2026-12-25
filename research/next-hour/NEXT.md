# What limits the next hour, and is a better version possible?

Written on 25 December 2026, before anything below was measured. The map now runs with `net_a` (TEST.md). Two questions follow from it, with rules for each. Changes after this are listed at the end, with their reason. "No" is an answer too.

## 1. What limits it most: movement, or growth and decay?

**The idea.** Take the network's chances as they are and give them, one at a time, a piece of the truth nobody can have in advance:

- **movement**: each neighborhood's chances may be shifted, up to 40 km each way, to where they fit best what came;
- **growth and decay**: each neighborhood's chances may be raised or lowered together (one number added to the log odds) so that they fit best what came;
- **both**, the shift first.

Whatever improves the score more is what the chances lack more. What neither cures is detail smaller than the neighborhood: which cell, which shape.

**Fair to both.** Both corrections vary equally smoothly (a Gaussian window), at three sizes, 25, 50 and 100 km (standard deviation). Movement gets two numbers per place, growth one per threshold, so a win of growth is not due to more freedom, and a win of movement may be, which is said if it happens. The shift is the same for 20 and 35 dBZ, as echo is carried together. After each correction the chances are counted anew (isotonic), on half of the days and used on the other half, so that a sharper picture isn't punished for having been careful before.

**A second look at movement that never sees the score**: the same chances carried with the motion measured afterwards from the later scans (Lucas-Kanade between 0, 10, 20 ... 60 minutes), in place of the motion known at the start.

**A second look at growth**: only one number for squares of about 200 km.

**A check of the tool**: a made-up truth, moved by a known shift or grown by a known amount, has to be blamed on the right cause.

**Days**: the 26 choose days of 2025, 8 starts a day. Nothing is claimed about skill from them.

**Measure**: by how many percent the Brier score falls, at 20 and 35 dBZ, at 10, 20, 30, 45 and 60 minutes. Ranges: 95 %, whole days drawn 2,000 times.

**Verdict**, per threshold, for the 60 minutes: growth and decay limit more if its fall minus the fall by movement is above zero with its whole range at all three sizes; movement if below zero at all three. Otherwise "about even", with the numbers.

## 2. A next version

Growth can't be read from four pictures of the lowest echo alone. Free data that may know more, all of it in NOAA's public buckets both today and in the training years:

- MRMS: the strongest echo at any height (now and 20 minutes before), water in the column (VIL), echo at the height of -20 °C, lightning strikes of the last 15 minutes;
- NOAA's HRRR weather model, the run that starts one hour before the hour of the start (it's out by then): its rain now and an hour ahead, energy for storms (CAPE) and the lid on it (CIN), moisture, and strongest updraft.

**Two networks are trained on the same pieces, in the same order, for the same time**: `twin` (what `net_a` sees) and `more` (the extra data too). The same shape and size apart from the first layer. That keeps the two reasons for a gain apart: more data to see, or longer training. In training the extras are sometimes missing, because one day they will be.

**Days**

| Set | Days | What for |
| --- | --- | --- |
| Train | the same as before, 2021 to 2024 | learning, counting |
| Choose 2 | every 14th day, 2025-01-15 to 2025-12-17 (25 days), never scored before | choosing, cut-offs |
| Prove 2 | every 10th day, 2026-01-04 to 2026-12-20 (36 days), never downloaded before | opened once, only if the rules below are met on Choose 2 |

The proof days lie five days from the nearest day of the first proof, so they are other weather, though the same year.

**Clearly better** means all of these, `more` against `net_a` as it runs today, within the hour unless said otherwise:

1. At the same share of false alarms (both cut-offs fixed on Choose 2) it catches at least 2 of 100 more of the rain **and** at least 4 of 100 more of the storms (35 dBZ), both ranges wholly above zero. Less than that nobody would notice on a map.
2. Its Brier score is better at 20 and 35 dBZ, whole ranges.
3. It never loses: Brier score at any lead at 20 or 35 dBZ, or within the hour in any season or region (a whole range on the bad side is a loss).
4. New storms (35 dBZ, 60 minutes, more than 40 km from any other): CSI better, whole range.
5. Honest: said against came within 5 points at every step that counts, as in TEST.md, B.
6. With every extra missing it isn't worse than `net_a` by more than 1 % in the Brier score within the hour at 20 or 35 dBZ.
7. It can run where `net_a` runs: at most twice the computing time, at most 500 MB of memory and at most 1.5 GB of downloads a day.

If one is missed on Choose 2, the proof days stay closed, and the report says "no" and what came closest. If all are met, weights, cut-offs and tables are pushed first and the proof days opened once. Whatever they show stands.

## Changes

- Question 1, before any real day was measured: the check with made-up truths blamed the right cause at 50 and 100 km (`limits.py check`), but it also showed that a known truth helps even where the chances are exactly right and only chance decides, and growth a little more than movement. So the same is worked out for every start with such a made-up truth, at 30 and 60 minutes, and taken off. The verdict uses the difference less chance.
- Question 2, before anything was trained: starts are at half past, the model's hours are full ones. So its rain is taken at three times, 30 minutes before the start and 30 and 90 minutes after, in place of "now and an hour ahead".
- Question 2, before anything was trained: what "within the hour" means for the new network is counted on the first choose days of 2025 (8 starts a day), not on training days: it learns longer from those, and might look surer there than it is. `net_a` keeps the table and cut-offs it runs with. `next.py` holds the rules as code.
- Both networks begin with `net_a`'s numbers and go on learning. What's new to `more` counts nothing at first.
- Question 1, after its numbers were seen: the chance taken off depends on how smooth the made-up truth is, and it was too smooth. `limits.py spots` was added to show it. The verdict by the letter stands beside the corrected one in results/limits-2025.md.
- Question 2, before the networks were trained: two numbers are reported too and decide nothing, because they're what people notice. How often it rains where the map says 60 % or more, and how many minutes ahead a storm is told on average that comes to a place with nothing of 35 dBZ within 40 km at the start (`next.py`, both at the cut-offs of rule 1).
