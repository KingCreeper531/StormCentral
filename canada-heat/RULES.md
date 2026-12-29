# The airport's temperature for the big number in Canada: the rule

Written on December 29, 2026, 04:12 UTC. Only the two station lists were loaded before; no temperature, no report and no forecast.

**Why.** In the 48 states the page moves its temperature by what the forecast was off at an airport up to 20 km away while rain or snow falls there (`src/lib/aviation/heat.ts`; branch `airport-heat-count`,
research/now-word/heat). That was counted at 26 US places against the National Blend. In Canada the number is another one, Open-Meteo's best match, so it isn't moved. "36° / Freezing rain" stood there beside an airport with 28.

**Places** (`places.json`, all there are, no lot): Environment Canada's hourly stations south of 55° N with an airport 3 to 20 km away, not more than 500 m higher or lower, both working from December 2020 to March 2025: 34 places. Two rows of
one station count once. One the forecast's map doesn't reach, or with under 300 hours, is left out and named.
**Truth:** the station's own hourly temperature (Environment Canada, api.weather.gc.ca), on a line between two full hours. A temperature with a flag isn't used.
**Airport:** its reports as archived by Iowa State. The nearest one of the place's list whose report has a temperature and is up to 75 minutes old. Its air is brought to the place's height, 0.65 °C for 100 m. *Wet*: rain, snow or ice falls by that report.
*After*: it did up to six hours before.
**Forecast now (F):** NOAA's HRRR, its run two hours old, which is what the best match was there; on a line between full hours. **The hours after:** the page's own mix of HRRR and Blend (`near` in `src/lib/canada-mix.ts`).
**Moved (C):** as in the app: F plus what the airport was off when it reported, whole up to two hours after the last rain or snow, fading out until the sixth; nothing from 8 °C on.

**Hours**, by lot (seed 31), looked at 10, 30 and 50 minutes after each:
- *Choosing:* 300 from December 3, 2020, to March 31, 2021, and November 2021 to March 2022; 150 from April to October 2021.
- *Closed:* 300 from November 2024 to March 2025; 150 from April to October 2025. Loaded only after the choice is written down and pushed. Counted once.

**Chosen on the first part, nothing else:** what is left of the difference after 1, 2, 3 and 6 hours. Either the US shares (0.6, 0.5, 0.4, 0.3) or the ones that make the smallest error there (steps of 0.1), and these only if they are better by at least 0.02 °C over
the four hours together. The rest stays as in the US. If C isn't better than F on the first part, with its whole range, it ends there and the closed part stays closed.

**It passes on the closed part when all of this holds** (95 % ranges, 1,000 draws of whole days):
1. November to March, wet or after: C's mean error is at least 0.1 °C less than F's, the whole range above 0.
2. Where C is 1 °C or more from F, C is nearer in at least 55 of 100, the lower end above 50.
3. East and West of 90° W each: no loss (a loss: the whole range on the wrong side and at least 0.05 °C). Without any one place it still holds.
4. Under 0 °C and at 0 °C or more by the forecast, each: no loss.
5. The hours after: the shares are used for an hour only if its error is smaller with them there too, with the whole range above 0. Otherwise that hour isn't moved.

**April to October** is judged by 1 to 3 for itself. If only the winter passes, only the winter gets it.

**Against today's best match.** Since November 3, 2026, that is NOAA's RRFS, not the HRRR. 100 hours by lot from November 5 to December 20, 2026, the same count with the RRFS as F: C must have less error than F in the mean, and no loss. If those files can't be
had, that is said, and nothing is built before it can be counted.

**Shown, never the reason:** freezing rain (how often, F, C and truth), dry weather, 3 to 10 and 10 to 20 km, by the age of the report, the airport's number as reported, and 5 °C or more apart.

If it doesn't pass, the number stays, and the line that tells the airport's temperature beside freezing rain is the answer.

## Added on December 29, 2026, 05:46 UTC, before any error was counted

- **F stands on the place's height**, as Open-Meteo does it: 0.65 °C for 100 m between the HRRR's ground there and the place. Without it, a part of what C wins would only be the height, which the page already has. If the HRRR's nearest point is water or more than
100 m off in height, the land point nearest in height of the nine around it is used, also as there. The Blend, which counts only in the hours after, is taken as it is at its nearest point.
- **The HRRR doesn't reach** Edmonton Blatchford, Clinton, Holland Rock and Prince George: they are left out. 30 places stay.
- The hours by lot are drawn in `scripts/lot.py`, all parts at once and always in the same order.

## The choice, December 29, 2026, 06:06 UTC, before anything of the closed part was loaded

