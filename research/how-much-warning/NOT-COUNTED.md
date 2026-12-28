# Night, distance from the radar, 2008 to 2022: planned, not counted

**These three questions were not counted, on purpose** (decided December 28, 2026). The table below says why: the answers are known, or this record can't give them. The full plan stays here with its script (`count.py`, `test_count.py`, `sim.py`, `sim.txt`), so that nobody has to make the trip again. What is counted instead is in `RULES.md`.

No warning was laid over a tornado for this plan. December's count (branch `question-night-warnings`) had done so, and its results were read before this version was written.

Two things to know if somebody takes it up: about 10 of 100 pieces found no partner in SPC's files within 2 km and 14 hours, and the 98.4 of 100 below is among those that did. And part of what is said here about question D is replaced by `RULES.md`.

**Years: 2008 to 2022 only.** Later years are not downloaded or opened here. For the subject as a whole they aren't untouched: December's count used 259 days of 2023 to 2025. Those results are in its tables, so numbers that include them aren't quoted here.

## Can this show anything new?

Hardly, for the three questions as asked.

| | known already | what this count could add | likely answer |
|---|---|---|---|
| **A. night** | Anderson-Frey and Brooks 2021, all tornadoes of 2003 to 2017. December's count: undecided in both halves | about twice December's tornadoes in one count, so a range of about 4 points either way instead of 5 | "can't tell": December's differences were 2 to 4 points |
| **B. radar distance** | Brotzge 2013: worse far away. December: no such thing, rather the reverse | nothing safe: weak tornadoes far out are recorded less often, and that alone can turn the answer round | "this record can't show it" |
| **C1. before and after 2012** | Brooks and Correia 2018, in detail, at each strength | nothing new, a confirmation up to 2022 | "clear" or "can't tell", with four years before 2012 |
| **C2. 2012 to 2022** | published to 2016. Nothing found after that | the years 2017 to 2022 | "can't tell", unless it changed by some 13 points in ten years |

One smaller question is left that this data can answer well and that we haven't found answered: **D, along the way.** It is described below, and it is a proposal. Counting only D, or stopping, are both good outcomes.

## What is known already

**Read (the parts used here):**

- **Brooks and Correia 2018** (Weather and Forecasting 33, 1501), all tornadoes 1986 to 2016. Those warned in advance had 18.8 minutes on average from 1986 to 2011, and 15.6 from 2012 to 2016. The share warned in advance fell to about 50 of 100 in 2013 to 2016. Another 12 of 100 were warned only while on the ground. The minutes hardly depend on strength, the share warned does. They compare October 2007 to 2011 with 2012 to 2016 at each strength, and trace the drop to fewer false alarms being wanted and to warnings of 30 instead of 45 minutes. They also show that counting the unwarned as 0 minutes mixes up "how often" and "how long".
- **Chamberlain and others 2023** (Weather and Forecasting 38, 773), 75 outbreaks, 2008 to 2014. A storm's first tornado was warned in 71 of 100 cases by day, 62 at night (sunset to sunrise). Later ones more often.
- **Brotzge and others 2013** (Weather and Forecasting 28, 1261), two years. Warned within 100 km of a radar 78 of 100, farther 69. Minutes hardly differed.
- **Stumpf and Gerard 2021** ("Threats-in-Motion"): places just inside the near edge of a new warning get far fewer minutes than those farther on. Shown on single storms.

**Read in full or in part for December's count, taken from its `KNOWN.md`:**

- **Anderson-Frey and Brooks 2021**, whole country, all tornadoes of 2003 to 2017. Warned: 60.9 of 100 by day, 73.1 around sunset, 63.5 later at night. The plain share is *higher* at night than by day. Night is worse only against what wind and moisture would suggest (66.8).
- Strader and others 2022: a tornado at night is about twice as likely to kill.

**Known from abstracts and search summaries only:** Krocak and others 2021 (the first tornado of a day is warned less often), Brotzge and Erickson 2009 and 2010 (26 of 100 unwarned in 2000 to 2004), Donavon and Cogil 2020 (36 of 461 entries with a wrong time or place, many by one or two hours).

**December's count** (its places and times of touchdown only, plain shares with 5 minutes or more of warning, first and closed half):

- Night against day with the rest held equal: -3.4 and -2.3 points. Undecided. One minute of error in night's times would undo it (first half two).
- By day under 50 km from a radar 39.8 and 37.6 of 100, beyond 100 km 40.2 and 45.3.
- By day before 2012 52.0 and 53.2, from 2012 to 2018 35.3 and 38.9.

## If the two counts disagree

Both are shown, with what differs between them. The page then says "it depends on how one counts", and gives no answer to that question. December's count isn't replaced by this one.

**It is also the test of the code.** `count.py overlay`, then `count.py old`: the same days up to 2022, only the start point, one warning's own minutes, December's cut of the day. The groups from before 2012 lie wholly inside both counts: they must come within 2 points of December's shares for day and for night. If they don't, nothing else is run until the cause is found.

## Data

