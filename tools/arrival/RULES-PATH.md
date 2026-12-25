# A warned storm's path: is the time too late, is a town left out?

Written 2026-12-25, 08:25 UTC, before any warning's motion was read or anything counted; so far only the number of warnings was looked at. Asked by the main session. Here the harm lies the other way round: **a time that is too late, or a town that isn't named, hurts; too early hardly.** Nothing in the app changes here. No tornado reports are used, only radar.

## What the app does
`townsInPath` and `stormPaths` (`storm-path.ts`) take the motion line of the warning's newest message, move its points on to now and draw an hour ahead: clock times every 15 minutes, and a time for each town in a cone (1.5 km to each side, plus a fifth of the way). `warningArrival` (`opening.ts`) gives a place its own line, "The storm arrives about 2:28 AM, by its motion in the warning", within 12 km to each side. The time is when the storm's point is level with the town.

## What is counted
- **The same 240 moments** as in RULES.md with the same halves A and B, and the pictures already here. 78 of the moments have a tornado, severe thunderstorm or snow squall warning in effect, 334 in all; those that were just ended or taken back are left out.
- **Towns:** all of GeoNames' places of 500 people and more. The app names those that its map shows, so on a wide map fewer.
- **The app's own functions** at main 1e40c0cb, with the motion line of the message in effect at that moment.
- **The storm is there** when at least 4 square km of 45 dBZ or more lie within 5 km of the town (MRMS, every 2 minutes). 50 dBZ is shown beside it. That is the warned core with its hail and wind, not its first rain. A storm in the warned area that isn't the warned one can't be told apart; it hurts the same.

## The numbers
1. **Too late:** for each named town the minutes told minus the minute the storm was there (from now to 30 minutes after the time told). Positive: it came before its time. Of 100 where it came: here already when the time was shown; 5 and more, 10 and more minutes before the time. And the minutes that 9 of 10 stay within.
2. **Named, never hit:** not there by 30 minutes after the time told.
3. **Left out:** towns inside the warning's outline that the storm reached before the warning's end. How many of them weren't named, and why: behind the storm's point, beside the cone, or only later than the path goes.
4. The same for `warningArrival`, for the towns inside the outline.
5. By minutes told (0 to 5, 6 to 15, 16 to 30, 31 to 60), by the age of the motion line (up to 5 minutes, 6 to 15, over 15), and by kind of warning.
90% ranges, moments drawn again.

## From numbers to words
- **"From about 2:20 AM":** the earliest the storm has to be expected. On A the smallest simple step is looked for (5, 10, 15 or 20 minutes, or a quarter, a third, half of the minutes told, whichever is smaller in the middle) so that at 90 of 100 towns where the storm came it wasn't there before. B has to give 90, or a range that has 90 in it.
- **A wider cone** (3, 5, 8 or 10 km at the storm, a fifth, 0.3 or 0.4 of the way, and as far behind the point as it is wide there): the smallest that names 90 of 100 of the towns inside the outline that were hit, with its price in towns named for nothing. If none does, that is said, and what a sentence would have to say for the rest.

## What B has to confirm (written 2026-12-25, 08:36 UTC, after A was counted and before B is opened)
Checked on A first: at the warnings' own points, moved on to now, 45 dBZ lies within 10 km at 80 of 100 severe thunderstorm points and 78 of 100 tornado points. Moved the wrong way it is far less, so direction and place are read rightly. But one evening, 13 November 2021, has half of all named towns of A, and its flat storms never had 45 dBZ. So B is also read with each warning counting the same. Snow squalls (3 warnings) have no 45 dBZ at all and are left out: nothing is said about them.

Chosen on A, to be read once on B (`check_path.py`):
1. **The time alone comes too late:** the storm is there 5 minutes or more before it at more than 10 of 100.
2. **Up to 15 minutes told: "any minute". Beyond: "from about" 15 minutes before the time.** At 90 of 100 towns the storm isn't there earlier.
3. **A town inside the outline that isn't named isn't safer** than one that is.
4. **8 km to each side of the storm and behind it, instead of 1.5 km,** names at least 15 of 100 more of the towns that are reached, and not more for nothing. No cone came to 90 of 100 on A (at most 65), so none may stand for "these are the towns".