Counted on the first part (`results/choosing.txt`; 448 of 450 hours, two HRRR runs are missing from NOAA's archive; 24 places with 300 hours or more): in winter, wet or after, 1.00 °C off without and 0.71 with the airport, 0.29 less (0.24 to 0.34). It goes on.
**Shares left after 1, 2, 3 and 6 hours: 0.6, 0.5, 0.4, 0.3, as in the US.** The best ones for Canada (0.7, 0.6, 0.5, 0.2) were better by 0.005 °C, not the 0.02 asked for. The same for April to October.
Six places have fewer than 300 hours: at Halifax and St. Catharines the airport doesn't report around the clock, at Gagetown and Valcartier the station has only a part of the hours.

## The closed part, counted once, December 29, 2026, 06:28 UTC (`results/closed.txt`)

450 of 450 hours, 22 places. (The first start broke off before it read a temperature: the reports of October 2024, for rain just before midnight on November 1, weren't loaded. They were, and the same program ran.)
**November to March passes 1 to 4**, and the shares are used for all of the hours after: 1.02 °C off without, 0.72 with the airport, 0.30 less (0.25 to 0.36); nearer in 73 of 100 looks where they are 1 °C or more apart.
**April to October passes 1 to 4**, by less: 1.00 and 0.86, 0.13 less (0.06 to 0.20). Without the place that helps most it is 0.10, just at the mark, and airports 10 to 20 km away gave nothing (-0.02, -0.10 to 0.06). The shares are used after 1 and 2 hours only, not after 3 and 6.
What is left is the check against today's best match, the RRFS.

## The check against the RRFS, details, December 29, 2026, 06:28 UTC, before any of its numbers was read

The RRFS's 3 km map of the 48 states, which ends about where the HRRR's does, so the same 30 places; its run two hours old, its own ground and water. A place needs 67 of the 100 hours (as 300 of 450). Everything else as in the closed part, with the same shares.
**It holds when** C has less error than F in the mean over all looks wet or after, and none of these is a loss (whole range on the wrong side and at least 0.05 °C): all looks, East, West, under 0 °C, 0 °C or more, and each of the hours after. 100 hours are few: a range that
includes 0 isn't a loss, and is told. It can only be counted for November and December; for April to October the RRFS has none yet.

## Against the RRFS, counted December 29, 2026, 06:34 UTC (`results/today.txt`; its "FAILS" are the marks of the closed part, which 100 hours weren't asked for)

100 of 100 hours, 19 places, 41 days. By the letter it holds: 0.73 °C off without, 0.66 with the airport, and no loss anywhere. **But the gain isn't clear:** 0.07 less (-0.01 to 0.15), where the HRRR's was 0.30. The RRFS alone is much nearer than the HRRR was (0.73, not 1.02).
Clear is what is left under 0 °C (0.26 less, 0.15 to 0.36; 32 days) and with an airport under 10 km away (0.18 less, 0.09 to 0.27; 34 days); with one 10 to 20 km away there was nothing (0.02, -0.07 to 0.11). These two were read off after the count, so they are a guess to be tested, not a result.
**So nothing is built on it yet.** The narrower form (under 10 km, or under 0 °C by the forecast) gets its own rule and is counted on hours of January 2027, which don't exist yet. Until then the line beside freezing rain stays the answer.

## A mistake: today's best match is the HRRR, not the RRFS. Written December 29, 2026, before the count below was run

What stands above about "today's best match" was taken from Open-Meteo's documentation, not measured. Asked on December 29, 2026, 08:50 UTC, its best match gave the HRRR's temperatures to the tenth: in six places of the US in all of 44 hours, and in Toronto, Montreal, Winnipeg, Vancouver and Calgary for about 37 hours ahead, then the GFS's.
Since when, or whether it ever was the RRFS, isn't known. And Open-Meteo's RRFS isn't two hours old as counted here: it takes only the run of every sixth hour, and has it nine hours after its start. In use it would be 10 to 15 hours old.

So the check the rule asks for hasn't been made. It is made now, on the same 100 hours, places and marks, with F as follows. (These hours aren't fresh: the airports and the truth in them were used in the count against the RRFS.)
- **H, what the page uses today:** the HRRR, two hours old.
- **L, what it would use if Open-Meteo changes to what its documentation says:** the RRFS as Open-Meteo has it, 10 to 15 hours old, the Blend two hours old.

**It is offered for building for November to March only if, against H and against L each, the gain over all looks wet or after has its whole range above 0, and there is no loss** in East, West, under 0 °C, 0 °C or more, or any hour after that is moved. An hour after whose own range isn't above 0 against both isn't moved.
April to October passed against the HRRR in the closed part; L can't be counted there yet, and that is told beside it. If H or L fails, `JANUARY.md` goes on, with the best match that is in use then.
The same is counted for the US (`../us-heat-rrfs`), by the marks of its `RULE.md`.

## Counted against the HRRR and the RRFS as Open-Meteo has it, December 29, 2026, 09:00 UTC (`results/today-hrrr.txt`, `results/today-late.txt`)

100 of 100 hours, 19 places, 2,098 looks on 41 days, wet or up to six hours after.
- **H, what the page uses today:** 0.71 °C off without, 0.66 with the airport: 0.05 less (-0.02 to 0.12). No loss, but not clear. Clear is again only what is left under 0 °C (0.20, 0.09 to 0.31) and with an airport under 10 km away (0.12, 0.03 to 0.21).
- **L, if Open-Meteo changed to its older RRFS:** 0.91 and 0.67: 0.24 less (0.15 to 0.35), clear everywhere.

**H fails the mark, so nothing is offered for building; `JANUARY.md` goes on.** The answer is the one from before, but the reason given then was wrong: it isn't the new model that is nearer. The HRRR itself was 0.71 off in these hours of November and early December, and 1.02 in the closed winter, which had all five months.
For the page it also means: with Open-Meteo's RRFS in place of the HRRR its temperature right now would be 0.20 °C further off in these hours in Canada, and 0.13 in the US (0.97 and 1.10, `../us-heat-rrfs`).
