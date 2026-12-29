# Winter rain over the place, and more of it on its way: written before the count (December 29, 2026)

`research/cold-rain-lead` counted "Rain or snow near you" (E) only where nothing of the radars' storm list was over the place. On an evening like Burlington's such an echo is often over it as well. There Daily and Radar still
lead with the one on its way, and with "An official warning can come any minute". The question: does the one on its way bring anything there beyond the rain that is falling already?

**Known when this was written:** the result of cold-rain-lead, on these same days, for places without anything over them, and that its data has moments with something over a place. How many, and what came there, nobody has looked at.
Earlier counts: "over the place" (storm-over-you) and "on its way" (storm-on-its-way) lose 2 to 6 of 100 real storms under 50 °F, each by itself.

## What is counted

- **Days, moments, places, warnings, temperature:** those of cold-rain-lead (401 days, winters 2019/20 to 2021/22, three moments a day, 10,000 places). Nothing of 2023 to 2025, nothing since December 24, 2026. The squall moments are left out.
- **V, the case in question:** as E there (under 50 °F, something on its way within the hour, every one of them an echo: liquid under 5, no hail, no rotation, no flash within 20 miles of it in 15 minutes; no rotating one goes by; no tornado,
  thunderstorm, flash flood or squall warning at the place), but something is over the place, and all of that is what the app calls rain or snow there (`overRain`): every one has a top under 15,000 ft, no hail and no rotation
  (`mayBeNone`), the freezing level is under 8,000 ft above the ground, no flash within 10 miles of the place in 15 minutes.
- **U, to compare:** the same over the place, and nothing on its way or going by. So V less U is what the one on its way adds.
- Beside them **E, wet already** (cold-rain-lead's case that gives way now) and **X**: something over the place that isn't only rain by these signs. X stays as it is, whatever comes out.
- If V is there at more than 200 moments, 200 of them by lot (seed 20261231); U and E are taken at the same moments, so that weather and hour are alike.

**What came,** within the 60 minutes after the look:
1. **T, thunder or hail:** a flash seen by the satellites within 10 miles of the place, or thunder reported by an airport within 10 miles, or a report of hail (local storm reports) within 10 miles.
2. **G, gust:** 40 mph (35 kt) or more at an airport within 20 km (gust or peak wind), or a report of a thunderstorm's gust or wind damage within 10 miles; only where the same airport had none in the hour before. A winter storm has gusts
   without any help from an echo, so G is judged by V less U alone.
3. **W** and **Q** as before: a tornado, thunderstorm or flash flood warning, or one for a snow squall, begins at the place.

Ranges: 1,000 draws of whole days, 95 of 100; for V less U both are drawn with the same days. None at all: 3 divided by the number of days with V.

## What is decided by it

V is treated like the case without anything over the place (the sentence goes; it gives way where the nearest airport has rain or snow, as it does now) if **all** of this holds:
1. W and Q each under 1 of 100, upper end under 2.
2. T under 3 of 100, upper end under 5, and V less U under 2 at the upper end.
3. G: V less U under 3 at the upper end.
4. V stands on 30 days or more.

If one doesn't hold, everything stays as it is there. If the days don't suffice, that is said, and it stays too. The bounds don't move after the count.
Never touched: X, hail, rotation, warned storms, a watch, 50 °F and above, storms with lightning or more liquid, thunder at an airport, and whatever isn't known.

Shown beside it, deciding nothing: how often V stands compared with E, V by arrival up to 15 minutes and later, by temperature, and whether an airport within 20 km had rain or snow.

# Added on December 29, 2026, 06:00 UTC, before any outcome was looked at

`look.py` has said how often it stands, nothing else: V at 510 looks at 173 moments on 129 days, before lightning and the freezing level (E had 24,995 on 363 days). With 129 days "none at all" has an upper end of 2.3 of 100, so the bound of 2 for
W and Q couldn't be met whatever came. The bounds stay. So **five more moments a day** on the same 401 days, by lot in each fifth of the day (seed 20261232). As V's are then more than 200 moments, the lot of 200 falls away: **all** moments with V are
taken, for the days are what counts. U is taken at V's moments. E, wet already, is shown from the first three moments a day alone.
