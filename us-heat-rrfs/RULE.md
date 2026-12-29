# The airport's temperature in the US: does it still help with the new model?

Written on December 29, 2026, 06:39 UTC, before a report or a forecast of these places and hours was loaded.

**Why.** While rain or snow falls at an airport up to 20 km away, and fading until six hours after, the page moves its temperature by what the forecast was off there (`src/lib/aviation/heat.ts`). That was counted in 2024 against the National Blend alone (1.05 and 0.76 °C off).
The page's number is half the Blend's and half the best match's, and the best match has been NOAA's RRFS since November 3, 2026. In Canada the same method lost most of its gain with it (`canada-heat`).

**Places:** the same 26, with their airports. **Truth:** the place's own hourly reports, on a line between them. **Hours:** the same 100 by lot as in Canada, November 5 to December 20, 2026 (seed 31), looked at 10, 30 and 50 minutes after.
**F, the page's number:** half RRFS, half Blend, both runs two hours old; for the hours after with the page's own shares (`baseShare`). The RRFS on the place's height as Open-Meteo does it. The Blend moved for half of the height between ground and place (the app moves its highs in full and its lows
not at all), with the RRFS's ground, since its own isn't in the files. **C:** F moved as in the app: whole to two hours after the last rain or snow, fading until the sixth, nothing beyond 8 °C, 0.6, 0.5, 0.4 and 0.3 of it left after 1, 2, 3 and 6 hours. The hold at 33 and 37 °F isn't in it; it touched 23 of 2,539 looks.
A place needs 67 of the 100 hours. All looks "wet or up to six hours after"; 95 % ranges, 1,000 draws of whole days.

**It stays as it is when both hold:**
1. C has less error than F over all looks, the whole range above 0.
2. No clear loss (the whole range on the wrong side and at least 0.05 °C) under 10 km, from 10 to 20 km, under 0 °C and at 0 °C or more by the forecast, east and west of 90° W, or in any of the four hours after; and without any one place the mean is still a gain.

**If 1 fails, or 2:** it is narrowed to where it helps. Of the four fields (under 10 km or not, times under 0 °C or not) only those stay whose own gain has its whole range above 0. An hour after with a clear loss isn't moved any more. Then it is counted again on January 2027.
**Freezing rain stays in any case**, whatever the count says, since it's for safety: when the airport reports it, its temperature goes on being used.

**Shown, never the reason:** the same against the RRFS alone and against the Blend alone, freezing rain, dry weather, the airport's figure as reported, each place.

## Counted, December 29, 2026, 06:45 UTC (`counted.txt`): it stays as it is

100 of 100 hours, all 26 places, 1,546 looks on 35 days while rain or snow fell or up to six hours after. **0.99 °C off without, 0.73 with the airport: 0.26 less (0.16 to 0.34).** 1 and 2 hold: no loss under 10 km (0.31 less), from 10 to 20 km (0.22), in the East (0.28) or West (0.20), at 0 °C or more (0.26).
Under 0 °C it isn't clear for itself (0.29 less, -0.04 to 0.61; 14 days only). The hours after: 0.21, 0.14 and 0.09 less after 1, 2 and 3 hours; after 6 not clear (0.03, -0.01 to 0.06).
Freezing rain was reported in 2 looks only: nothing can be said about it. It is November and December: the cold half of the winter, and summer, aren't in it.

Seen beside it, not asked for: in these hours the RRFS alone was 0.90 °C off, the Blend alone 1.29, the page's half and half 0.99. Whether the page should take more of the RRFS for now is a question of its own, with its own rule, and on all hours, not only the wet ones.

## The same with the model the page really has, December 29, 2026, 09:00 UTC

"The best match has been NOAA's RRFS since November 3" was wrong: it is still the HRRR (`../canada-heat/RULES.md`, "A mistake"). Counted again on the same looks, by the same marks:
- **HRRR, two hours old, as the page has it** (`counted-hrrr.txt`): 0.97 °C off without, 0.72 with the airport, 0.25 less (0.17 to 0.32). 1 and 2 hold: **it stays as it is.**
- **RRFS as Open-Meteo has it, 10 to 15 hours old** (`counted-late.txt`): 1.10 and 0.75, 0.35 less (0.23 to 0.46). 1 and 2 hold there, too.

The count above, with an RRFS two hours old, is right for that, but nobody gets it from Open-Meteo.
