# How far, and how long, an airport's word goes on the road

The page of the weather along a drive (`lib/drive/reported.ts`) tells what airports beside the way report right now: ice,
thunder, and snow that isn't light, up to 25 km beside the way and for the part somebody reaches within an hour. Those
limits were a judgment. This counts them.

## The rule, written down before the count

*Days.* The winters 2012/13 to 2021/22, November to March; none of them was used for any rule of this page. From each
winter by the weather service's own ice storm warnings and freezing rain advisories, counted in zones by the day (UTC)
they were issued: the 4 days with the most, at least 3 days apart, and 2 drawn at random from the others with at least 10
zones. For snow, 2 days drawn at random from December to February as well. The seed of the draw is the winter's first year.

*Changed before any report was looked at:* from the winter of 2017/18 on there are no freezing rain advisories of their own
any more (they became winter weather advisories, which are mostly for snow). For those five winters the ice storm warnings
stand alone, and the 2 days drawn are from all the others with any.

*Reports.* Every report of every airport in the 48 states on those days (the archive of the Iowa Environmental Mesonet).
A second airport stands for the road: airport A reports something at a time T, airport B is the place somebody gets to
at T + D, and B's report nearest to that moment, at most 15 minutes off it, says what was there. Pairs more than 500 m
apart in height are left out, as in the app.

*What counts as ice at B.* Freezing rain or drizzle, sleet, or any rain, drizzle or unknown precipitation at 32 °F or
less: many airports can't tell freezing rain.

*What counts as bad snow at B.* Snow that is moderate or heavy, or any with a view of half a mile or less.

*Bands.* 0–10, 10–25, 25–40, 40–60 km; 0–20, 20–40, 40–60, 60–90, 90–120 minutes.

*Decisions.*

1. Distance for ice: up to the end of the last band in which, within the hour, at least one report in three is right,
   with every nearer band as good. One in three is what the page's forecast of "ice likely" is held to.
2. Time for ice: the same with the bands of minutes, within the distance of 1.
3. Snow that isn't light: the same two, for bad snow at B, on the days for snow and ice together.
4. Light snow is told only if at least one report in three of it, within the limits of 3, means bad snow at B, on the days
   drawn for snow alone.
5. The first five winters decide. If the other five say otherwise, the stricter of the two holds.

Told along with it, but without a say: of all times with ice at B, how many had such a report from another airport.

## The days

As drawn by the rule, and what `count.py` reads as `days.json` (`{"2012": {"ice": [...], "snow": [...]}, ...}`):

| Winter | Ice | Snow alone |
|---|---|---|
| 2012/13 | 2012-12-07, 2012-12-28, 2013-01-11, 2013-01-25, 2013-01-27, 2013-02-11 | 2012-12-26, 2013-01-19 |
| 2013/14 | 2013-11-30, 2013-12-20, 2014-01-05, 2014-01-10, 2014-01-30, 2014-02-19 | 2014-01-16, 2014-01-24 |
| 2014/15 | 2014-11-22, 2015-01-02, 2015-01-12, 2015-01-18, 2015-01-29, 2015-02-16 | 2014-12-25, 2015-01-24 |
| 2015/16 | 2015-11-27, 2015-11-30, 2016-01-08, 2016-01-26, 2016-02-16, 2016-02-24 | 2016-02-23, 2016-02-26 |
| 2016/17 | 2016-12-17, 2016-12-25, 2017-01-02, 2017-01-14, 2017-02-16, 2017-03-17 | 2017-01-31, 2017-02-13 |
| 2017/18 | 2017-11-22, 2017-12-15, 2018-02-06, 2018-02-07, 2018-02-20, 2018-02-21 | 2018-01-12, 2018-01-14 |
| 2018/19 | 2018-11-15, 2019-02-04, 2019-02-05, 2019-02-06, 2019-02-12, 2019-02-20 | 2019-01-21, 2019-02-24 |
| 2019/20 | 2019-12-01, 2019-12-16, 2019-12-19, 2019-12-29, 2020-01-11, 2020-01-18 | 2019-12-24, 2020-02-08 |
| 2020/21 | 2020-11-10, 2021-01-01, 2021-02-10, 2021-02-11, 2021-02-14, 2021-02-15 | 2021-01-27, 2021-01-30 |
| 2021/22 | 2022-01-21, 2022-02-03, 2022-02-22, 2022-03-05, 2022-03-06, 2022-03-30 | 2022-02-10, 2022-02-21 |

## What came out (counted once, on December 28, 2026, on all 80 days)

How many reports of one airport were right about another, up to an hour before (light snow on the snow days alone):

| | 0–10 km | 10–25 | 25–40 | 40–60 |
|---|---|---|---|---|
| Ice, 2012/13–2016/17 (these decide) | 44 % | 43 % | 41 % | 35 % |
| Ice, 2017/18–2021/22 | 38 % | 40 % | 40 % | 32 % |
| Snow that isn't light, the first five | 37 % | 32 % | 30 % | 28 % |
| Snow that isn't light, the others | 35 % | 35 % | 34 % | 30 % |
| Light snow, the first five | 5 % | 6 % | 6 % | 5 % |
| Light snow, the others | 12 % | 4 % | 4 % | 4 % |

And by the minutes since the report, ice up to 40 km and snow up to 10:

| | 0–20 min | 20–40 | 40–60 | 60–90 | 90–120 |
|---|---|---|---|---|---|
| Ice, the first five | 44 % | 43 % | 39 % | 36 % | 32.9 % |
| Ice, the others | 41 % | 40 % | 38 % | 36 % | 33.1 % |
| Snow that isn't light, the first five | 43 % | 38 % | 29 % | 23 % | 16 % |
| Snow that isn't light, the others | 39 % | 35 % | 32 % | 24 % | 22 % |

By the rule:

1. Ice counts up to **40 km**: the first five winters would allow 60, the others stop at 40.
2. For **90 minutes**, in both.
3. Snow that isn't light counts up to **10 km** and for **40 minutes**: the first five stop at 10 km, the others at 40.
4. Light snow isn't told.

Of all times with ice at an airport, 22 % had such a report from another one up to 40 km away within the hour before
(11 % up to 25 km): most ice on the way is in no airport's report, and the page can't say that there's none.

*What it doesn't show.* These were days with ice about; on others a report is right less often. An airport stands for the
road, and a road can be salted, shaded or a bridge. "Ice" at the second airport is also rain at 32 °F or less, by its own
thermometer. Thunder wasn't counted.
The app leaves out reports of snow that don't say how far one sees, or come with a clear sky (`isDoubtful`); this count has them.

Two things `count.py` does that the rule doesn't say: each band of minutes is tried at its middle (10, 30, 50, 75 and 105
minutes after the report), and airports less than 0.5 km apart, which are one place, aren't held against each other. A
second count, written from this page alone, came within 1 point for ice on three days, two
of them among these. Ice after 90 to 120 minutes
is so close to a third that other choices could tip it; the shorter time holds.
