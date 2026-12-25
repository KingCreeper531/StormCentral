# Last look at the place search and the line beside a place (16d18e57)

Verdict: NOT YET 

## Earlier: Quick taps on a row that had just changed counted for nothing, for seconds, without a sign 

Cured: yes 

Run in Chromium with real touch and mouse events, first tap about 65, 405 and 685 ms after the row changed. Every pace chose the right town (Springfield, Michigan): every 200 ms 3-6 taps, 300 ms 3-5, 400 ms 2-3, 450 ms 2-3, 600 ms 2-3. The latest choice came 1303 ms after the change and 1.2 s after the first tap. The first tap already marks the row, so there is a sign. The version before (41718e5b) with the same taps: 15 taps and never chosen, for touch at all five paces and for mouse at 200 and 300 ms (I stopped its other mouse runs to save time).

## Earlier: A double tap on a row that just slid in could choose a wrong town 

Cured: yes 

40 double taps (touch and mouse, 80, 150, 250 and 300 ms apart, first one 10 to 694 ms after the change): none chose anything, the row was only marked.

## Earlier: A click that comes long after the finger is lifted takes another row than the pressed one 

Cured: yes 

Pressed Springfield, Massachusetts, click with detail 1 sent 0 to 700 ms after lifting. 0 and 60 ms: Massachusetts is chosen. 150, 200, 350 and 700 ms: nothing is chosen and the row now there is marked. The version before chose Springfield, Michigan. Clicks without a press (screen readers, detail 0) still go through, as intended.

## Earlier: The bookmark of an eleventh place did nothing and said nothing 

Cured: yes 

"Up to 10 places" ("Hasta 10 lugares") appears at the top, stays on a second tap, goes with other letters and comes again on the next try. The row can still be chosen, and at 200 % text the row doesn't move. Small rest: after one saved place was taken away through its own bookmark, "Up to 10 places" still stands although there is room (9 saved); the next save works and clears it.

## Earlier: The earlier cures and what a1 to a10 try (right town after late or wrong-order answers, Enter before the answer, scrolling, slow fingers, offline, broken server, closing and reopening, large text, rows guarded after they move) 

Cured: yes 

All ten programs run against 16d18e57 behave properly. a3: 1372, 1106 and 221 moved rows at 100, 130 and 200 % text, all of them guarded, 0 open. Keys after a marked row are right: Enter takes the marked row, the arrows go on from it, another letter or Backspace starts from the new list.

## 1. (hurts) The line names a tornado warning 5 to 10 miles away and says nothing of another one whose edge is much closer

warningBeside sorts only by danger and takes the first within 16 km. Of two tornado warnings the list's order decides, and a PDS one far off beats a plain one close by. Made up: tornado warnings 14 km north and 2.5 km south of Houston. The person reads "Tornado Warning ... Its edge is 9 mi north of the point we check for Houston. If you're out that way, check the map", nothing of the one 1.6 mi south, and below it "No warnings for Houston". Inside a thunderstorm warning it is the same. With real archived warnings and the app's own list of towns, the line named a tornado warning more than 1 km farther than the nearest for 18 of 51 towns (May 16, 2025, 22:00 UTC), 6 of 87 (Apr 2, 2025, 23:00), 6 of 83 (Apr 14, 2026, 23:30) and 4 of 50 (Milton, Oct 9, 2024, 18:00). Lansdowne, Maryland: "5.0 mi east" while another tornado warning's edge is 0.3 mi away. Arbutus: 7 mi against 1.6 mi. Edgewood: 7 against 1.7. Vandalia: 10 against 2.8. They should read about the nearest one, or about both. As it is, "9 mi, if you're out that way" calms somebody who may be about to be in danger, and sends them to look the wrong way.

Where: src/components/opening/near-warning.tsx, warningBeside (the loop over [...around].sort(byDanger) that returns the first hit)

Sure: Sure: real functions run with made-up and with real archived warnings. The archive has no storm motion, so in the live app some of the nearer ones may be told as "approaching" instead. New: the live version has no such line.

Cure: Collect all that qualify, take the worst kind among them, and of that kind name the one with the nearest edge (a PDS or emergency one farther off as well, if two lines are allowed). I tried it on a copy: 0 wrong ones in all nine real moments, and the 7 existing tests pass. Add a test with two tornado warnings, the far one first in the list.

## 2. (hurts) Any other warning right beside the place silences a tornado warning a little farther out

warningBeside returns null as soon as something is said to be "right beside", whatever it is. Made up: a thunderstorm warning 1 km beside Houston and a tornado warning 3 km north. The person reads only "Severe Thunderstorm Warning right beside Houston. Follow official warnings." and nothing of the tornado warning. Without the thunderstorm warning they would be told of it. Real: Brooklyn (Apr 2, 2025), tornado warning 1.8 mi away untold; New Berlin, Wisconsin (Apr 14, 2026), 2.7 mi; Hutsonville (May 16, 2025), 2.0 mi; Milwaukee, a Special Marine Warning beside it hides a tornado warning 8.2 mi away. In the same family: inside a flash flood emergency or a "destructive" thunderstorm warning, a tornado warning 0.3 km away isn't told, because its rank isn't higher.

Where: src/components/opening/near-warning.tsx, first line of warningBeside (o.notice?.about === "beside" || o.official?.is === "beside") and dangerRank(alert) <= here

Sure: Sure, real functions and real warnings. The live version doesn't tell of it either, but this line is there to do so, and more danger makes it go silent.

Cure: Count the warnings within 2 km as already said (their kind, rank and id) instead of returning null. Tried on the same copy: 0 silent cases left in the nine real moments, and "right beside" isn't told twice. And let a tornado warning always be told when the place is in none, whatever else is on there.

