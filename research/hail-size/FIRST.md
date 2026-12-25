# The first half (2026-12-25 08:35 UTC, second half still shut)

1,399 days, 13,971 half hours with a report and enough people. All tables: `first.txt`.

| radar | storms | smaller on the ground, of 100 | usual | 1 in 10 above |
|---|---|---|---|---|
| up to 0.75 | 3,765 | - | 0.75 | 1.00 |
| 1.00 | 1,777 | - | 0.88 | 1.25 |
| 1.25 to 1.50 | 3,106 | 83 | 1.00 | 1.50 |
| 1.75 to 2.00 | 2,140 | 88 | 1.00 | 1.75 |
| 2.25 to 2.75 | 1,518 | 94 | 1.25 | 2.00 |
| 3.00 and more | 755 | 97 | 1.75 | 2.75 |

**What I noticed, before the second half:**
- **How many people looked changes the answer a lot.** Where five places or more reported, 1.25 to 1.50 on the radar went with 1.75 as the largest report, and only 32 of 100 were smaller. Such storms are also the bad ones, so this is too high just as the table above is too low. Both are to be told, and **a sentence in the app has to say "reported", not "fell"**.
- The fake test keeps the ground at 1.00 for all classes: what the radar adds shows from 2.25 up, and in the 1-in-10 size.
- The regions differ little, distance hardly at all.
- **3,420 reports of 1.5 inches or more had no listed storm.** Not storms the radar missed: about 2,200 had a storm within 20 km at another radar or a little too far away, and for the rest NOAA's yearly archive has gaps. On three of the worst days (`gap.py`) Iowa State's list, the one the app reads, had a storm within 10 km for 238 of 249 reports, for 209 of them with 1.75 or more.

**Fixed now for the second half:** the same code, unchanged. The table of five places or more is told beside the main one, whatever it shows. The lowest class gets no sentence with a small size in the app, even if it passes.
