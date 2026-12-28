# Does the range hold around the app's own number? (written December 28, 2026, before the first such day was saved)
The ranges by region were tested around the Blend's bulletin (`RESULT.md`). The app's own high and low on days 8 and 9 are the Blend's moved by a few degrees. So the range stays switched off in the app until this is answered.

**Data:** the forecast record (`record/` on main, branch `forecast-record-data`): from its first day with nine days on, what the app said for days 8 and 9 at 280 airports, saved once a day at about 14:20 UTC, and what the airports measured.
**When:** once, as soon as 30 days are measured for day 9, with every case in it. Nobody looks at the shares before.
**Ranges:** `widths.json`, unchanged, the step for the day ahead as `src/lib/weather/day-range.ts` takes it (branch day-ranges): at 14:20 UTC the widths of day 8 for day 8 and of day 9 for day 9.
**It holds if** 75 to 85 of 100 measured highs lie inside, and the same for lows, days 8 and 9 together. Beside it, never as the result: by region, by day ahead, how far the middle is off, the one width.
**Too narrow (below 75):** the range stays off. First the middle is looked at, then the widths; a new width needs days of its own. **Too wide (above 85):** also told, also stays off.

Known beforehand: 30 days of one winter are only a few weather patterns, the share can easily be a few points off by chance (ranges by drawing whole days in blocks are told with it). It's January, so it says nothing about summer. The airports are partly
the ones the widths were made from.
