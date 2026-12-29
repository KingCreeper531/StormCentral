# Should the best match count for more than half right now?

Written on December 29, 2026, 09:13 UTC, before a forecast or a report for it was loaded.

**Why.** The page's temperature in the 48 states is half NOAA's National Blend and half Open-Meteo's best match right now, and the best match's share falls to 0.3 after three hours, 0.2 after six and nothing after a day (`baseShare` in `src/lib/us-mix.ts`).
In wet hours of November and December 2026 the newer model alone was nearer than the mix, and that raised the question. The best match is NOAA's HRRR (asked live on December 29, 2026: `../canada-heat/RULES.md`, "A mistake"), so the question is about the HRRR.

**Hours.** Full hours, dry and wet alike, from December 21, 2025, to December 20, 2026: a whole year, so that every season is in it. The year is cut into blocks of 8 days, by turns *choosing* and *closed*. 240 hours by lot from each half (seed 43, `lot.py`). NOAA's Blend went to version 5.0 in early May 2026, so winter and early spring are on the one before; that is told, and the part since May 10, 2026, is shown by itself.
**Places.** The 26 of `../us-heat-rrfs` and 34 more by lot (seed 41) out of the forecast record's 280 airports, none of the 26 among them: 60.
**Forecasts.** HRRR and Blend, both runs two hours old, for 0 to 6 hours ahead, each by itself. The HRRR on the place's height as Open-Meteo does it, the Blend moved for half of the height, as in `../us-heat-rrfs`.
**Truth.** The airport's own hourly reports, on a line between them. A place needs two thirds of the hours of a half.

**Shares tried:** 0.50, 0.65, 0.80 and 1.00 beside today's (0.50, 0.43, 0.37, 0.30, 0.27, 0.23, 0.20 for 0 to 6 hours ahead). Nothing else.

**Choosing.** For each hour ahead the share with the smallest mean error on the choosing half, but today's stays unless another is better by at least 0.02 °C. Then no hour may have a larger share than the one before it: a larger one is brought down to it. If today's stays for right now, it ends there: the later hours aren't changed alone.

**Closed half, counted once.** For each hour ahead with a new share, against today's:
1. Less error over everything, the whole 95 % range above 0 (1,000 draws of whole blocks of 8 days).
2. **No clear loss** (the whole range on the wrong side and at least 0.05 °C) in: winter, spring, summer, fall; the Northeast, Southeast, middle and West; day and night; fog (reported, or less than a mile to see); wind of 20 knots or gusts of 30 or more; the page's number under 0 °C; from 0 to 3 °C; 30 °C or more; while something falls; the 26 places and the 34.
3. Without any one place it is still a gain.
4. **The dew point** gets the same share on the page, so with the new share it must have no clear loss either, over everything.

An hour ahead that fails keeps today's share, and so do all after it. If right now fails, nothing is changed.
If a season part alone fails 2, nothing is changed for that season, and the rest is asked again without it. That is the only exception.

**Shown, never the reason:** the HRRR alone, the Blend alone, the part since May 10, 2026, each place, and how often the number on the page would change by 1 °F or more.

A pass is a proposal, not a change: the day's highs and lows, wind and rain keep their own shares, and the airport heat in rain and snow (`../us-heat-rrfs`) would have to be counted again with the new number.

## The choice, December 29, 2026, 09:35 UTC (`choosing.txt`): today's shares stay, it ends here

240 of 240 hours, 58 places (KPJC and KHLC have too few reports), 94,319 cases. Right now: 1.027 °C off with half and half, 1.032 with 0.65, 1.060 with 0.80, 1.133 with the HRRR alone, 1.166 with the Blend alone.
At 1 to 6 hours ahead today's shares were the best of all that were tried, too (1.077 to 1.180). None was better anywhere by a hundredth, let alone the 0.02 asked for. **Nothing is changed, and the closed half stays unread.**
What was seen in the wet hours of November and December was a matter of those hours: over a whole year, dry and wet, half and half is as good as it gets with these two.