- **Tornadoes:** NOAA Storm Events, one file per year. It gives time and place of start and end for each county's piece.
- **Warnings:** Iowa Environmental Mesonet, all tornado warnings with every change of shape. Checked: of about 41,300 warnings one has no shape.
- **Radars:** the NEXRAD sites from the same archive, without Hammond, Louisiana. Langley Hill, Washington, counts from October 2011.
- **Area:** lower 48 states and Washington, D.C. Waterspouts over water aren't counted.

**Checked before any warning was read:**

- *Time zones.* Only CST-6 (14,773 pieces), EST-5, MST-7 and PST-8 occur in the area. None has summer time or lacks a number. Compared with SPC's file by place, 98.4 of 100 pieces agree to the minute. 55 of about 19,000 are off by an hour or more.
- *Number of tornadoes.* 21,163 pieces become 18,350 tornadoes on 2,516 days. Every year is within 3 of 100 of SPC's number, except 2014 (+4.5). There SPC's yearly file lacks some 40 tornadoes of August that Storm Events has. All other months of 2014 agree within 3 tornadoes.

## One tornado

1. Times are turned into UTC first, then pieces are joined.
2. Where the record names the next county, the piece that begins there within 10 km and 15 minutes of the end is the next one. Where it names none, 3 km and 3 minutes count, and the county must be another one. Each piece has at most one before and one after it, the closest. The tornado has its strongest piece's rating.
3. Straight line from start to end of each piece, points at most 1 km apart, time spread evenly, rounded down to the minute.
4. Strength: EF0 with unrated (EFU, used from 2016 on), EF1, EF2, EF3 and stronger.
5. Without coordinates or ending before they begin: left out (9 pieces). Faster than 100 mph, or longer than 2 miles in no time: only the start point is used (243 pieces).

## Warned, and the minutes

- A point is **warned** if the tornado reaches it at minute t, a warning's shape valid at t covers it, and it has been covered for at least one full minute. A warning's last minute counts. Points cut out by an update aren't warned.
- **Minutes:** from when the point came under warning until t. Warnings that follow each other with at most one minute between them count as one. Above 60 counts as 60. Unwarned is 0.
- **One warning only** (a check): from when that warning, in any of its shapes, first covered the point without a break. If several are on, the earliest counts.

For each tornado, the average over its points. Each tornado counts once.

**Four numbers, always in this order:** (1) share with **less than 5 minutes or none**, (2) share with none, (3) minutes with the unwarned as 0, (4) minutes where there was a warning, never alone. Beside them the share whose warning came with the tornado or within 10 minutes after.

**The start point stands beside every number, at the same size.** Minutes averaged along a path grow with a tornado's duration alone, even if the warning was no better. The average duration is given for every group.

## The groups

- **Day:** sun above -0.833 degrees at the start. **Night:** below -6 degrees. **Twilight:** between, always shown, in neither group.
- **Distance:** average over the points to the nearest radar: under 30 miles, 30 to 60, 60 to 90, 90 and more.
- **Seasons:** December to February, March to May, June to August, September to November. **Regions:** west of 100 W, 100 to 92, 92 to 85, east of 85.
- **First of the day:** no earlier tornado within 300 km from 12 to 12 UTC.

## The formulas

- **Same strength:** the mean in each of the four strength groups, averaged with fixed shares, those of all 18,350 tornadoes, twilight included. If a group is empty (in a drawn sample too), it drops out on that side and the others' shares grow in proportion.
- **A** = night minus day. **B** = 60 miles and more minus under 30.
- **C1** = mean of the 11 yearly values 2012 to 2022 minus mean of the 4 yearly values 2008 to 2011. Every year counts alike.
- **C2** = straight line by least squares through the 11 yearly values 2012 to 2022, every year alike, as change over ten years.
- **Region, season and the rest equal too:** a linear regression over the tornadoes with strength, region, season, distance or light, and year as groups. The number is the compared group's coefficient. No cells, so none can be empty.

