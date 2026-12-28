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
