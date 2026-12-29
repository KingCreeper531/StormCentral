# "An official warning can come any minute" beside plain rain on its way: written before the count (December 29, 2026)

Boston, December 29, 2026, 07:47 UTC, 47 °F: Daily led with "Storm with rain near you" and "An official warning can come any minute", beside hours of light rain. The entry had 36 to 40 dBZ, a liquid of 0 to 1, no hail, no flash within 50 miles.
It wasn't an `echo` (lib/storm-word), most likely because NOAA's model had 50.1 °F there and the limit is 50. The question isn't that limit: does the sentence hold for plain rain on its way at all?

**Known when this was written:** `cold-rain-lead`, on the cold days below: all storms on their way but echoes had such a warning within the hour at 2.5 of 100 places (1.6 to 3.5), under 50 °F at 0.35 (0.10 to 0.67), echoes at 0.02. Nobody has looked at
weak ones with rain alone by themselves, nor at any warm day for this.

## What is counted

- **Days:** cold: the 401 days of cold-rain-lead with their three moments. Warm: 120 days by lot (seed 20261233) of April to October 2020, 2021 and 2022, without the days of the two earlier counts; three moments a day, one by lot in each eight
  hours. Nothing of 2023 to 2025, nothing since December 24, 2026. The same 10,000 places by where people live.
- **What the page says:** the app's own code on Iowa State's archive, 3 minutes late, with the warnings of the moment and HRRR's temperature, as in cold-rain-lead.
- **L:** something is on its way within the hour; every one of them is told for its rain alone (`rainKind`: level under 2, no hail from half an inch, none unseen in a strong one, no rotation) and under 45 dBZ by all radars' entries of it; nothing of the list
  is over the place, no rotating one goes by; no tornado, thunderstorm, flash flood or squall warning at the place.
- **S:** the same, but with one of 45 dBZ or more among them, all still rain alone. **O:** all others on their way.
- **B, beside it:** places at the same moment that have nothing on its way, over them or going by, no warning, the same side of 50 °F, and lie within 200 km of a place with L. That's the same weather without the line.
- **W:** a tornado, severe thunderstorm or flash flood warning begins at the place within the 60 minutes after. **Q** (snow squall) is shown under 50 °F.
- **Two halves, each judged by itself: 50 °F and above, and under 50 °F.** Under it, echoes by liquid (under 5) are shown apart, without asking for lightning: they have their own rule already.
- Ranges: 1,000 draws of whole days, 95 of 100; for L less B both with the same days. None at all: 3 divided by the days with L.

## What is decided by it, for each half

The sentence goes from L (its line stays, it goes on leading, and "No warning is out for ... right now" stays) if **all** holds:
1. W under 1 of 100, upper end under 2; under 50 °F the same for Q.
2. L less B under 1 at the upper end: no more than beside it.
3. L stands on 60 days or more.

Otherwise it stays as it is. S and O are shown and decide nothing: for them it stays whatever comes out. The bounds don't move after the count.
Never touched: hail, rotation, a storm over the place, a warned storm, a watch for tornadoes or thunderstorms, thunder at an airport nearby or in the forecast, and whatever isn't known.

Shown beside it, deciding nothing: L by month, by 40 dBZ, by a liquid under 5 and 10, by arrival up to 15 minutes; and how many of all W begin at places with L.
