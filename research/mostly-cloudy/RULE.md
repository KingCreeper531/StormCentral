# Would "Mostly cloudy" be true?

Written 2026-12-28 15:09 UTC, before any airport report was read for it. The limits are those of `src/lib/weather/sky.ts`: up to 1/8 clear, 3/8 mostly clear, 5/8 partly cloudy, 7/8 mostly cloudy, above that overcast.

**Question.** When our amount of cloud gives "Mostly cloudy", what does the airport there report? And is the word truer than the one we say today (20, 50 and 80 percent)?

- **Airports**: 48 in the United States, 6 in each of 8 regions, chosen by name before (`places.json`): large ones where a person adds to the machine's report, as the machine alone sees no cloud over 12,000 feet. An airport without a single report of a layer over 12,000 feet in all the days isn't one of those and is left out.
- **Days**: the 10th to the 16th of January, April, July and October 2026 and of December 2026. All of them before December 24.
- **Hours**: every third hour, 00 to 21 UTC. The report nearest to the full hour, at most 20 minutes off.
- **Our amount**: `cloud_cover` at the grid point nearest to the airport from Open-Meteo's archive on AWS, for the two sources our US forecast has: HRRR (`ncep_hrrr_conus`) and the National Blend (`ncep_nbm_conus`). These are the newest runs for each hour, so about what the page has for "now".
- **The airport's word**: its largest layer: none, FEW (1 to 2 eighths), SCT (3 to 4), BKN (5 to 7), OVC (8). Reports with VV (sky hidden) or without sky are left out.
- **Counted**, for each source: a table of our five words against the airport's five; for "Mostly cloudy" the share with BKN or OVC and the share with none, FEW or SCT.
- **True enough** when at "Mostly cloudy" BKN or OVC is reported in at least 60 of 100 cases, and none or FEW in at most 25.
- **Better than today** when, over all hours, the word is off by two steps or more less often than today's four words are. Steps: clear, mostly clear, partly cloudy, mostly cloudy, overcast against none, FEW, SCT, BKN, OVC in this order; today's "Overcast" from 80 percent counts as overcast.
- **Thin high clouds**: the same again only for reports whose lowest BKN or OVC layer is over 20,000 feet, and for hours without any layer under that. For information; it decides nothing.
- **Range**: 95 percent, by drawing whole days anew 2,000 times, as hours of one day go together.
- If it isn't true enough or not better, the limits are not turned until they fit: that is reported, and new limits would need other days.

Not answered: what an eye calls the sky, other countries, the hours ahead.
