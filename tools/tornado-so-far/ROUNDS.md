# What has already happened

An experiment for the tornado AI: does it help to know what this storm and its neighbours have already done? It isn't a warning and never feeds the app's alerts.

Rules: `../tornado-proof/RULES.md` and `GAIN.md`. Never opened here: closed days, off-limits spans, secret blocks, anything from 2026 on, the 200 compare days. The path compared with is path 1's "net-line" (branch `tornado-tables`, `storms/newer-days.parquet`, column `second`).

**One thing in RULES.md is against part A:** "Never warnings, watches, reports or anything written by a person during the event." The session that gave this task asked for reports all the same, to see what they are worth. So everything is also shown without them, and a version with reports can't go to a proof block unless the keeper changes that rule.

## Plan (2026-12-24 22:08 UTC, before any report was joined to a storm or any number compared with a tornado)

### What is measured
All of it only from inside the storm day (from 12 UTC on), because the day before can be a closed one. A row of the table is one storm at one time, `known`.

**A. Reports** (Local Storm Reports, type TORNADO, Iowa Environmental Mesonet). A report counts from the time in the heading of the first product that carried it, plus 2 minutes (corrected at 22:17 UTC, before any use: the archive's `product_id` names the last product a report stood in, often the evening summary, so the raw texts are read). Reports by "NWS Storm Survey" come hours or days later and drop out by that time alone. Not the time of the event, and never Storm Events.
- A1: 1 if a report known by then lies on this storm's track: within 15 km of where the storm was at the report's event time (its own rows of the table; before the first of them moved back with its motion). Event times at most 3 hours back.
- A2, A3, A4: how many reports of the last 3 hours (event time) known by then lie within 50, 100, 200 km of the storm now, as log(1 + n).

**B. Debris** in the lowest scans of the nearest weather radar (Level III: velocity, reflectivity, correlation coefficient). A file counts from its upload plus 40 seconds.
- B1: size (km²) of gates with correlation below 0.80 and reflectivity of 30 dBZ or more within 3 km of the strongest rotation near the storm, only where that rotation is 15 m/s or more; newest scan, at most 12 minutes old. As log(1 + km²).
- B2: highest B1 of the last 30 minutes.

**C. The storm's own past,** and its neighbours', from path 1's chances alone, no person in it.
- C1: minutes since the storm's first row that day (at most 180).
- C2: highest chance of its rows 30 to 120 minutes ago (log odds; nothing there: the lowest).
- C3: how many separate peaks its chance had in the last 2 hours: above 0.10, with a fall to under half between two.
- C4: mean chance of the last 60 minutes, log odds.
- C5: the neighbours: sum over other storms within 200 km of each one's highest chance in the last 2 hours, as log(1 + sum). What A says, without people.

### The gate, on the 140 choosing days (`chosen-140.txt`)
Rows with a chance of 0.03 or more (a mark needs about 0.4 at 2.7 a day and 0.16 at 8). For each of the 11 numbers: of two storms with the same chance (20 steps), one with a tornado and one without, how often does the one with the tornado have the higher value? 0.5 is nothing.

**A number passes** if the 99% range (10,000 draws of blocks of 5 days) lies above 0.5, or all of it below, **and** the middle value stays on that side without the three days with the most tornadoes by at least 0.02. Shown beside it, deciding nothing: only storms whose tornado hasn't begun, rows of any chance.

If none passes, it ends here.

### After the gate
The numbers that pass go into one regression with the log odds of "net-line", learned in path 1's folds, 3 days clear. At most three versions are compared on the 140 days: all that passed; the same without A; the same without A and B. Each is a try. The best at 2.7 marks a day goes on, and the version without A in any case is shown.

**The one number for the count:** right marks at 2.7 a day, the version minus "net-line", both moved by `at_tornado`, on days that chose nothing (the keeper says which). A gain: 99% range above zero, and above zero without the three biggest days. Beside it: early right marks, found, other numbers of marks, the version without A.

**Tries so far: 0 of 10.** The gate's 11 numbers are listed above; they aren't marks and are counted as looks.

## Changed after the keeper's answer (2026-12-24 22:19 UTC, before the gate has run)
- **Days to count on:** the 280 days of `newer-days.parquet` that aren't among the 140. One version, once. The bar is now the **99.5%** range (GAIN.md, "With more than ten sessions"); still above zero without the three biggest days. Above zero at 90% only: a lead, for the joining session.
- **Reports are out of every candidate.** The one version that is counted has no A. A is measured and shown apart, as research: a report says a tornado was seen, and the truth is made from the same reports.
- **C2 to C5 are taken from the first step's chance (`first`),** which knows no day after 2022, instead of from "net-line", in the gate as well. All else about them stays (the peak bound of 0.10 too).
- **The regression is learned anew** in the folds from path 1's own inputs (`first`, ProbTor, the network's values) and the new numbers, not on top of `second`. The old side is the same regression without the new numbers if its inputs are complete, and `second` as it is beside it.
- **Every result is told apart** by `gain.py`: tornado to come, on the ground, just over.
- **Before debris meets a tornado,** B1 is looked at on the choosing days without any tornado, by distance from the radar.
