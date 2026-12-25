# Sudden rises of lightning and tornadoes: the result

Closed days, opened once on December 24, 2026 (`OPENED.md`), by rules fixed before (`PLAN.md`). 247 days between October 15, 2020 and August 31, 2026, with 3,377 tornadoes. Ranges are 95%, from redrawing five-day blocks. All numbers: `result-closed.json`, the verdict word for word from `verdict.py`. The rules, the programs and every file named here are on the branch [`question-lightning-jump`](https://github.com/KingCreeper531/StormCentral/tree/question-lightning-jump/research/lightning-jump).

## The answer
**Of the 993 tornadoes that could be compared (29 of 100 of all), 49 of 100 came after a sudden jump of the storm's lightning in the half hour before, and 51 of 100 without one.** Other rotating storms had such a jump at the same minutes in 40 of 100 cases.

So jumps are somewhat more common before tornadoes. But so they are in storms without a tornado that resemble the tornado storm in rotation, lightning, size and age. **As a warning sign, a jump is no better than looking for stronger rotation.** NOAA's own tornado probability (ProbTor) is about twice as good as either.

**About half of these tornadoes came without any jump. No jump never means no tornado, so go by the warnings.**

## The four answers
An odds ratio of 1 means no difference.

| Question | Answer | Number | Fake tornadoes |
|---|---|---|---|
| **A.** Do tornado storms jump more than other storms with the same rotation? | **No**, by the rules: a difference of 1.5 or more is ruled out | 1.22 (1.01 to 1.48) | 0.87 (0.82 to 0.92) |
| **B.** Does a storm jump more just before its tornado than in its own earlier half hours? | **Yes** | 1.32 (1.07 to 1.65) | 0.94 (0.76 to 1.14) |
| **C.** Over whole days: are marks for "rotation and jump" right more often than equally many for stronger rotation? | **No**: a gain of 1 of 100 is ruled out | -0.1 of 100 (-0.7 to 0.5) | |
| **D.** Does a jump add to ProbTor? | **No**, by the rules: 1.5 or more is ruled out | 1.12 (0.92 to 1.35) | 0.84 (0.75 to 0.93) |

- **"No" means no large difference.** A small one in A and D isn't ruled out.
- **A:** the look-alike storms (most like the tornado storm in rotation, flash rate, size and age, but without a tornado) measure 1.27 (1.04 to 1.51). Real over look-alikes: 0.96 (0.85 to 1.09). In the made-up data, 1.19 came out even when the jump itself had no effect. With the flash rate accounted for, 1.08 (0.87 to 1.35) is left.
- **B is a yes for more lightning, not for the jump, and a narrow one:** 1.32 where 1.3 was needed, p 0.0106 where 0.0125 was. In the half hour before the tornado 51 of 100 storms had a jump, in their own earlier half hours 40 of 100. With the flash rate accounted for, 0.88 (0.72 to 1.11) is left. In 73 of 100 cases (69 to 76) the storm had more lightning in the half hour before the tornado than in its earlier half hours on average. That it came suddenly adds nothing that could be seen.
- **D:** it can't be said that the jump is "already in" ProbTor. Beside rotation and surroundings without any lightning it doesn't clearly add anything either: 1.12 (0.94 to 1.38).
- "The jump itself goes together with tornadoes" may not be said: none of the three conditions for it holds.

## Whole days
Right means that a tornado of that storm began within 30 minutes. The last three are compared at the same number of marks, about 19 a day (15 to 23).

| Mark | right of 100 |
|---|---|
| a jump in any storm (134 a day) | 0.7 (0.5 to 0.9) |
| a rotating storm (185 a day) | 1.2 (1.0 to 1.4) |
| rotation and jump | 3.9 (3.2 to 4.8) |
| stronger rotation, no lightning looked at | 4.0 (3.3 to 4.9) |
| ProbTor | 7.7 (6.3 to 9.2) |

Every day's marks are in `whole-days.csv`, so this table can be counted again. "Rotating" means here the highest rotation of the last 10 minutes, not 30 as in A, B and D. It was so in the program before the closed days were opened, on both sides of the comparison, but `PLAN.md` didn't say it.

Rotation and jump minus ProbTor: -3.8 of 100 (-4.7 to -2.9). More than 99 of 100 jumps weren't followed by a tornado of that storm within 30 minutes.

## The open days looked better
| | open (78 days) | closed (247 days) |
|---|---|---|
| A | 1.77 (1.31 to 2.36) | 1.22 (1.01 to 1.48) |
| A over look-alikes | 1.37 (1.13 to 1.73) | 0.96 (0.85 to 1.09) |
| B | 1.42 (1.03 to 2.05) | 1.32 (1.07 to 1.65) |
| C, gain of 100 | 0.3 (-0.6 to 1.3) | -0.1 (-0.7 to 0.5) |
| D | 1.49 (1.06 to 2.05) | 1.12 (0.92 to 1.35) |
| A east of 95° W | 2.25 (1.46 to 3.39) | 1.19 (0.95 to 1.56) |
| A west of 95° W | 0.80 (0.29 to 1.81) | 1.35 (0.94 to 2.01) |

On the open days alone A and D would have been a yes, and "it works in the East, not on the Plains" would have been a story. Neither held. That's what closed days are for.

## Which tornadoes and days
| Tornadoes that day | days asked for | used | tornadoes |
|---|---|---|---|
| 0 | 50 | 49 | 0 |
| 1 to 4 | 50 | 49 | 94 |
| 5 to 14 | 60 | 57 | 460 |
| 15 or more | 93 | 92 | 2,823 |

- Of 3,377 tornadoes 993 could be used for A and D (on 173 days, in 115 blocks) and 846 for B (169 days). 766 of the 993 come from days with 15 tornadoes or more, so **A, B and D speak mostly of big days**. Only C speaks of ordinary days.
- **Days with fewer than 15 tornadoes**, as information: A 1.03 (0.63 to 1.74), B 1.52 (1.00 to 2.58), D 0.89 (0.52 to 1.65), from 227 tornadoes (B 195).
- Six days are missing because NOAA's archive lacks their files (`OPENED.md`). They had 51 tornadoes.

| Of 100 | used | all others |
|---|---|---|
| tornadoes (see below) | 998 | 2,379 |
| EF unknown | 14 | 11 |
| EF0 | 30 | 32 |
| EF1 | 40 | 44 |
| EF2 and stronger | 17 | 13 |
| dark (19 to 7) | 33 | 43 |
| west of 95° W | 30 | 27 |
| south of 35° N | 45 | 35 |
| November to March | 31 | 35 |
| 10 minutes or longer | 30 | 25 |

The table has 998 instead of 993 because five times two tornadoes of one storm began in the same minute, and both are in it.

## Checks of A, never in place of the main number
| | odds ratio |
|---|---|
| without the biggest day | 1.22 (1.02 to 1.46) |
| EF1 and stronger | 1.16 (0.92 to 1.42) |
| sun up / dark | 1.21 (1.00 to 1.51) / 1.25 (0.88 to 1.92) |
| GOES-16 / GOES-19 | 1.28 (1.02 to 1.54) / 1.09 (0.81 to 1.65) |
| ProbSevere 2 / 3 | 1.25 (1.03 to 1.49) / 0.89 (0.42 to 2.31) |
| strong rotation only | 1.11 (0.85 to 1.39) |
| jump at least 10 minutes ahead | 1.19 (1.01 to 1.50) |
| without storms that grew by half | 1.29 (1.06 to 1.54) |
| only storms within 500 km | 1.20 (0.98 to 1.52) |
| place accounted for | 1.21 (1.02 to 1.48) |
| only storms that pass 10 flashes a minute | 0.99 (0.78 to 1.26) |
| without days used by other tests | 1.24 (1.05 to 1.52) |
| rotation, surroundings and the ground network's flash density | 1.07 (0.90 to 1.34) |
| rotation not accounted for | 1.67 (1.41 to 2.00) |
| no jump at all, only twice the flash rate | 1.09 (1.01 to 1.18) |
| the ground network's jump (NOAA's own) | 1.28 (1.03 to 1.54) |
| a sudden drop | 1.04 (0.88 to 1.27) |
| each sigma more | 1.04 (0.99 to 1.08) |

