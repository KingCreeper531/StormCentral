# How much warning do people get before a tornado? The rules

Written before counting. No warning had been laid over a tornado when this was written. What had been looked at is listed at the end.

Years: 2008 to 2022 only. 2023 and later are closed for this question: not downloaded, not opened, not quoted. "Tornado" means one that began before 2023-01-01 00:00 UTC. The archive is asked for warnings up to that minute only.

## What is known already

Opened and read (the parts on time of day, radar distance and minutes):

- Chamberlain and others 2023 (Weather and Forecasting 38, 773): 3,991 tornadoes in 75 outbreaks, 2008 to 2014. A storm's first tornado had a warning in 71 of 100 cases by day and 62 of 100 by night (sunset to sunrise). The first tornado of a storm is warned less often than later ones.
- Brotzge and others 2013 (Weather and Forecasting 28, 1261): two years. Warned within 100 km of a radar: 78 of 100, farther away: 69 of 100. Minutes hardly differed. F2 and stronger: 92 of 100, weaker: 73 of 100.

Known only from abstracts, search summaries or what the two papers above say about them, because the papers could not be opened from here:

- Brooks and Correia 2018: from 1986 to 2011 more and more tornadoes were warned (about 30 to 75 of 100), and those with a warning had about 18.5 minutes throughout. From 2012 on warnings were shorter, fewer were false alarms, fewer tornadoes were warned, and the minutes fell to about 15.
- Erickson and Brooks 2006: whether tornadoes without a warning go in as 0 minutes decides what the average seems to say. The rise from 5 to 13 minutes was a rise in the share warned, not in the minutes.
- Brotzge and Erickson 2009 and 2010: 26 of 100 tornadoes from 2000 to 2004 had no warning. Weak ones, lone ones, the first of a day and those at night were missed more often, and distance from the radar mattered.
- Krocak and others 2021: the first tornado of a day is warned less often and later.
- Stumpf and Gerard 2021 ("Threats-in-Motion"): people just inside the near edge of a new warning get far fewer minutes than those at its far edge.
- Ashley and others 2008: tornadoes at night kill about twice as often.
- A check of 461 tornado entries of 2014 and 2015 (Donavon and Cogil 2020): 36 had a wrong time or place, many of the times by one or two hours.

So these are **not** new, and the page must not sell them as new: night is worse, far from the radar is worse, weak tornadoes are missed more, things changed in 2012. What may be new is only this: all tornadoes of 15 years instead of outbreaks or two years, minutes along the whole path, the size of the differences at equal strength, and what happened from 2012 to 2022. Even that is said as "we have not found it published", not as "first".

## Data

