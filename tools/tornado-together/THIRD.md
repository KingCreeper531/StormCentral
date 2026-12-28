# A third voice beside the join

Written 2026-12-25, 10:52 UTC, before any chance of a third voice was seen. Read by the keeper of the proof, and changed on their word at 2026-12-25, 10:55 UTC, still before any chance was seen (the first form, the louder of join and voice, is in 1dac79b8). Only the 232 used days (`counted/days.txt`). At most a lead for a version 3; **only with the 95% range above zero may a voice take the frozen line's place in version 2.** The whole rule for that is the keeper's `VERSION-2.md` (tornado-look-test, 2fed476c).

**Why a rule of its own.** ALONE.md was dropped after its one count, and the keeper said that a third voice needs a new rule. What was learned there: at 2.7 marks a day the two paths mostly agree, so another way of joining them brings nothing. A third voice can only help if it knows something else. That is what is asked here, and asked **the same way for each voice**, so that they can be compared.

**Voices expected:** the TORP rebuild (a random forest on objects in the single radar's scan, learned on 2011 to 2016, tested on 2017 and 2018; it didn't reach its paper and is no opponent any more), and the network that learns what makes a forecaster warn (tornado-ahead), if its gate is passed.

## What a voice delivers
`counted/places-for-a-third-voice.parquet` (SHA-256 ae2392be...): 259,455 places and moments on the 232 days, every row of either path where the join's or the path's own chance is 0.02 or more. No outcomes in it, and the choice of rows doesn't look at any. Columns: row, day, t (when a mark there could begin, calculation included, seconds since 1970), lat, lon, east, north (motion, m/s), id.
- **Back come `row` and `chance`:** what the voice says about that storm from data that was there by t, uploads counted, not scan times. Empty where it says nothing.
- From a model that hasn't learned from the day or the 3 days around it, and with the days named on which its settings were chosen. **Days it learned from are left out** for everything here, the join included.

- **How the TORP rebuild answers** (agreed 10:53 UTC, before any chance was seen): its strongest object within 10 km of the place, moved on to t with the row's own motion; the last lowest scan whose final ray is at least 45 s before t and not older than 10 minutes. 0 means a scan without an object, empty means no scan. 
- The list holds 39,541 storms on 200 days, 2023 to 2025; the other 32 days have no such place and count as days without marks. None is closed.

## The rule
**The voice becomes a third input of the join's line.** Not a voice that may speak alone: a third voice is weaker by itself than the join, would hardly ever be louder, and what it may bring is a small push where the join is unsure.
1. **Halves** as before: blocks of 14 days, `date.toordinal() // 14`, even and odd. Learned on one, looked at on the other, then changed over; the result is both looked-at halves together. Learning days within 3 days of a looked-at day are left out, as everywhere in this project.
2. **The line** is `join.py`'s: the two paths' chances as log odds and whether each says anything, exactly as now, **plus the voice's log odds and whether it says anything.** The voice's chance is cut at 0.01 and 0.99 before the logarithm. "Scan there, no object" is a chance of 0 and becomes 0.01; no scan is silence, as with a silent path.
3. **The opponent** is the same line with the two paths alone, **learned on the same halves in the same way.** Not the finished line, which knows all 232 days. That one is shown.
4. **Both are learned and judged only on the 259,455 places the voice was asked about.** Else "was asked" would itself tell the line something about the join's chance. Places under 0.02 never come near the level.
5. Nothing is chosen: no step, no setting. One level for each list, 2.7 marks a day on the looked-at half (days weighted as in the join's count).

**The number:** tornadoes with a right mark before touchdown, the line with the voice minus the line without.

**A lead means all of this:** the 90% range above zero; the middle above zero in each half and without the three biggest days; right marks at least 95 of 100 of the opponent's; **and the voice's weight above zero in both halves.** The weights are shown.

**After a lead** the line with the voice, learned on all 232 days, is frozen at once with its checksum.

Shown beside it, deciding nothing: how many places have no answer from the voice, by distance to the radar; 5, 10 and 15 minutes or more, EF2 and stronger, right of 100, wrong marks a day, marks begun within 20 km of another, `gain.py`, warnings at the same tornadoes. And one table that explains: of the tornadoes that the join misses or finds late (WHERE-LOST.md), how many get a higher place among all rows by the voice than by the join. That shows whether it knows something else, even if nothing comes of it.

**Once for each voice.** No other form is tried on these days. The keeper gets the lists and counts again.

**What this can't see:** storms where join and paths all stay under 0.02. A voice that knows those needs places of its own.

## The program

`third.py`, written and tested on 2026-12-25, 10:58 UTC, before a chance of any real voice was seen. Tested with two made-up voices on the same places:

| Made-up voice | Tornadoes with a right mark before touchdown, with minus without | 95% range | By this rule |
|---|---|---|---|
| chance alone | +0 | -6 to +5 | not a lead |
| made from the tornado list itself (it cheats, to see that a real gain is noticed) | +153 | +97 to +215 | a lead |

The voice comes as a parquet file with `row` and `chance`, for the rows in `counted/places-for-a-third-voice.parquet`. If a voice has learned on some of the 232 days, those days and 3 days on both sides are left out for both lines.

## If a voice wins the line's place

Written 2026-12-25, 11:36 UTC, before a chance of any real voice was seen, so that nobody has to decide it afterwards. The 307 days then need a list of places for the voice, made the same way as the one for the 232 days: **every row where the frozen line of today (`version-2-line.json`) or one of the two paths has a chance of 0.02 or more.** Nothing else is added or left out. It is made only once the reserve is released, and by the same program for all 307 days.

**What is looked at until version 2 is counted:** no warnings, reports or radar of 2023 to 2025 outside the 232 days, for no purpose, work on the app included. An example of a past storm comes from before 2023.

**The place is no longer version 2's** (the parent session, 2026-12-28, 11:14 UTC; written here 11:15 UTC, before any chance of the voice was seen here). Version 2 is the line without the voice, whatever this count says. The rule and the bar above stay as they are, and the voice is still counted once: if it reaches the bar, it becomes part of version 3.