## 3. (hurts) "Its edge is 0.2 mi north of you" is more exact than the phone's position, so it can tell somebody inside a tornado warning that they are outside

Phone position on, inside a thunderstorm or flash flood warning, a tornado warning's edge 300 m from the stored position. The slab is right, below it stands "Tornado Warning until 3:16 AM. Its edge is 0.2 mi north of you", with no "check the map" (seen on the real page at 360 px; at 20 m it says "0.0 mi"). But the app takes positions that are up to 10 km off (getFreshPosition took fixes of 2500, 6000 and 9500 m accuracy, and following takes them too), follows only after 2 km, keeps the last place when it may not ask any more, and doesn't remember how exact it was. The real place can be inside the outline. Everywhere else the app says only "right beside" under 2 km, for exactly this reason. They should read "right beside you" under 2 km, and beyond that what to do.

Where: src/components/opening/near-warning.tsx, edgeLine (the sentence for location.source === "gps"); src/lib/device-position.ts (10 km accepted)

Sure: The sentence and the accepted accuracies are proven by running them; that somebody stands inside with such a position follows from both, I didn't meet it on a real phone. New: the live version says nothing here.

Cure: Under 2 km: "Right beside you" (for a place: "Right beside Houston") without a number. Beyond that give the phone's sentence the same end as the other one: "... of where your phone last found you. Check the map".

## 4. (hurts) Not new: "No warnings for Harris County" on the same screen as a tornado warning that covers a part of that county

A county or a big city is checked at one point. With a tornado warning 6.7 km north of that point the page says at the top "Tornado Warning ... Its edge is 4.2 mi north of the point we check for Harris County" and at the bottom, with the shield and check mark, "No warnings for Harris County. National Weather Service, checked just now". For somebody in the north of the county the second sentence is false. The new line makes it better than the live version, which shows only the "No warnings".

Where: The foot from openingState in src/lib/opening.ts (noWarnings), src/components/opening/notes.tsx CheckLine

Sure: Sure, both run together. It isn't new, so it is no reason to hold this version back.

Cure: While the line about a near warning stands, let the foot say "No warnings at the point we check for Harris County", or leave the "No warnings" out.

## 5. (annoys) The line disappears without a word when the country's list is more than 10 minutes old, though the tornado warning still runs

The place's own list comes, the country's list doesn't (server or connection trouble). At 9 minutes: "Tornado Warning until ... Its edge is 1.9 mi north". At 11 minutes the line is gone, and the page says only "No warnings for Houston, checked just now"; inside a thunderstorm warning it is just gone. Somebody who read the line before will take it that the warning is over. Expected: it stays until its end with the time it was last checked, as the place's own warnings do.

Where: src/hooks/use-opening.ts (usable: FRESH_MS) together with near-warning.tsx

Sure: Sure, run through the real useOpening with lists of 9 and 11 minutes.

Cure: Keep a line that was shown until the warning's end, with "last checked at 9:41".

## 6. (small) A warning cancelled or replaced a moment ago is still named "until 6:45 PM"

The list still holds a tornado warning whose headline says "The Tornado Warning has been cancelled.", or an older one that a newer one in the same list replaces (references). The line names the old one with its old outline and end time, while the rest of the opening leaves such ones out. A false alarm for a minute or so, never a false calm.

Where: src/components/opening/near-warning.tsx, warningBeside (it checks only hasEnded)

Sure: Sure with made-up lists; I don't know how often the server's list holds both.

Cure: Leave out what isOver says is over, and what another one in the list names in its references.

## 7. (small) Two bookmarks tapped quickly one after the other: the second is only marked, not saved

In the search results, tap the bookmark of one row and 400 to 600 ms later that of another. The first is saved; the second tap only marks the row, and its bookmark stays empty. 900 ms apart both are saved. The live version saves both at any pace. Taking saved places away by tapping quickly on the same spot works the same way: about every second tap counts (which there prevents mistakes).

Where: src/components/shell/place-results.tsx, useSteady and mark()

Sure: Sure, run in Chromium at 400, 600 and 900 ms.

Cure: Can stay. If anything, don't guard the bookmark of a row that hasn't moved itself.

## Not looked at

- The notification part of 70164866 (engine.ts, watch.ts, the Android Java code)
- A real phone, Safari/iOS, Firefox and a real screen reader: only Chromium with real touch and mouse events, and synthetic clicks as a screen reader sends them
- The whole app in a browser against the real server: the search box ran alone in a page, and the opening ran as a small page with the real components, the real styles and made-up warnings
- How often the server's national list still holds a cancelled or replaced warning, and whether the real motion texts would have told some of the nearer tornado warnings as approaching
- Daily when its small radar picture doesn't load: that picture is what asks for the country's list there, so I would expect the line to be missing then (read only, not run)
- The other pages that show only the bar, and Radar on a phone: they don't have the line; I only read that
- Broadcast and Professional mode; Canada, Mexico and Germany (the line is for warnings of the National Weather Service only)
- Checked without a fault, part B: distance and direction against walking along the edges for 40,000 random outlines with dents, holes, several polygons and edges close by (0 km too far, at most 0.8 degrees off, none missed, never shown inside an outline)
- Checked without a fault, part B: a warning whose storm heads for the place is told as approaching and not twice; right beside (under 2 km) and the line never stand together in a quiet place; ended ones, watches, ones that start later and counties without an outline show nothing; the Spanish text is right
- Checked without a fault, part B: at 360 px and 200 % text the line stands below the danger and its buttons, English and Spanish, so it pushes only the map down. In a quiet place it takes 464 of 740 px at the top, before the temperature
