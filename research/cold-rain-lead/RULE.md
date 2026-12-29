# "An official warning can come any minute" over a winter rain: written before the count (December 29, 2026)

Burlington, Vermont, December 28, 2026, 35 °F, raining for hours. The biggest words on Daily: "Rain or snow near you within the hour, maybe soon ... An official warning can come any
minute. No warning is out for Burlington right now." It's a strong echo without hail or rotation, whose vertical liquid is under 5, in air under 50 °F, with no flash near it: the app already
calls that no storm (`echo`, lib/storm-word). Two questions: does an official warning ever come then, and is it raining or snowing at the place already?

**Known when this was written:** `question-storm-on-its-way` found that this limit loses 4 to 6 of 100 real storms below 50 °F, real meaning lightning, thunder or a report within 10 miles. It didn't
count warnings of the next hour, nor squalls, nor whether it was raining. Nothing of these days has been looked at.

## What is counted

- **Days:** 100 by lot (seed 20261230) of November to March, winters 2019/20, 2020/21 and 2021/22, without the days of the two earlier counts (`storm-over-you`, `storm-on-its-way`). Nothing of
  2023 to 2025, nothing since December 24, 2026. Three moments a day, one by lot in each eight hours.
- **Places:** 10,000 of the lower 48, by lot by where people live (Census block groups 2020).
- **What the page says:** the app's own code (`incomingStorms`, `rainKind`, `lowLiquid`, `overhead`, `passingStorms`) on Iowa State's archive of the storms it reads, as late as they are (3 minutes), with the official
  warnings of that moment, HRRR's temperature at the place, and the satellites' flashes of the 15 minutes before.
  - **E, the sentence in question:** something is on its way within the hour, every one of them is such an echo, none is over the place, no rotating one goes by, and no tornado, thunderstorm, flash flood or squall
    warning holds at the place.
  - **O, other storms** on their way, no warning at the place.
  - **N, no sentence:** nothing on its way or over the place, no warning, under 50 °F. And **R**, those of N where the radar has rain or snow over the place.
- **Already raining or snowing:** Iowa State's national radar picture of the moment has 20 dBZ or more within 2 km of the place. Beside it, deciding nothing: 15 dBZ, and for E the airport's word (the nearest with a
  sensor within 20 km, its report up to an hour old).
- **A warning came:** its area, as first sent or changed, begins to hold at the place within the 60 minutes after the moment. Tornado, severe thunderstorm and flash flood together (**W**); snow squall (**Q**) by itself.
- **Squalls the other way round:** 40 days by lot of all days with a squall warning in these winters, at most 5 warnings of each by lot, looked at 20 minutes before each was sent, at up to 20 places in it: how often did
  E stand there, how often O, how often nothing? This is for judging what would be lost.
- **Ranges:** 1,000 draws of whole days, 95 of 100. If none came at all, the upper end is 3 divided by the number of days with E (the rule of three), as days, not places, are independent.

## What is decided by it

1. **"An official warning can come any minute" goes** from E where W and Q *each* come to under 1 of 100 with the upper end under 2. If Q is over that and W isn't, only a sentence about squalls may stay. If either upper end
   is 2 or more, the sentence stays as it is and the result says that the days don't suffice.
2. **E doesn't lead where it's already raining or snowing**, if in those cases W and Q meet the same bounds by themselves. It keeps its row and its line on the map.
3. **Where it isn't raining yet** it goes on leading, as something does come. Only the sentence of point 1 may go.
4. How often it was raining already is shown. If it was in fewer than 25 of 100 of E, point 2 isn't worth its code, and is only told.
5. **Never touched:** hail, rotation, warned storms, 50 °F and above, storms with lightning or more liquid (O), and whatever isn't known: the temperature, the lightning, the warnings, or whether it's raining.

What is proposed is written to the coordinating session first. Nothing is built before.

# Changed before anything was counted (December 29, 2026, 03:45 UTC)

Iowa State's archive of radar pictures sends one on to a host (`iem.weather.im`) that this machine may not reach. So "already raining or snowing" goes by two others:

- **Radar:** NOAA's own national picture (MRMS, the strongest echo over each spot, from Amazon's open data; the newest at the moment, at most 6 minutes old), 20 dBZ or more within 2 km. It begins in October 2020, so it covers the
  winters 2020/21 and 2021/22; beside it 15 dBZ. **It decides points 2 and 4**, on those two winters.
- **Airports**, all three winters, for E and up to as many places of N drawn by lot on the same moments: the nearest within 20 km that tells rain from snow (AO2), its newest report up to an hour old: something falls or not. Shown beside it.
  If the two disagree on whether point 4's 25 of 100 is reached, the lower one counts.

Points 1 and 3 need neither and are counted on all three winters. By now is known only that 397 moments on 128 days were drawn and that 250 of the satellites' quarter hours are needed for them.

# After the first 100 days (December 29, 2026, 04:10 UTC)

`counted-100.txt`: of 5,801 looks with E on 88 days 4 had a tornado, thunderstorm or flash flood warning within the hour (0.07 of 100, up to 0.19), none a squall warning. But with none at all the upper end is 3 divided by 88 days,
3.4 of 100, and point 1 asks for under 2: by the rule the days don't suffice. The bounds stay. So **every** other day of the three winters that isn't in the earlier counts is taken now (301 more, three moments each, by the same lot),
which leaves nothing to choose, and the whole is judged once, by the same points. The squall days and the airports stay as they are: they decide nothing by themselves (the airports only if they put point 4 under 25).
