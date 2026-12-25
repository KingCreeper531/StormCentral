# The small first try

December 25, 2026, by [RULES.md](RULES.md), with settings fixed before it: learned on every 4th day of 2008 to 2012 (457 runs), scored on every 4th day of
2013 and 2014 (181 runs, 3,299 points each). Only learning years. All numbers: `results/first-try.txt`. Ranges are 90 %.

| Any severe report within 25 miles | Day 3 | Day 5 | Day 7 |
|---|---|---|---|
| Skill against the climate: one number (CAPE times shear) | +3.8 % (1.8 to 5.7) | +3.1 % (1.7 to 4.4) | +1.1 % (0.1 to 2.0) |
| A, weighted sum | +4.4 % (1.7 to 6.9) | +5.7 % (3.4 to 7.9) | +1.9 % (0.6 to 3.1) |
| **B, boosted trees** | **+10.7 % (8.0 to 13.4)** | **+7.5 % (5.3 to 9.7)** | **+3.0 % (1.5 to 4.4)** |
| B, "15 % or more": said, came true | 26, 23 (20 to 25) | 23, 22 (18 to 25) | 21, 16 (12 to 20) |
| B: share of the reports inside it | 44 % | 29 % | 17 % |
| B: days on which it was said somewhere, of 181 | 100 | 75 | 82 |

**It goes on by its own rule:** days 3, 5 and 7 are all above the climate with their whole range.

What it doesn't show, and what went less well:

- It isn't held against SPC's outlooks yet. A skill of 3 to 11 % is small in itself: these are chances, far from saying where and when.
- **High chances came out too high:** at day 3 a mean of 53 % came true 45 times in 100, at day 5 48 % came true 34 times, at day 7 34 % came true 17 times. Few days are behind these (34, 15 and 31).
- **Significant severe weather failed:** the trees were worse than the climate on all three days, the weighted sum no better beyond chance. Too few cases
  for so many inputs. The full run needs a simpler form for it, or leaves it out.
- Weakest in the West and, at day 7, in summer, where the gain could be chance.
- Two years only, one spring each.

Control: the same forecasts against the reports of other days (a year, two weeks or a day earlier or later) are worse than the climate or no better than it, on all three days. That
shows that forecasts and reports are matched by the right days, not more. (It also held forecasts of 2014 against reports of 2015.)

Found later: a few helicity maps in NOAA's files are broken, and this try used them as they were (RULES.md, change 14).

## What the full run needs

Measured: a run with three days ahead passes 380 MB through and takes 9 to 10 seconds on 4 processors.

| | Runs | Hours | Kept |
|---|---|---|---|
| Learning, 2000 to 2014, every 3rd day, six days ahead | 1,827 | 9 to 10 | 7 GB |
| Choosing, 2015 and 2016, every 2nd day | 366 | 2 | 1.5 GB |
| Final count, 2017 to 2019, every day | 1,095 | 5 to 6 | 4.5 GB |
| Today's ensemble, five members, 2021 to 2025 every 3rd day and March to August 2026 | about 800 | 4 to 6 | 3.5 GB |
| Learning and scoring, six days ahead, up to six versions; SPC's outlooks | | 4 to 6 | under 1 GB |

About 24 to 30 hours of machine time in all, nearly all unattended, about 17 GB kept (the inputs, not the members' fields) and 3 TB passing through, all from NOAA's
free archive. It can stop and go on at any run. Used afterwards, a day would cost some 200 MB a member and a minute of work.
