# Does the range hold around the app's own number? (written December 28, 2026, before the first such day was saved)
The ranges by region were tested around the Blend's bulletin (`RESULT.md`). The app's own high and low on days 8 and 9 are the Blend's moved by a few degrees. So the range stays switched off in the app until this is answered.

**Data:** the forecast record (`record/` on main, branch `forecast-record-data`): from its first day with nine days on, what the app said for days 8 and 9 at 280 airports, saved once a day at about 14:20 UTC, and what the airports measured.
**When:** once, as soon as 30 days are measured for day 9, with every case in it. Nobody looks at the shares before.
**Added on December 28, 2026 at 23:15 UTC, before any day 8 or 9 was measured** (the first can be on January 5), because the record is thinner than thought: ours was saved for 224, 280, 126, 0 and 98 of 280 airports on December 24 to 28.
- *Whole day:* one on which ours was saved for at least 252 of the 280 airports. The 30 days are 30 whole days, by the day on which the forecast was saved, whose day 9 is measured and read.
- *Short days* don't count toward the 30, but stay in with the airports they have: "with every case in it" was written first. The share from whole days alone is told beside it; where the two fall on different sides of a limit, it doesn't hold and the range stays off.
- *Earliest date:* February 7, 2027, if every day from December 29 is whole (day 9 of the 30th is February 5, its reports are read two days later). Each day that isn't whole moves it by one.
- *End:* if there aren't 30 whole days by April 30, 2027, there is no answer from this winter: the range stays off, and spring and summer days need a rule of their own.
**Ranges:** `widths.json`, unchanged, the step for the day ahead as `src/lib/weather/day-range.ts` takes it (branch day-ranges): at 14:20 UTC the widths of day 8 for day 8 and of day 9 for day 9.
**It holds if** 75 to 85 of 100 measured highs lie inside, and the same for lows, days 8 and 9 together. Beside it, never as the result: by region, by day ahead, how far the middle is off, the one width.
**Too narrow (below 75):** the range stays off. First the middle is looked at, then the widths; a new width needs days of its own. **Too wide (above 85):** also told, also stays off.

Known beforehand: 30 days of one winter are only a few weather patterns, the share can easily be a few points off by chance (ranges by drawing whole days in blocks are told with it). It's January, so it says nothing about summer. The airports are partly
the ones the widths were made from.