- Tornadoes: NOAA Storm Events, one file per year (file versions are written down with the results). It gives start and end time and place for each county's piece of a path. The yearly SPC files are used only to compare the number of tornadoes.
- Warnings: Iowa Environmental Mesonet, tornado warnings with every later change of their shape. Severe thunderstorm warnings for one side question. Flash flood warnings are not needed for the main questions and are left out.
- Radars: the NEXRAD sites from the same archive. Hammond, Louisiana, is left out (New Orleans' radar stood at Slidell in these years). Langley Hill, Washington, counts from October 2011.
- People: Census 2010 block group centers.
- Area: the lower 48 states and Washington, D.C. Waterspouts over water are not counted.

## One tornado

1. Pieces in neighboring counties are joined when the next one begins within 3 km and 3 minutes of where and when the last one ended. Each piece has at most one follower and one predecessor, the closest. The joined tornado has its strongest piece's rating.
2. The path of each piece is a straight line from its start to its end. Points are set along it at most 1 km apart, both ends included. The time at a point is worked out evenly between the piece's start and end time.
3. Times in the record are standard time all year. The hours given in the record's zone (for example CST-6) are added.
4. Strength: EF0 and unrated (EFU) together, EF1, EF2, EF3 and stronger. EFU was only used from 2016 on. Before, such tornadoes were mostly EF0.

## What counts as warned

A point is **warned** when the tornado reaches it at time t and the point lies inside the shape of a tornado warning that has been on for at least one full minute at t and has neither run out nor been canceled. The shape is the one valid at t: a point that was cut out by an update before the tornado came is not warned. Severe thunderstorm warnings and watches don't count. No tolerance at the edges.

## Minutes

- The minutes at a point are the time from when the point **came under** warning until the tornado arrived. If warnings followed each other over the point without a break (at most one minute), the first of them counts, since the person has been warned since then.
- Minutes above 60 count as 60, so that a few very long chains don't make the average.
- A point without a warning at t has **0 minutes**. That includes warnings that came after the tornado.
- A tornado's minutes are the average over its points, and its share without warning is the share of its points that had none. Every tornado then counts once, long or short.

Always given together:

- **minutes, with the unwarned as 0**
- **share without any warning**
- as a third number, never alone: minutes only where there was a warning

## Night

By the sun's height at the tornado's start: **day** is sun above the horizon (-0.833 degrees), **night** is sun more than 6 degrees below it (dark). In between is twilight, which is shown apart and is in neither group.

## The three main questions

"Same strength" means: the number is worked out for each of the four strength groups, and the four are then averaged with the shares the groups have among all tornadoes counted.

- **A. Night against day**, same strength.
- **B. Distance to the nearest radar**, same strength: under 30 miles, 30 to 60, 60 to 90, 90 and more. The distance is the average over the path's points. The comparison that counts: 60 miles and more against under 30.
- **C. 2008 to 2022**, same strength, every year shown. Two comparisons count: C1, the years 2012 to 2022 against 2008 to 2011 (the cut is from the published work, so finding it again is a confirmation). C2, the trend within 2012 to 2022, as a straight line, given as the change over ten years.

Each has two outcomes: minutes with zeros, and share without warning. That makes eight main numbers.

## Ranges

- The unit is the day, from 12:00 to 12:00 UTC, so that a night isn't cut in two. Whole days are drawn again with replacement, 2,000 times, with all their tornadoes. The 95% range is given for every number. All counts name tornadoes **and** days.
- Because there are eight main numbers, one is called clear only if its 99.4% range (0.05 divided by 8) leaves out zero.
- Worth telling a person: 2 minutes, or 5 of 100 tornadoes. Clear but smaller is called small. If the 95% range lies wholly inside these bounds, we say there is no difference worth noting. Otherwise, if it isn't clear, we say that we can't tell.

## Wrong times and other faults

The main count takes the record as it stands. Nothing is corrected so that it fits a warning, since that would only ever move tornadoes to "warned".

- Without coordinates, or ending before they begin: left out and counted.
- A piece longer than 2 miles with no duration, or faster than 100 mph: only its start point is used. Counted.
- Wrong by an hour: a check moves every wholly unwarned tornado by 60 minutes both ways and counts how many would then be warned on at least half of their points. The same with 40 and 80 minutes shows how many fit by chance. The surplus is the estimate of wrong hours. The main results are repeated with all that fit at 60 minutes left out.
- Wrong by minutes: everything is repeated with all tornadoes 5 minutes earlier and 5 minutes later.

## Checks, fixed now

Each main number is repeated with: only the warning in force at t, without the chain; only the tornado's start point; night from sunset to sunrise; 5 minutes earlier and later; the suspected wrong hours left out; a tolerance of 1 mile around the shape; the ten days with the most tornadoes left out; EF1 and stronger only; and same strength, part of the country and season together. For C2 also: whole years drawn instead of days.

If a check turns the sign or takes away more than half of a difference, the page says so next to the number.

## Side findings

Everything else, and called that: the four seasons, five parts of the country, strength, first tornado of a day against later ones, start of the path against its end, counting by miles or by people living within 5 km of the path instead of by tornadoes, how long warnings lasted per year, and how many unwarned points had a severe thunderstorm warning. They get 95% ranges and no "clear".

**County map:** a county gets a color only with at least 20 tornadoes touching it on at least 10 different days. The others are gray. Every colored county has its range. A county is called different from the country only if that holds after allowing for the number of counties looked at (10% false discovery rate).

## What this can't show

- Whether anybody heard the warning, was awake, or did something. Only when it was sent.
- Why. Night, distance, kind of storm and region come together, and the kind of storm isn't in these data.
- Tornadoes nobody recorded. Weak ones at night and far from towns are missed most, and a warning is itself a reason to go and look. So the real share without warning is probably higher than any count from this record.
- Better surveys over the years add weak, short tornadoes. That alone can make later years look worse. The EF1 and stronger check is there for it.
- Nothing about false alarms, and so nothing about whether warnings got better or worse on the whole. Fewer false alarms is what was bought with some of the missed ones.

New numbers from this carry the mark "Measured once", since no closed years are opened for it.

## Looked at before writing this

Only the shape of the files: columns and missing values, tornadoes per year and strength, durations and speeds (of 21,188 pieces, 224 were faster than 100 mph and 6 were longer than 2 miles with no duration), that every tornado warning from 2008 to 2013 but one has a shape, and one test download of two days in April 2011 to see the columns. Nothing of it says how much warning there was.
