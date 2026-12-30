# The forecast's snow where it's far too warm: written before anything was loaded (December 29, 2026)

San Francisco, 51 °F: "Snow" in the row of hours and "87% chance of rain or snow". Open-Meteo gave code 73 at 10.3 °C. From which temperature on isn't the forecast's snow to be believed,
and between which two is it "rain or wet snow"?

**Known when this was written:** that one answer; Radar's sentence takes snow above 4 °C for rain already, a limit nobody counted. An airport's own snow was counted before
(branch airport-snow-count), the forecast's snow code never. The codes come from the model's frozen share of what falls, so any small share may make "snow".

- **Forecast:** Open-Meteo's archive of its forecasts (`historical-forecast-api`): hourly temperature, weather code, snowfall and precipitation of the best match, and for 2026 of NOAA's National Blend too, whose codes the
  page takes in the 48 states.
- **Days:** *learning* January to April and October to December 2022; *test* January to April and October 1 to December 23, 2026. Nothing of 2023 to 2025, nothing since December 24, 2026.
- **Places:** 240 airports of the lower 48 by lot (seed 32) whose report tells rain from snow (AO2): 80 east of 100° W, 80 between there and the Cascades and the Sierra Nevada (120° W), 80 west of it or as many as there are.
- **An hour** is asked where the best match (or the Blend, by itself) has a snow code (71 to 77, 85, 86) for the hour that ends then. Its temperature is the **colder** one of the forecast's at its two ends.
- **Truth:** what the airport reported in that hour. *Snow*: SN, SG, PL, GS or IC in any report, also with rain. *Rain*: RA or DZ and nothing frozen. Freezing rain apart. Where nothing fell, or it isn't known what, the hour doesn't count (it's shown).
- **Steps** of 1 °C from 0 to 12 and above.

## What decides

1. **"Rain"** instead of snow from the lowest step on from which, in that step and all warmer ones together, it was snow in **under 10 of 100, the upper end under 15**, in the learning year, with 30 hours on 10 days or more.
2. **"Snow" stays** up to the highest step in which it was snow in **at least 50 of 100**, and at least up to 3 °C whatever the count says (heavy wet snow).
3. **Between the two: "rain or wet snow".** If nothing lies between, the word goes from snow to rain at once.
4. **The test year must agree**, for the best match and the Blend each by itself: above the limit of point 1 under 15 of 100. If one of them doesn't, the limit goes up by 1 °C until both do.
5. **No part may lose its snow:** day and night, East and West, below and above 1,000 m. Above the limit each has under 20 of 100, where it has 30 hours; otherwise that part keeps "rain or wet snow" there, or the limit goes up for all.
6. Shown beside it: how often such an hour was snow by the airport's own temperature, and how many hours a winter it is about.

Ranges: 1,000 draws of whole days, 95 of 100. Judged once.

**Never touched by it, whatever comes out:** freezing rain, thunder and hail codes, an airport's own snow (`snowHere`), any official alert.

# Halfway (December 29, 2026, 08:45 UTC), before anything was looked at

Open-Meteo's archive gives so much a day: 1,200 of 1,920 parts are here (`part1.json.gz`: the hours with a snow code, with what the airport reported), the rest come after midnight UTC. Nothing has been counted, and the rule stays.

# After the count, before anything new is loaded (December 30, 2026, 01:55 UTC)

`result.txt`: by the rule as written the limit for both sources together ends at 10 °C, because they have nothing in common. The best match's snow from 3 °C on was snow in 5 of 100 (2022) and 4 of 100 (2026): point 1 to 5 hold for it by itself at 3 °C. The Blend's
snow from 3 °C on was snow in 61 of 100. So one limit for both is the wrong question, and I say that **after having seen the numbers**. What is proposed instead:

- **Best match, lower 48:** snow under 3 °C, rain from 3 °C on (by its own temperature), nothing between.
- **The Blend:** its snow stays, at any temperature.
- **Anywhere and any model that wasn't counted:** rain only from 5 °C on.

**The proof on days nobody has seen:** November and December 2021, the same 240 places, the best match alone. It holds if from 3 °C on it was snow in under 10 of 100, the upper end under 15, with 30 hours on 10 days or more, and from 2 to 3 °C (which stays snow) nothing is decided.
If it doesn't hold, the limit is the 10 °C of the rule as it was.
