# Lines of storms seen the way forecasters see them: the log

An experiment, not a warning. Rules: `PLAN.md`, pushed before the result (7f1675e, 2026-12-24 22:11 UTC).

## The gate (2026-12-24): nothing passes, so it ends here
98 open days, 60 of them with a tornado at a place on a line. Places of path 2 (table version 2, held-out chances) with a chance of 0.01 or more, at the front of a line at least 100 km long: 32,104 rows, 1,340 with a tornado that begins in the next 30 minutes. The odds ratio is for one standard deviation more, **at the same chance** of path 2. 1 means: says nothing new. Ranges are 95%, over blocks of 5 days.

| Number | Odds ratio | p after Holm | First and second half of the days | Found 4 times in 5 from |
|---|---|---|---|---|
| Shear to 3 km across the front edge | 1.07 [0.86 to 1.30] | 1.00 | 0.94, 1.24 | 1.47 |
| Shear to 3 km along it | 0.97 [0.85 to 1.23] | 1.00 | 1.04, 0.92 | 1.42 |
| Shear to 1 km across it | 1.07 [0.84 to 1.30] | 1.00 | 0.95, 1.22 | 1.49 |
| Out of balance | 1.01 [0.91 to 1.13] | 1.00 | 1.07, 0.94 | 1.22 |
| **Bulge** | **1.17 [1.04 to 1.30]** | **0.085** | 1.19, 1.16 | 1.25 |
| Faster than its neighbours | 1.03 [0.93 to 1.11] | 1.00 | 1.07, 0.99 | 1.19 |
| Rain behind the edge | 0.95 [0.85 to 1.04] | 1.00 | 0.98, 0.91 | 1.20 |
| Distance to the end of the line | 0.96 [0.86 to 1.13] | 1.00 | 0.88, 1.04 | 1.29 |
| How many of the three ingredients | 1.12 [0.98 to 1.27] | 0.80 | 1.04, 1.22 | 1.27 |

The bulge has the size, the direction and both halves, but not the first condition: 0.085 after the correction for nine, and under 0.05 was needed. So path 2's trees were not learned with these columns, no marks were counted, and **none of the ten ideas was used**. The 119 days for the count weren't touched.

The last column is worked out from the real ranges. For the shears it is larger than the plan said with made-up tornadoes (1.47 instead of 1.32 for the first).

## Checks beside it (`checks.py`, after the result; they decide nothing)
- **The bulge hangs on a few days:** without the three days with the most right rows it is 1.09 [0.93 to 1.24].
- **Without path 2's chance accounted for** the bulge says 1.25 [1.09 to 1.40], the three ingredients together 1.15 [1.00 to 1.31]; the ranges of the other seven include 1. So it isn't only that path 2 knows these things already: measured this way, they hardly tell places on lines apart.
- **Of 100 rows, a tornado in the next 30 minutes:** 2.8 where the edge hangs back by more than 5 km, 3.3 up to 5 km back, 4.4 up to 5 km ahead, 5.4 from 5 to 10 km ahead, 5.2 beyond.
- **Where the shear across the edge is 30 knots and more,** the bulge says about the same (1.21 [0.90 to 1.45]) as below that (1.16 [1.02 to 1.31]). So nothing shows that the two work together, but the first range is wide.

These are 13 looks without a correction for them.

## What a person could see on the radar
Where the front edge of a line bulges ahead of its neighbours, a tornado followed within half an hour a little more often than where it hangs back: about 5 against 3 of 100 looks, at places that already rotate. That is only a hint, because much of it comes from three days, and 95 of 100 such looks had no tornado.

## What this does and doesn't say
- **It doesn't say the forecasters' method is wrong.** They look at the wind the radar measures along the line (where the outflow meets the inflow, the jet from behind) and judge a whirl that is there. Here the front edge comes from rain alone, and the wind from an hourly model, averaged over about 27 km, 40 km ahead of the edge.
- **It could have seen middling effects,** for the shears only large ones: the same air lies over a whole line for hours, so 60 days are few cases. An effect of 1.1 to 1.2 can be there for most of the nine, of up to about 1.45 for the shears.
- **The speed against the neighbours is rough:** two pictures 16 minutes apart, and pieces of rain that join or split move the edge by many kilometres.
- **Single numbers in a straight line only,** apart from the count of the three. Trees could use them together; that wasn't tried.
- **Only places path 2 already gives 0.01 or more,** and only lines of 100 km and more of 40 dBZ. Short bows aren't in it.
- **Not measured at all:** crossing boundaries, the jet from behind, the cold air's real strength.

## If someone goes on
- The bulge alone, unchanged (`gate.nine`, number 5), could be asked once more on days not used here, if the proof keeper agrees. It isn't one of the ten ideas and no lead by `GAIN.md`: a gate isn't a count of marks.
- What fits the forecasters' method better is the wind in the raw scans along the front edge. That is another idea and much more reading.
- `gate-table.parquet`: the nine numbers for the gate's rows, to join on `day` and `row` with version 2 of `tornado-tables`. It is there to check the gate, **not to be joined in**: nothing in it has passed.
- `lines.py` takes any list of open days in the shared table: about 20 minutes for 98 days on 4 cores.