Main outcomes are the share under 5 minutes and the minutes with zeros: eight main numbers. The share without any warning stands beside, with ranges, but without an answer of its own. (The first version had it as a main number. The share under 5 minutes says more to a person and can be compared with December's.)

## Ranges and answers

- Blocks of five days (12 to 12 UTC, cut at New Year) are drawn again, 20,000 times, seed 20261228. For C within each year. 95% range for every number, 99.4% (0.05 / 8) for the eight.
- **C1 and C2 also with whole years as the unit:** C1 by Welch's formula from the 4 and 11 yearly values, C2 from the scatter of the 11 around the line. Every single year is shown. Four years are few, and the page says so.
- **Clear:** the 99.4% range leaves out zero (for C both ranges), it is at least 5 points or 2 minutes, **and** each of these has the same sign and at least half the size: start point only; EF1 and stronger; without the ten days with the most tornadoes; for A with first of the day held equal; for B and C EF2 and stronger; for C with each year left out once (C1: each of 2008 to 2011). **Small:** the same, but below 5 points or 2 minutes.
- **No difference worth noting:** the 99.4% range (for C both) lies inside 5 points or 2 minutes and doesn't leave out zero.
- **Can't tell:** everything else. That isn't a "no".
- **B never says that people far from a radar are warned as well or better.** If it comes out that way, the page says that this record can't show it, because weak tornadoes far out are recorded less often. Beside B stands the number of tornadoes recorded per area for each distance and strength.

**How wide the ranges will be** (`sim.py`: made-up warnings on the real list of tornadoes, half a 99.4% range):

| | under 5 minutes or none | minutes |
|---|---|---|
| A | 3 points, really about 4 | 0.8, really about 1 |
| B | 3 points, really about 4 | 0.7, really about 1 |
| C1, days / years | 5 / 8 to 11 points | 1.1 / 1.9 to 2.4 |
| C2, days / years | 8 / 10 to 13 points | 1.9 / 2.3 to 3.0 |

"Really": December's real ranges were a third wider than its made-up ones. With nothing put in and years that differ by chance by 3 points, days alone leave out zero for C in 6 to 10 of 100 runs, days and years together in 1 to 2. In 100 runs that can't be told from the allowed 0.6 with certainty. A step of 15 points in 2012 would leave zero out in 76 of 100 runs, a real change of 10 points within 2012 to 2022 in only 16.

## Wrong times

The record stays as it is.

- **One group's times wrong:** for each of the eight, by how many minutes the times of night, of the far group, or of the years from 2012 on would have to be wrong, all one way, for the difference to be gone (C2: growing evenly from 0 in 2012 to the full amount in 2022). It always stands beside the result.
- **Random errors** of up to 5 minutes for each tornado, average of 20 runs. All 5 minutes earlier, all 5 later.
- **Wrong hours:** wholly unwarned tornadoes are moved by every 10 minutes from 180 earlier to 180 later. Shown is the share that would then be warned on half their way. For one and two hours, earlier and later apart and for each group: the surplus over the moves 30 minutes farther out (the most) and over the mean of those 30 minutes farther and nearer (the least), divided by the part of warned tornadoes that stops being warned when moved by 30 minutes.
- Leaving out all that would fit an hour off is called "the most it could change". Beside it as many are left out at random as fit by chance.

**Further checks, shown but without a vote:** one warning only, a mile of tolerance around the shapes, region and season held equal. **The fake:** night and day, near and far are dealt out again 200 times within the same strength, region, season and distance or light. The difference has to vanish.

## D, along the way (proposal)

*When a tornado has been on the ground for ten minutes, how many of the places it then reaches still have less than 5 minutes of warning or none, against the place where the same tornado began?*

- Tornadoes with at least 10 minutes on the ground: 3,650 on 1,152 days. Compared are the start point and the point reached after 10 minutes, for the same tornado. So night, strength, region and recording can't mix into the difference.
- One main number, the difference of the two shares. Blocks of five days, 95% range. Shown for each strength and year.
- That it falls is to be expected. New would be how many are still without warning at that time.
- Tornadoes that last are stronger and better warned, so it holds only for those.
- What a person could take from it: a warning that comes for a place farther on is worth acting on even if none was there at first, and a place on the way is not sure to have one.

If only D is counted, A, B and C aren't. The script for it is written and tested before the "go" for it.

## No county map

50 of about 3,100 counties have 20 tornadoes on 20 different days. One county's share would have a range of some 20 points either way, and the reader's made-up maps with fewer days named a dozen counties as different that weren't. So there is no map by county, and no county or weather office is compared with another. The four regions are shown as a side finding.

## Side findings

Seasons, regions, strength, single years, first of the day: 95% ranges, no "clear", and called side findings. People living along the path, severe thunderstorm and flash flood warnings are left out: they don't answer the question asked.

## What the page may not say

- "People had X minutes." It's tornadoes, not people, and when a warning was sent, not when it was heard.
- "You have X minutes", or any average as time to spare.
- Our minutes beside the Weather Service's or the published 13, 15 and 18.8. They count differently.
- "Warnings got worse or better since 2012", or anything "because of" the change, the night or the distance. Fewer false alarms came with it.
- One county, region or weather office warns better than another.
- Anything about a place being safer, or about not needing to act.

The page begins with the share under 5 minutes or none, and ends with: **A warning means go now, at any hour, in any county. Leave the alerts on your phone loud at night.**

## What this can't show

- Whether anybody heard the warning or did something. Why: kind of storm, night, place and season come together, and the kind of storm isn't in these data.
- Tornadoes nobody recorded. A warning is itself a reason to go and look, so the real share without one is probably higher.
- Better surveys add weak, short tornadoes over the years and may move some from EF0 to EF1. The checks with EF1 and EF2 help, but don't settle it.

New numbers carry the mark "Measured once".

## Before counting

`test_count.py` holds the made-up cases: a path over a time zone line, an update that cuts a point out, a point put back, two warnings at once, gaps of 1 and 2 minutes, a warning in the tornado's minute, empty groups, wrong hours, the answers. All pass. `count.py overlay` refuses to start until a file `go` lies in the data folder. Main calculation, tables and fakes have run once from end to end on made-up warnings.
