# The winter storm of December 28, 2026: was what Daily said true?

Twelve places in and around the storm (New York, Boston, Providence, Albany, Scranton, Philadelphia, Baltimore, Portland ME,
Burlington, Pittsburgh, Mount Pocono, Chatham), looked at on the live app once an hour from 10:31 UTC on December 28 to 0:31 UTC
on December 29: 15 looks. All times are UTC. A "now" counts as wrong only where the airport's NEXT report confirmed it.

**In short:** the warnings were right at 14 of 15 looks; at one the weather service's own list was down and new visitors missed the
county-wide ones. "Now" was wrong 8 times and half right 4 times, in about 180 pages. Six of the 8 said too little; two said rain where none fell.

## Wrong, worst first

| # | Where, when | The page said | What was so | Cause, state |
|---|---|---|---|---|
| 1 | All places, about 16:28 to 16:58 | Storm warnings only, with "couldn't be loaded". No High Wind or Coastal Flood Warning at Boston, New York, Portland, Chatham | They were in force. Boston's wind peaked at 70 mph at 19:55. A page already open kept its list, with a note that some may be missing | api.weather.gov/alerts answered 502. Since 17:18 county-wide warnings come from NOAA's map in such an hour (#505) |
| 2 | Mount Pocono, 20:34 and 21:34 | "Light rain now, 38°", no snow in any hour | Snow since 20:08, 34 to 35 °F | The forecast was too warm, so the airport's snow was thrown away. Cured in #510, live 23:32 |
| 3 | Burlington, 19:33 | "Light rain now, 39°" | Snow since 18:36, 33 to 34 °F, visibility 2 1/2 mi | The same. Cured in #510 |
| 4 | Providence, 12:32 | "Overcast" | Steady rain | The airport was missing from our list (tiles thinned by the source). Cured in batch 24 |
| 5 | Portland, 13:33 | "Overcast, rain from about 9 AM" | Rain since 12:28 | The same |
| 6 | Baltimore, 0:33 | "Overcast, 66% chance of rain tonight", in its hour list "Now: Drizzle" | Light rain at the airport at 23:54 and 0:54; radar had 0.3 mm/h over the city | Not cured, see below |
| 7 | Scranton, 11:32 | "Light rain now" | Over for 53 minutes | The forecast's word |
| 8 | Portland, 11:33 | "Light rain now" | Began 55 minutes later | The forecast's word |

## Half right, or misleading

- Albany 11:32: rain "from about 7 AM", it had begun an hour earlier, with ice pellets nobody told of. Albany 13:32: "Light rain now" while snow was mixed in.
- Providence 10:32 and Chatham 10:34: "Overcast" beside "Rain now".
- "Storm with rain near you within the hour" in place of "Rain now" while it rained: Philadelphia 11:32, Baltimore 18:32, Mount Pocono 18:33 (the storm was 71 mi away), Burlington 23:35.
- Mount Pocono 21:34: the Winter Weather Advisory was behind "1 more" while it snowed.
- Mount Pocono 10:34: "snow from 8 AM" for one mixed hour before a day of rain.
- Boston and Chatham: "Coastal Flood Watch" beside its own warning, seen at four looks from 12:31 to 15:31. Cured in update 27.
- /api/health said "answering" for more than 20 minutes of the outage.
- The big number was warmer than the airport's own reading by 1.2 °F on average (118 readings to 19:31), by 3 °F or more in 29, that much too cold in 1. A hint, not a count.

## Right against the airport's last report

An old report misleads too: at Mount Pocono (11:33, 12:34) and Burlington (20:33) the airport's last word, 40 minutes old, was
snow, while rain fell as the page said.

## What fell

By the airports' hourly reports, from the look to 0:54. The page's amount runs until midnight Eastern (5:00), so four hours are missing here
and none of these can be called too high yet.

| | The page said, until midnight | Fell by 0:54 |
|---|---|---|
| Boston, 10:31 | about 2.5 in | 1.88 in |
| Providence, 11:31 | about 3 in | 2.25 in |
| New York, 11:31 | about 2 in | 1.76 in |
| Portland, 10:31 | about 2.5 in | 1.62 in |
| Baltimore, 10:31 | about 1.5 in | 1.42 in |
| Philadelphia, 10:31 | about 1.25 in | 0.88 in |
| Albany, 10:31 | about 0.9 in (usually no more than 1.5) | 0.40 in |
| Chatham, 13:31 | about 2 in | 1.65 in |

By the storm reports (Iowa State's list, 360 for eleven states until 0:58, some of them twice):
- **Wind** (222 of damage or gusts): trees on cars and houses around New York from 14:45 on, gusts of 60 mph in Brooklyn; the roof of a restaurant
  blown off at Peabody at 20:47 and one partly fallen in at Everett at 21:28, both near Boston. High Wind Warnings stood on the pages of New York and Boston, but for new visitors
  not between 16:28 and 16:58; the first reports near New York came before that, the worst near Boston after it.
- **Flood** (45): streets closed at Providence at 21:26, under a Flood Warning issued at 19:47; roads around Ellicott City near Baltimore;
  coastal flooding at Jersey City, Secaucus, Bayside and Quincy.
- **Snow** (87): the nearest to Mount Pocono 3 in, 62 mi away; none within 100 mi of Burlington. So whether the 2 to 3 in and the 5 in of their
  advisories came can't be said: Burlington's was to fall after this list ends.

## Why Baltimore said "Overcast" (read in the code, tried on df03cb8a4 and on update-30, 3b2fdc6fe)

- **The first cause is the forecast, not the airport.** Its current weather and its 15 minutes were dry (code 3, 0.0 mm). Then an airport's word
  never becomes "now"; it can only be named as a report. The hour list's "Drizzle" (0.3 mm, 42%) is another model's, and `fallsNow`
  (now-word.ts) doesn't ask the hour.
- **Then distance, and age too.** Named are reports from under 10 km for 15 minutes, 30 if it goes on. This one was 14.4 km away and 39 minutes old.
  At 5 minutes old it still isn't named; from 8 km at 5 minutes it is.
- **Radar** had rain there (MRMS 0:32: 0.3 mm/h over the city, 82% of a square of 11 km around it wet). Daily's word doesn't ask it.
- **Update 30 says the same**: "Overcast", with that very report as input. With drizzle as the forecast's own word, or 0.1 mm in the 15 minutes, both say "Light rain".
- What is missing: a rule for when the page's own hour has rain AND an airport within 40 km reports it. That is another case than the one counted
  (a DRY forecast), so it needs a count of its own.

## Not checked

The app's radar pictures and its sentence from radar (tiles were left out here); the phone apps; other languages; anything after 0:54. One storm and twelve places are no rate.