Among storms that pass 10 flashes a minute within that half hour, the only ones that can jump at all, nothing is left (0.99).

**Controls.** Jumps dealt out again once: A 1.15 (0.98 to 1.39), B 0.80 (0.63 to 0.99). It should give 1, and B just misses. So, after the result, they were dealt out 200 times (`after.py`): on average A 1.00 and B 0.99, and 95 of 100 deals between 0.85 and 1.17 (A) and 0.81 and 1.18 (B). The single deal for B, 0.797, lies just outside its band. That happens by chance about once in 20 times, and the average shows that the calculation isn't bent.

**The biggest day** (December 15, 2021, 102 tornadoes on storms) was one huge squall line and gives one usable tornado, so leaving it out changes nothing. After the result, the day with the most usable ones (March 15, 2025, 24) was left out instead: A 1.21 (1.00 to 1.48), B 1.36 (1.11 to 1.70), D 1.11 (0.91 to 1.36). No answer changes.

**Lost satellite files:** 158 of 194,168 two-minute steps have no count.

## What was changed or tried
- Everything changed after the open days and before the closed ones is in `PLAN.md` (Changes). Nothing was changed after opening, and nothing was dropped.
- Added after the result, as information only: the 200 deals, the day with the most usable tornadoes, the plain shares for B, the table of whole days (`table.py`).

