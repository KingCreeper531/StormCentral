# Tornado volume: the whole storm

An experiment. It runs nowhere and never touches official warnings. Rules: `../tornado-proof/RULES.md` and `GAIN.md` on branch `tornado-look-test`. The kept version ("net-line") reads the two lowest tilts; here the full Level 2 volume is read at the storm's place.

## Time and download (2026-12-24, before any outcome was read)
40 random storms of the 140 choosing days with a chance of 0.01 or more, the outcome not loaded: the volumes of about 20 minutes before the moment are 49 MB (22 to 79) in 3 files (2 to 5). Loading takes 0.9 s, measuring 4.3 s of one core. On 4 cores that is 1.4 s a storm. 2 of 40 had no volume at the nearest radar.

## What is published, and how far to trust it
The hosts of the papers (NOAA's repository, NSF, SPC) are closed for this machine, so **only abstracts and search summaries were read, none of the papers.** (Later, after the gate, three were opened: `KNOWN.md`.) Numbers of storms are given where the abstract had them.

| What | Found | Storms | Source |
|---|---|---|---|
| Rotation upright | aligned over height before tornadoes, not aligned without, steady up to 30 minutes ahead | 294 with, 478 without | Homeyer and others 2020, MWR, 10.1175/MWR-D-20-0136.1 |
| Rotation low down | 26 of 100 detected mesocyclones had a tornado; over 40 with a base at 1 km or lower, 15 at middle heights | 5,322 detections | Trapp and others 2005, Weather and Forecasting 20, 680 |
| Area of the ZDR column | quiet storms steadily under 20 km², tornado storms very different from each other; weak tie to strength | 154 with, 44 without | French and Kingfield, NSF 10320172 |
| the same | larger and steadier 25 to 30 minutes ahead | not in the abstract | Van Den Broeke 2020, MWR 148, 1567 |
| Height of the ZDR column | no useful difference in one study (KOUN), falling before tornadoes only weakly supported in another | not in the summary | NOAA 25681 (not certain which of the results it belongs to); Picca, Snyder, Ryzhkov (SPC) |
| From KDP to ZDR near the ground | same distance, other direction: more across the storm's motion before tornadoes | "a large number" | Loeffler and others 2020, GRL, 10.1029/2020GL088242 |

For growing depth, the weak echo region and divergence at the storm's top as signs of a *tornado* no number was found. They are signs of a strong updraft and are tried as such.

## The ten numbers, fixed before any outcome
At the place where the tornado usually is (5 km behind the list's place, 3.7 km right). The picture at a moment holds the newest cut of each elevation whose last ray was 45 seconds old or more; "change" is against the picture 10 minutes earlier. `whole.py`.

| | Number | Expected before a tornado |
|---|---|---|
| depth | longest connected column with 10 m/s or more, km | deeper |
| depth_change | its change | growing |
| mid | mean rotation speed at 3 to 6 km height | stronger |
| vrot_change | change of the mean rotation speed at 1 to 6 km | growing |
| tilt | distance of the rotation at 3 to 5.5 km from the lowest one, km | smaller |
| column | area with ZDR 1 dB above the storm's own middle, about 1 km above the melting level (HRRR forecast), km² | larger |
| column_change | its change | growing |
| overhang | area with 40 dBZ at 4 to 9 km over less than 30 dBZ at the lowest beam, km² | larger |
| cross | from the largest KDP to the largest ZDR: the part to the right of the motion, km | larger |
| top_div | largest rise of speed along the beam above 8 km, m/s | larger |

Left out, so not tested: echo tops (the first step already has them from the storm lists), the ZDR arc by itself, hook, hail core, correlation coefficient, the height of the ZDR column.

How the reader was checked: a made-up vortex of 20 m/s reads 18.9 at every height, ends where it ends, and one turning the other way reads 7 and no depth.

## The gate (rule, pushed before any outcome is compared)
- **Days:** the 140 choosing days. Only 47 of them have a storm that fits, so all are used, not 60.
- **Tornado storms:** 350, one moment each: the row nearest to 15 minutes ahead, 3 to 30 minutes, with a "net-line" chance of 0.01 or more. **Quiet ones:** up to three each from any of the 140 days, never right in their whole life, chance within 0.1 in the logit, distance to the nearest radar within 10 km. 1,346 storms in 339 sets, picked by `sets.py` before any volume was read.
- **It passes if** one of the ten wins 55 of 100 pairs or more in the expected direction, with the 99% range above 50 and more than 50 without the three biggest days; **or** if a line of all ten, on top of chance, network and lowest rotation, wins more pairs on folds it hasn't learned from, with the 99% range of the difference above zero, also without the three biggest days.
- With ten numbers at 99% about 1 useless one in 20 such gates gets through by luck.
- Ranges: 10,000 draws of blocks of 5 days of the tornado storm's day. The quiet storms come from other days, which these ranges don't know; so they may be a little too narrow.
- On made-up numbers a difference of 0.3 standard deviations came out at 60 (99% range 57 to 66), nothing at 48 to 52. So the gate sees middling effects, not small ones.
- **If it doesn't pass, this stops here.** Then no days for counting are asked for.
- **Added before the result, decides nothing** (asked for by the parent session, 22:15 UTC): the same table for tornadoes that were still 10 minutes or more away. If only one or two of the ten pass, only those are named; no new numbers after the look.

## The gate's answer (2026-12-24, 22:43 UTC): passed, by three of the ten
1,335 of 1,346 storms read, 68 GB, 29 minutes. Everything is in `results/gate.txt`, the rows in `results/gate.parquet`.

| | of 100 pairs won | 99% range | without the 3 biggest days | 10 minutes or more ahead (decides nothing) |
|---|---|---|---|---|
| **column** | 61.2 | 52.2 to 66.1 | 59.7 | 58.9 [49.9 to 64.3] |
| **mid** | 59.8 | 54.8 to 64.1 | 60.4 | 58.1 [53.2 to 62.9] |
| **depth** | 57.6 | 52.4 to 62.3 | 58.3 | 55.8 [51.0 to 60.6] |
| top_div | 57.2 | 45.8 to 67.4 | 55.6 | 55.8 [44.9 to 66.9] |
| overhang | 56.5 | 48.4 to 65.3 | 58.5 | 57.6 [49.9 to 66.2] |
| vrot_change | 54.9 | 49.9 to 60.9 | 56.3 | 54.3 [48.7 to 61.5] |
| depth_change | 53.7 | 47.1 to 59.7 | 53.8 | 53.7 [48.5 to 59.7] |
| column_change | 52.1 | 47.2 to 56.4 | 50.0 | 52.1 [45.0 to 56.9] |
| tilt | 50.6 | 43.6 to 57.3 | 50.4 | 52.5 [44.9 to 58.8] |
| cross | 49.9 | 43.0 to 58.5 | 50.3 | 49.5 [43.3 to 57.3] |

- The second way to pass, a line of all ten on top of chance, network and lowest rotation, **didn't**: +10.9 of 100 pairs, 99% range -2.7 to 23.9.
- The two signs with a published direction, upright rotation (`tilt`) and ZDR to the right of KDP (`cross`), show nothing here. The papers looked at supercells; these are all rotating storms of the lists, many of them in lines, and not every storm lets the tilt be measured (73 and 68 of 100).
- The quiet storms come from other days. How much of `column` is the kind of day and not the storm isn't separated here.
- Only these three go on. Winning 58 to 61 of 100 pairs isn't yet a right mark more.

## The plan (2026-12-24, before any mark is counted)
**One version, "net-line and three":** net-line's own seven inputs (first chance, ProbTor, the network's five values) and `depth`, `mid`, `column`, in the same regression (`Line`, c=1.0), the same rows (first chance 0.004 or more), the usual folds, 3 days clear. A missing number counts as the middle one, so a missing tilt says nothing by itself. This is try 1 of at most ten.

**How the three are read** (`days.py`): once for each whole volume of the nearest radar, for storms with a kept chance of 0.03 or more. The level for 2.7 marks a day is about 0.27, so what lies below 0.03 can't become a mark through these numbers. A value counts from the end of the last ray used plus 15 and 30 seconds, and holds until the next one, 12 minutes after the volume's end at most. Between volumes the numbers are therefore the higher tilts of the volume before, while network and ProbTor go on with the newest low scans.

**Step 1, choosing days.** Learned and judged in folds on the 140 days alone, against net-line learned the same way on the same days. If it doesn't have at least 5 of 100 more right marks at 2.7 a day, both at `at_tornado` (middle value), it stops here and no counting day is touched. For a gain that the count could prove, about 13 of 100 are needed (GAIN.md).

**Step 2, the count, once.** Learned in folds on all 420 days, counted on the 280 days that chose nothing, with `gain.py`.
- **The one number: right marks at 2.7 a day, "net-line and three" minus net-line,** both at `at_tornado`. It counts if the 99.5% range is above zero and the middle value without the three biggest days as well.
- Shown beside it, deciding nothing: a tornado still to come, on the ground, just over; before a warning; tornadoes found.
- The network's `n_wide` and `n_chip` for the 280 days aren't in the shared tables. They are asked for only if step 1 passes.

### Changed before anything was counted (2026-12-24, 22:52 UTC), after the keeper read the plan
The reading of the 140 days was stopped after two minutes and begun again; none of its values had been looked at.
- **The scan pattern is part of the rule now.** People choose it, and how closely it spaces its tilts changes `depth` and `mid` a little. So the same volumes are read a second time with only the tilts that every storm pattern has (0.5, 0.9, 1.3, 1.8, 2.4, 3.1, 4.0, 5.1, 6.4, 8.0, 10.0 degrees), each once, repeated low scans left out. **Step 2 passes only if that version also has more right marks than net-line** (middle value above zero, with and without the three biggest days). In step 1 it is shown. It is the same try. On four trial days the two readings agree with a correlation of 0.87 (depth), 0.90 (mid) and 1.00 (column).
- The melting level counts from the forecast file's real upload.
- `same_day.py` shows in step 1 how the three do against quiet storms of the same day. It decides nothing.
- Net-line in step 1 has all five of the network's values, from `storms/whole`. Learned again here it gives the same 177 right marks at 2.7 a day as the kept one. For step 2 they are in `newer-days-extra.parquet`.
- If step 1 passes, its number goes to the keeper before the 280 days are read.
- **Added 22:53 UTC, before any value was looked at** (asked for by the parent session, decides nothing): the same-day comparison also matches the distance to the radar where it can, and shows tornadoes still to come apart from those already down.

## Step 1's answer (2026-12-25, 00:35 UTC): no. It stops here
91 of the 140 days have storms with a kept chance of 0.03 or more: 21,044 values, 141 GB, 102 minutes, no broken volume. 98.6 of 100 rows with a kept chance of 0.1 or more have the three numbers. Everything is in `results/step1.txt`.

**The rule asked for 5 of 100 more right marks than net-line's 177, so 9. There were 8 (4.5 of 100).** One mark short is short: no counting day was read, and the 280 days are untouched by this.

At 2.7 marks a day on the 140 choosing days, learned in folds, at `at_tornado`:

| | net-line | and three | difference [99%] [90%] | without the 3 biggest days [90%] |
|---|---|---|---|---|
| right | 177 | 185 | +8 [-4 to +21] [0 to +16] | +6 [-1 to +13] |
| to come | 79 | 83 | +4 [-3 to +11] [0 to +9] | +4 [0 to +9] |
| on the ground | 82 | 88 | +6 [-4 to +17] [-1 to +13] | +4 [-2 to +11] |
| just over | 16 | 14 | -2 [-10 to +5] [-7 to +3] | -2 [-6 to +2] |
| before a warning or without one | 11 | 10 | -1 [-6 to +3] [-4 to +2] | -2 [-5 to 0] |
| tornadoes found, of 768 | 182 | 197 | +15 [0 to +34] [+5 to +27] | +14 [+4 to +25] |

Tornadoes found wasn't the number named, so its better range decides nothing.

**Shown beside it, deciding nothing:**
- **With only the tilts every storm pattern has:** 180 right, +3 [99% -9 to +16], +1 without the three biggest days. More than half of the small gain goes.
- **Against quiet storms of the same day,** pairs of 100 won [99% range]:

| | to come, all tilts | to come, fixed tilts | already down, all tilts | already down, fixed tilts |
|---|---|---|---|---|
| column | 60.9 [51.9 to 66.5] | 60.0 [51.4 to 65.9] | 54.1 [49.1 to 60.9] | 55.1 [50.1 to 62.5] |
| mid | 55.7 [45.6 to 63.2] | 51.7 [42.6 to 60.4] | 55.5 [48.8 to 65.9] | 51.0 [44.8 to 59.9] |
| depth | 54.3 [44.9 to 60.9] | 50.4 [39.6 to 58.8] | 55.3 [49.6 to 62.7] | 50.1 [45.4 to 55.6] |

- **`depth` and `mid`** show nothing clear against storms of the same day, and close to nothing with fixed tilts. So part of what the gate saw in them may be the kind of day and the storm pattern people chose, not the storm. In the regression `depth` even gets a small negative weight.
- **`column`** holds in both readings, most for tornadoes still to come. But the pairs aren't perfectly even: the tornado storms' net-line chance is itself the higher one in 57 of 100, so a part of its 61 is that.

**Not tested:** `column` alone, or with a different regression. That would be a new version chosen after this look, so a new try with its own rule, written down first. Nothing was tested on days that chose nothing.

## Try 2, the last: net-line and the updraft's column (rule written 2026-12-25, 00:40 UTC, before any of its days is known here)
The parent session offers this one try on open days that another session is adding tonight and that no path has looked at. Nothing of them has been seen here, not even the list. **They are read only if that session and the keeper of the proof both agree.** If they are meant for something else, this doesn't happen.

**Why only this number, honestly:** `column` was picked out of three after looking at the 140 days. That is why the 140 don't count here, and neither does anything they said about it.

**The two versions**
- *net-line:* its seven inputs in the same regression as now, learned on the 420 open days of `newer-days.txt`.
- *net-line and column:* a second regression (`Line`, c=1.0) of just two numbers, the logit of net-line's chance and `column`, learned on the 140 days, where the column has been read. Nothing else, no other shape, no other setting.
- Usual folds. A new day is judged only by models that learned from days of other folds, 3 days clear, in both steps. No version learns from any new day.

**The column:** as in the gate: area within 10 km with ZDR 1 dB above the storm's own middle at that height, in the tilt nearest to 1 km above the melting level (0.3 to 2 km above). **Only from tilts that every storm pattern has, each the volume's first** (`column_f`), so the pattern people choose is out of it and no second reading is needed. Kept chance 0.03 or more, nearest radar within 150 km. It counts from the end of the last ray of the tilt it uses plus 45 seconds and holds until 12 minutes after that. A missing one counts as the middle one. On the 140 days it was timed by the volume's highest tilt used, which is later; that touches only the learning.
- To load less, only the part of each file with that tilt is fetched where possible. The shorter reader first has to give the same values as the full one on some of the 140 days, before a new day is read.

**The days:** all days the other session calls ready and the keeper agrees to, none closed, secret, off-limits, compare or beside the exam unless the keeper says so, none from 2026 on. The list is pushed before the first file is read. No count in between.

**The one number: right marks at 2.7 a day, "net-line and column" minus net-line,** both at `at_tornado`, counted once with `gain.py --listed`.
- **Yes:** the 99.5% range (10,000 draws of 5-day blocks) is above zero, **and** the middle value without the three biggest days is above zero.
- **A lead, not a gain:** the 90% range is above zero and so is the middle value without the three biggest days. It goes to the joining session as that, and isn't tried again here.
- **No:** everything else. Then the whole storm is finished as an idea.
- Shown beside it, deciding nothing: to come, on the ground, just over, early, tornadoes found.

**What the count can see:** on the 140 days the 99% range of a similar difference was about 12 marks to each side, with 177 right. On 342 days, if they are alike, that is about 20 to each side with some 430 right: a gain must be near 5 of 100 to have an even chance of passing. Step 1 had 4.5 of 100 with all three numbers, on days that had chosen them. So a no is the likelier answer, and a no here doesn't show that the column is worth nothing.

## Try 2 isn't counted; the idea is finished (2026-12-25, 01:11 UTC)
- **The days weren't fresh.** Of the 342 days, those since 2023 are part of path 1's own 420, and by the keeper's count 119 of them are among the 140 days that chose `column`. The older ones were partly learned from.
- The 280 other days would have been allowed by the keeper, once. The parent session decided against it: a proof is unlikely there, and those days are worth more to the joining session.
- So nothing was counted for try 2, no file of a new day was read, and **whether `column` alone helps is open, not refuted.** It was the only one of the ten numbers that also held against storms of the same day and with only the tilts every pattern has. The rule above can be used as it is, if days ever come that nobody has seen.

**The shorter reader, `column.py`** (for anyone who needs only one height of the storm). It fetches the end of each file and goes back in steps of a tenth until the tilts just under and just over the height are there. Compared with the full reader on choosing days:

| | full (`days.py`) | end only (`column.py`) |
|---|---|---|
| download, five days | 6.7 GB | 3.7 GB (45 of 100 less) |
| download, eight days | 15.3 GB | 8.8 GB (42 of 100 less) |
| time, five days, 4 processes | 242 s | 197 s |

- Values: on the five days all 937 were found again, 934 the same; three of one storm near KAMA differ by up to 1.3 km², cause not looked for. There are 52 more, because it also accepts a volume a little earlier.
- The full reader also works out the rotation, so the time isn't quite like for like. The many small requests cost most of the time that the smaller download saves.
- Its first version wrongly took an extra low scan in the middle of the file for "the tilt under the height" and lost 242 of 1,971 values on eight days. Whoever copies the idea: check that both neighbouring tilts are there.
