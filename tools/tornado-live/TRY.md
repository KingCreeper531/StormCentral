# Trying the live stores, once

Written 2026-12-24, 22:47 UTC, before the start. Allowed by the keeper of the proof (`../tornado-proof/LIVE.md`, part 9), the main session and the user. Today is a closed day, so **only times, sizes, delays, errors and memory** are kept or shown. No chance, place, mark, storm, radar name or number of storms, also not in an error's text: of an error only its kind is kept, and a reason only if it is one of a few fixed words of our own code ("no raw data", "more").

It runs with stand-in models (random numbers in a network of the real shape), so its chances mean nothing. It passes the loop's lock on dates, which is for runs that say something, and it silences error messages, because they could name a radar. It stops by itself after 6 hours, and what it held in memory is deleted.

**What is measured** (`try_live.py`), each as the middle, the 90% mark and the largest:
1. ProbSevere: from the time in the name to the upload; from the upload until it was read here.
2. **The storm lists: from the listed minute until that list was first read here.** The tests assume 7.5 minutes. They are asked for every 2 minutes, as the loop does.
3. Level III: from the scan's start to the upload of the last file needed.
4. Raw radar pieces: from the scan's start to the last ray used, and to the end of the look; and that end against what the tests assume (last upload or last ray plus 15 seconds, then 40).
5. How long a calculation takes, how many were made, the longest gap between two; memory; what came over the line; errors by kind; how far the clock is off.

**What would count as trouble:** more than 1 in 10 lists later than 7.5 minutes; looks later than the tests assume in more than 1 of 10; a gap of over 5 minutes; memory above 1.5 GB; or errors in more than 1 of 50 scans.

**Changed while it ran (2026-12-25, 01:24 UTC):** path 1's session needs the share of lists later than 8, 10 and 15 minutes, and the first program kept only 7.5. So it was stopped, what it had written stays as part one, and part two runs for the rest of the same 6 hours with more shares. Nothing else is different.

**Changed again (01:26 UTC, a few minutes into part two):** path 1 counts its days once more with lists as late as they really are, and needs the delays one by one. Part two was started again and also writes, for each list, its delay and how much of that is at most our own waiting between two requests. Sorted by size, without radar or time of day.

**Changed a last time (02:01 UTC):** the keeper needs to know how much of the delay is Iowa State's own. So beside each list now stands the upload time of the radar's own file with the storm table (NCR) of the same scan, again as seconds after the listed minute and without radar or time. What the half hour before had measured is kept as part two, this is part three. The end stays 05:00 UTC.

## What came out (2026-12-25, written after the end at 05:01 UTC)
It ran in three parts (2.4, 0.5 and 3.0 hours), stopped by itself, and nothing of it is left in memory. **One night only, with a small number of radars, so other days can differ.**

| Trouble would be | Seen | |
|---|---|---|
| more than 1 in 10 storm lists later than 7.5 minutes | **26, 27 and 23 of 100** (parts one, two, three) | **trouble** |
| looks later than the tests assume in more than 1 of 10 | none of 144; in the middle 25 to 29 seconds earlier | fine |
| a gap of over 5 minutes between calculations | longest **300.4 seconds** in part one, 160 and 280 after | **just over, once** |
| memory above 1.5 GB | loop at most 641 MB, decoder 377 MB | fine |
| errors in more than 1 of 50 scans | none in 145 scans; one was asked for too early | fine |

The likely cause of the gap is a late ProbSevere file (not checked for that very gap): such a file came at most 291 seconds after the time in its name (middle 110), was read here within 20 seconds, and a calculation took at most 9.

**The storm lists,** seconds after the listed minute (part three, 1,645 lists; all delays of parts two and three one by one in `try-lists.csv`):

| | Middle | 90 of 100 within | 99 of 100 within | Largest |
|---|---|---|---|---|
| Read here | 384 | 507 | 578 | 703 |
| The radar's own file uploaded | 327 | 426 | 488 | 586 |
| Difference, list by list | 58 | 107 | 118 | 121 |

| Later than so many minutes, of 100 | 7.5 | 8 | 9 | 10 | 12 | 15 |
|---|---|---|---|---|---|---|
| Read here, part three | 23 | 15 | 3 | 0.3 | 0 | 0 |
| Read here, part two (288 lists) | 27 | 10 | 2 | 0.3 | 0 | 0 |
| The radar's own file, part three | 5 | 1.5 | 0.3 | 0 | 0 | 0 |

- **The difference is our own waiting.** The lists were asked for every 2 minutes, and the difference is spread evenly between 0 and 2 minutes, as waiting alone would make it. So Iowa State itself adds next to nothing, at most some seconds.
- What follows: asking more often should bring most of the lateness down to the radars' own (5 of 100 later than 7.5 minutes). Not tried. Reading the radars' own files instead would hardly be faster.
- Part one kept only the middle, the 90% mark and the largest: 395, 475 and **1,427 seconds**. So a list can come 24 minutes late; how many did can't be said for that part.
