# A third voice beside the join

Written 2026-12-25, 10:52 UTC, before any chance of a third voice was seen. The keeper of the proof reads it first; nothing is counted before their word. A candidate for a version 3 and nothing more; only the 232 used days (`counted/days.txt`), nothing about version 2 changes.

**Why a rule of its own.** ALONE.md was dropped after its one count, and the keeper said that a third voice needs a new rule. What was learned there: at 2.7 marks a day the two paths mostly agree, so another way of joining them brings nothing. A third voice can only help if it knows something else. That is what is asked here, and asked **the same way for each voice**, so that they can be compared.

**Voices expected:** the TORP rebuild (a random forest on objects in the single radar's scan, learned on 2011 to 2018; it didn't reach its paper and is no opponent any more), and the network that learns what makes a forecaster warn (tornado-ahead), if its gate is passed.

## What a voice delivers
`counted/places-for-a-third-voice.parquet` (SHA-256 ae2392be...): 259,455 places and moments on the 232 days, every row of either path where the join's or the path's own chance is 0.02 or more. No outcomes in it, and the choice of rows doesn't look at any. Columns: row, day, t (when a mark there could begin, calculation included, seconds since 1970), lat, lon, east, north (motion, m/s), id.
- **Back come `row` and `chance`:** what the voice says about that storm from data that was there by t, uploads counted, not scan times. Empty where it says nothing.
- From a model that hasn't learned from the day or the 3 days around it, and with the days named on which its settings were chosen. **Days it learned from are left out** for everything here, the join included.

- **How the TORP rebuild answers** (agreed 10:53 UTC, before any chance was seen): its strongest object within 10 km of the place, moved on to t with the row's own motion; the last lowest scan whose final ray is at least 45 s before t and not older than 10 minutes. 0 means a scan without an object, empty means no scan. An empty one leaves the join as it is; so does 0.
- The list holds 39,541 storms on 200 days, 2023 to 2025; the other 32 days have no such place and count as days without marks. None is closed.

## The rule
Each half as before: blocks of 14 days, `date.toordinal() // 14`, even and odd. On one half is learned, the other is looked at, then changed over; the result is both looked-at halves together.
1. **C:** the voice's chance set right by itself on the learning half (a logistic line on its log odds), so that it speaks on the same scale as the join.
2. **score = max( J, C + c ),** c from never, -1, 0, +1. That is four settings, one level, 2.7 marks a day. The join keeps its say; a and b from ALONE.md are gone.
3. c is chosen on the learning half: the most tornadoes with a right mark before touchdown, among those that keep 95 of 100 of the join's right marks; if level, the smaller c.

**The number:** tornadoes with a right mark before touchdown, the rule minus the join, at 2.7 marks a day (days weighted as in the join's count).

**A lead means all of this,** as the keeper wrote for ALONE.md: 90% range above zero; the middle above zero in each half and without the three biggest days; right marks at least 95 of 100 of the join's. With two voices the chance of a lucky lead doubles; so the 95% range is shown as well, and if only one of the two becomes a lead by the 90% range alone, that is said.

Shown beside it, deciding nothing: 5, 10 and 15 minutes or more, EF2 and stronger, right of 100, wrong marks a day, marks begun within 20 km of another, `gain.py`, warnings at the same tornadoes. And one table that explains: of the tornadoes that the join misses or finds late (WHERE-LOST.md), how many get a higher place among all rows by the voice than by the join. That shows whether it knows something else, even if the rule fails.

**Once for each voice.** No other form is tried on these days. What becomes a lead is frozen at once. Whether it gets days of its own, the main session and the keeper decide.

**What this can't see:** storms where join and paths all stay under 0.02. A voice that knows those needs places of its own.
