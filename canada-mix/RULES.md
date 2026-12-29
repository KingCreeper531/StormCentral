# The US mix for Canada: the rule

Written on December 29, 2026, 01:02 UTC, before any of the days and places below was loaded.

**Why.** In the 48 states the app mixes NOAA's National Blend with Open-Meteo's best match (`src/lib/us-mix.ts`). In Canada it shows the plain best match, although the Blend's map
reaches over the south of the country. On 30 days from September to December 2026, at 39 stations in 20 big cities, the same mix was nearer: tomorrow's high 1.97 instead of 2.49 °F, a week ahead 4.10
instead of 5.27. That was found by looking, so it proves nothing yet.

**What is tested:** the mix exactly as it is for the US (`STEPS`, highs with their fade in the cold, lows without a move to the place's height). Nothing is fitted to Canada. Without the
valley rule and without today's special part, which need more than these files have.
**Against:** Open-Meteo's best match, which is what people in Canada see today.

**Test A: today's best match, new places, new days.** The 00 UTC runs of every 3rd day from September 28 to December 21, 2026 (29 days; none is a day looked at), from Open-Meteo's archive on
Amazon. Best match: NOAA's RRFS as far as it goes, then the GFS. Places: up to two stations in each of 36 other towns (Sherbrooke, Trois-Rivières, Saguenay, Kingston, Barrie, Peterborough, Sarnia, Sault Ste. Marie, North Bay,
Timmins, Fredericton, Saint John, Charlottetown, Sydney, Kelowna, Kamloops, Nanaimo, Abbotsford, Prince George, Red Deer, Lethbridge, Medicine Hat, Grande Prairie, Fort McMurray, Prince Albert, Moose Jaw,
Brandon, Rimouski, Sept-Îles, Gander, Penticton, Cranbrook, Truro, Yarmouth, Kenora, Val-d'Or), none of them among the 39. Those the Blend has no number for are left out and named.
**Test B: spring and summer.** Every 5th day from March 2 to August 29, 2026 (37 days), as at 02:30 UTC: the Blend of 01 UTC, the HRRR of 00 UTC, the GFS of 18 UTC the day before, from NOAA's files. Best match as it was then: the HRRR
for two days, then the GFS. Places: all, the 39 and the new ones.

**Truth:** NOAA's GHCN-Daily: highest and lowest temperature and precipitation of the day. **Days ahead:** 1, 2, 3, 5 and 7. **Ranges:** 90 %, drawing whole days again.

**It passes when all of this holds:**
1. Highs, all days ahead together: nearer by at least 0.1 °F with the whole range above 0, in A and in B.
2. Lows, all days ahead together: not worse, the lower end of the range above -0.1 °F, in A and in B.
3. No single day ahead has a loss in highs or lows, in A or in B. A loss: the whole range on the wrong side and at least 0.1 °F.
4. Rain yes or no (0.25 mm in the day), all days ahead together: not more than 1 day in 100 more wrong, in A and in B.
5. East (east of 90° W) and West each for itself: highs nearer in the middle, no loss in lows, all days ahead together.
6. Spring (March to May) and summer (June to August) each for itself, and in A the days with a measured high under 32 °F: no loss in highs or lows.

Counted once. If one fails it is not built as it is. Shown beside it, never the reason: the same with ECMWF's 9 km model averaged in (half the mix, half ECMWF; only in A), wind isn't measured there.

## Added on December 29, 2026, 01:38 UTC: today's high (before anything of it was loaded)

Tests A and B judged days seen from the evening before. In the morning the US mix weighs today's high a little differently (`TODAY`, "ahead", from four hours before it on). **Test C:** the 12 UTC runs of the days of test A, at all 110 places, the high of the same day.
Best match: RRFS, then GFS. The mix: 0.755 of the Blend, 0.249 of the best match, and what `TODAY.high.ahead` adds (its fade in the cold too). **It passes** if today's high is nearer by at least 0.1 °F with the whole 90 % range above 0, and neither the East nor the West has a loss. If not, today
stays as it is. Highs and lows that are at hand or over stay the best match's in any case.

## Added on December 29, 2026, 01:52 UTC: deep winter (before anything of it was loaded)

**Test D:** every 4th day from December 3, 2025, to February 25, 2026 (22 days), at all 110 places, exactly as test B (the Blend of 01 UTC, the HRRR of 00, the GFS of 18 UTC the day before). **It passes** by rules 1, 2, 3 and 5, and on bitter days: where the mean of the two
forecast lows is under -4 °F (-20 °C), and where it's under -22 °F (-30 °C), lows have no loss, all days ahead together; the same for highs where the mean of the two forecast highs is under 14 °F (-10 °C). Days are picked by what was forecast, not by what came. If the bitter days fail,
the mix fades out in the cold there. Also shown: how far each leans on those days, because a warning of extreme cold stands beside the numbers.
