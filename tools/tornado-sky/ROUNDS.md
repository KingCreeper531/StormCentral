# What lightning and the weather satellite add: the log

An experiment, not a warning. Rules: `PLAN.md`, written and pushed before the result.

## The gate (2026-12-24): nothing stands out, so it ends here
60 open days with tornadoes, places of path 2 (table version 1) with a chance of 0.01 or more: 50,013 rows, 1,687 of them with a tornado that begins in the next 30 minutes. The odds ratio is for one standard deviation more, **at the same chance** of path 2. 1 means: says nothing new. Ranges are 95%, over blocks of 5 days.

| Number | Odds ratio | p after Holm | First and second half of the days | Found 4 times in 5 from |
|---|---|---|---|---|
| Flashes in 10 minutes | 0.97 [0.83 to 1.17] | 1.00 | 1.04, 0.84 | 1.38 |
| Their growth | 1.08 [0.99 to 1.16] | 0.68 | 1.12, 1.00 | 1.16 |
| Mean area of the flashes | 0.92 [0.80 to 1.08] | 1.00 | 0.90, 0.97 | 1.32 |
| Mean energy of the flashes | 0.94 [0.81 to 1.10] | 1.00 | 0.89, 1.05 | 1.33 |
| Coldest cloud top | 0.97 [0.86 to 1.10] | 1.00 | 0.84, 1.27 | 1.25 |
| Its change in 15 minutes | 0.99 [0.91 to 1.08] | 1.00 | 0.94, 1.07 | 1.17 |
| Overshooting | 1.07 [0.93 to 1.23] | 1.00 | 1.13, 0.95 | 1.29 |
| Warm spot | 0.95 [0.82 to 1.10] | 1.00 | 0.92, 1.04 | 1.30 |

To stand out, a number needed a range clear of 1 after Holm, a ratio of at least 1.15 (or at most 0.87) and the same direction in both halves. None has even the first. Path 2's trees were therefore not learned with these numbers, no marks were counted, and **none of the six ideas was used**.

## What this does and doesn't say
- **It could have seen a middling effect** (last column), not a small one. An effect of 1.1 to 1.2 can still be there for most of the eight.
- **A sudden warming of the top** (a collapsing top) shows nothing: 0.99, and this is one of the two numbers measured most sharply.
- **Single numbers in a straight line only.** Several together, or a number that matters only at both ends, weren't tested. Nor were pictures of the cloud top.
- **Only places path 2 already gives 0.01 or more.** About 36 of 100 rows with a tornado in its table lie below that. Whether the satellite could find those isn't answered.

## Checks beside it (`checks.py`, after the result; they decide nothing)
- **Without the chance accounted for** the numbers say little too: coldest top 0.81 [0.71 to 0.94], growth 1.10 [1.02 to 1.18], the ranges of the other six include 1. So it isn't only that path 2 knows it already. Among places that already rotate, the sky hardly tells them apart.
- **With tornadoes already on the ground** (3,040 rows): all eight ranges include 1.
- **More than 100 km from a radar** (376 rows with a tornado): colder tops go with tornadoes, 0.73 [0.58 to 0.98], and smaller flashes too, 0.79 [0.65 to 0.97]. Nearer to a radar neither does (1.02 and 0.93). It fits the idea that the satellite helps where the beam is too high. But these are 2 of 56 numbers looked at in these checks, without a correction, so by themselves they are no finding and not even a lead by `GAIN.md`. Whoever wants to know tries exactly these two, once, on open days not used here.
- **Growth of the flashes nearer than 100 km:** 1.10 [1.04 to 1.20], below the 1.15 set beforehand.
- **By satellite:** GOES-16 as above. GOES-19 has 86 rows with a tornado on a few days, too few to say anything; its ranges aren't to be trusted.
- **Made-up tornadoes** drawn from the chance alone (8 days, before the gate): none stood out, as it should be.

## Data
- **Downloaded:** 67 of the 115 days, then stopped because of the result. The 7 days beyond the gate's were never put beside a tornado.
- **Upload times** are real on all 67 days. A lightning file is there about 40 seconds after it begins, a cloud picture after about 200. On 13 of the days some lightning file came more than 10 minutes late, the latest after 3.4 hours. The real time counts.
- **A slip:** to measure upload delays, the file names and upload times of one hour of 2025-06-10 were listed. That is a closed day. No file of it was opened, nothing about its weather or tornadoes was seen, and no number here comes from it.
- **Missing** isn't zero: with less than 90 of 100 lightning files of a window there is no count.

## If someone goes on
- `get.py` and `columns.py` take any list of free days; `get.py` refuses closed and compare days. A day takes about half a minute of downloading and decoding on 4 cores, for roughly 2.5 GB read and 0.2 GB kept.
- `gate-table.parquet`: the eight numbers at the gate's places, with `day`, `t` (when it could be known), `lat`, `lon`, `east`, `north`, `id`. It is there to check the gate, **not to be joined in**: nothing in it has passed. Lightning counts within 15 km and 10 minutes, clouds within 15 to 40 km at one moment. Empty means that files were missing or, for area and energy, that there was no flash.
- **Live** it would be about 180 lightning files (some 60 to 90 MB) and 12 cloud pictures (some 47 MB) an hour. Decoding took 0.01 s a file and 0.15 s a picture here, so 2 cores and 3.7 GB would do.
