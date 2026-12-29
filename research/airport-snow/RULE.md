# An airport reports rain or snow, the forecast is dry: when is the airport asked, and how far does it count?
Written 2026-12-25 14:50 UTC, before anything was loaded. Builds on `research/now-word` (branch airport-check), whose days were in 2026.

- **The same 40 pairs** of airports of the lower 48 (10 each under 10 km, 10 to 20, 20 to 30, 30 to 40), other months: January, April, July
  and October **2022**. The place's own report nearest to the full hour (15 minutes at most) is the truth.
- Forecast: Open-Meteo's best match for the hour, with its cloud cover. "Dry": no wet code or under 0.1 mm.
- **The words:** a report counts at a distance if something fell at the place in 25 of 100 cases or more, in both halves of the months: then "dry" is
  wrong far too often. (Where the airport is dry too it's 1 to 3.) The sentence names the airport and says nothing falls "here" on its word alone.
- **Its age:** up to 60 minutes, as everywhere in the app, unless reports of 30 to 60 minutes are right less than half as often as newer ones.
- **When it's asked:** not under a forecast sky with so few clouds that fewer than 5 of 100 of the airport's reports of rain or snow would be missed.
  The highest of 10, 20, 30, 40, 50 % cloud cover that keeps to that in both halves. If none does, it's always asked.
