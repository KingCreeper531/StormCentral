# Lows in valleys on dry, calm nights: the plan

Written December 24, 2026, before any of the test days was downloaded or scored.

**Why.** On 123 days already used, our low for tomorrow was 1.7 °F too warm on dry, calm nights at 35 airports west of
100° W above 900 m, and the lean differed between valleys (-1.1 to +3.8). Cold air runs down and collects.

**Forecast corrected.** The app's low as shipped: 1.02 x the National Blend's lowest hour of the day plus what
`us-mix.ts` adds. Issue 13 UTC. For tomorrow, and for three days ahead.

**Measured.** Daily lows of all US airports with hourly reports (IEM daily summaries, about 2,400 airports), and the
SNOTEL and RAWS stations of the other study if I get them. A low that both the Blend and the station's hourly readings
contradict by more than 25 °F is dropped.

**How deep a place lies.** From elevation tiles the map already uses (zoom 8, about 450 m): the place's height less the
mean height around it, within 10 km and within 25 km; and its height above the lowest tenth within 10 km.

**Candidates** (chosen on FIT only; no others are added later):
0. As shipped.
1. A fixed amount off on dry, calm nights west of 100° W above 900 m.
2. An amount that grows with the depth below the surroundings (one of the three measures, at most a straight line with a
   floor and a ceiling), everywhere in the 48 states.
3. As 2, times how dry and calm the night is (chance of rain and the Blend's lowest wind that night, each a ramp).
4. As 3, plus the rule of the other study, if it comes before the choice is made.
The simplest one within 0.01 °F of the best on FIT (left-out days) is taken.

**Days.** FIT: 62 days of the old set. TEST: 91 days, at least six apart, none of them an issue day of any temperature
study here. (Nights near them have been scored before from other mornings, at 177 airports.) 23 of them are since Blend
5.0 in May 2026 and are shown apart.

**Places.** Half of the airports, drawn by a hash of the name, are held out: the choice never sees them. The test is on
the held-out half, on TEST days, opened once.

**Success, all of these:**
- On nights where the rule takes off 1 °F or more, the average miss falls by at least 0.2 °F, and the 90% range over days
  is above 0, for tomorrow and for three days ahead.
- Over all places and nights the miss doesn't grow: the 90% range of the gain isn't wholly below 0.
- No group gets clearly worse by more than 0.1 °F: East, Plains, Rockies, Pacific states, coast; the four seasons;
  above and below 900 m; windy or wet nights; ridge places (higher than their surroundings).
- After it, the lean on those nights is within 0.5 °F of 0.
Otherwise nothing is built, and that is reported.

**If it succeeds.** The depth comes from one small table made once (no request for each visitor). The hours of the night
follow the low as they do now.

## Added on December 24, 2026, still before any test day was scored

- **More places:** 1,840 SNOTEL and RAWS stations (GHCN-Daily lows) with their heights, as a group of their own. The same
  half is held out by the same hash.
- **Candidate 4, exactly:** the other study found that lows are nearer when they aren't moved to the place's height at
  all. Open-Meteo moves them by 0.65 °C per 100 m from its grid's height. Candidate 4 takes that off the lows, and then
  applies the best of 0 to 3 to it. That study used days from December 2025 on at 350 of these stations; its days are in
  `forecast-server/proof/scripts/days.csv` on the branch own-us-forecast. Results are also shown without its days.
- "As shipped" at every station is the Blend's grid value moved by 0.65 °C per 100 m, as Open-Meteo does it.

## Frozen on December 24, 2026, before the test was opened

- Measured lows of airports: IEM daily summaries for the states from AL to ME; for the rest NOAA's GHCN-Daily (official
  stations within 2.5 km), because the IEM service asked for fewer requests. 
- **The rule (candidate 4 on 3):** the low isn't moved to the place's height. Then this is taken off, in °F:
  `A x deep x dry x calm`, with A = 1.75 for tomorrow and the day after and 1.5 from the third day on;
  `deep` = (30 - T) / 90 between 0 and 1, T = the place's height less the mean height within 10 km, in metres;
  `dry` falls from 1 to 0 as the largest six-hour chance of rain of the evening and night goes from 0 to 40%;
  `calm` falls from 1 to 0 as the Blend's mean wind from midnight to 9 AM standard time goes from 3 to 9 mph.
- On FIT, left-out days, airports and mountain stations weighing the same, average miss of tomorrow and day 3: as shipped
  2.929, not moved 2.862, the rule 2.823. Another pair of limits for `deep` (-30 to 60 m) was 0.001 better; this one
  changes flat country less.