## The fresh reading
A fresh session read this text and the programs on December 24, 2026 (commit 5a073b5). It worked the verdict out again from the raw numbers with its own program and counted the tornadoes again from NOAA's files: the same. It couldn't work out an odds ratio again from single storms, because those aren't in the repository. Reading the corrected text (commit dcdf0a0), it counted C again from `whole-days.csv` with its own program: the same. The four answers stand. What it found, and what was changed in the text:
- The first sentence spoke of all tornadoes, but only 993 of 3,377 could be compared.
- "Three of four tornadoes" not tested was the plan's guess. It is seven of ten.
- B was called "growing lightning". What was accounted for is how much lightning there is, not that it grows. And a sentence about it stood there without a number.
- Said now, not before: how narrow B is, the band of the 200 deals, the 10 minutes in C.
- Numbers that were in no file are now in `result-after.json` and `who-closed.txt`. While saving them, a mistake turned up: the lost steps had been counted with the days left out (160 of 196,074).

No number that decides anything was changed.

## What wasn't tested
- **About seven of ten tornadoes** (2,384 of 3,377): those of storms younger than 30 minutes, without radar rotation, following another tornado of the same storm within an hour, or on no storm outline (284).
- **Tornadoes nobody reported.** They count as none, mostly where few people live.
- **Squall lines and single storms apart.** The files don't say which is which.
- **Lightning seen from the ground in full** (mapping networks), storms followed by hand, or a jump rule tuned to this satellite. Only the published rule with its published settings was tested. The satellite misses many flashes, mostly on the Plains and in storms with hail.
- **Hail and wind.** The jump was made for all severe weather. Nothing here speaks against that use.
- **What a forecaster makes of it** together with everything else.
- All of this is about what goes together, not about causes.

## Sources that couldn't be opened
Journal articles at journals.ametsoc.org (its site blocks programs), nhess.copernicus.org, agupubs.onlinelibrary.wiley.com, mdpi.com, pmc.ncbi.nlm.nih.gov, ntrs.nasa.gov, louis.uah.edu, shareok.org, goes-r.gov and web.archive.org. What rests on excerpts only is marked in `KNOWN.md`.

## Run it again
`ingest.py closed`, `parts.py closed`, `tracks.py`, `analyse.py sets closed`, `analyse.py result closed`, then `verdict.py`, `show.py`, `who.py closed`, `after.py` and `table.py`. The download takes about 12 hours, the rest about an hour.
