# Readers' findings: storm-truth

Verdict: NOT YET

## 1. (must) After "Newer scan" the card still tells the storm's old place: "17 mi west" of a storm that is over the person

Run in the browser with a real scan (KDOX, Dec 28) served under times I chose. Opened with the storm 17 mi west of the place. Then the storm list moved the storm on, a newer scan came, and I pressed "Newer scan". Panel on the left: "Over you or right beside you now, 1.7 mi north of Milford at 7:02 AM EST". 3D card at the same moment: "3D, 7:02 AM EST, 3 min ago. Storm 17 mi west of Milford". Cause: showStorm3d keeps the storm's latitude and longitude from the moment it was pressed (store/storm-3d-store.ts). InWords, the block's middle and the camera all go on using them.

The block doesn't follow the storm either. Made-up storm going 40 mph, newer scan 30 min later: its middle is 32 km from the block's middle and is drawn at 30% strength. At 60 mph after 30 min, stormScan gives null, so the card says "has no storm here anymore" of a storm that has only moved.

**What to change:** When a newer scan is asked for, take the storm's newest place from the list by its id. If the id is gone, move the old place along by its motion. Use that for the block's middle, the sentence and the camera. Until then, don't write a distance that belongs to another time. Test: the cell moves 25 km, load the newer scan, and the distance in the card follows.

## 2. (must) The height in the card can be another storm's: "about 48,000 ft tall" for a storm of 15,000 ft

topSeen and topOf take the highest echo anywhere in the 36 km circle, also in the last 13 km that fade to nothing. Through stormScan, radar at 380 m, 90 km away: a storm with its top at 5 km (15,000 ft over the ground, 48 dBZ), and a second one of 15 km that is 38 km further north. Card: "about 48,000 ft tall. Its heaviest rain reaches up to 48,000 ft". The tall storm's middle is drawn at 0%, so nothing of that height is in sight. With the tall one 34 km away it is drawn at 16% and the card says 49,000 ft. The sentence begins "Storm X mi west of Y", so it is about the storm asked for. In a real scan the card said "about 20,000 ft tall" for a cell whose own radar top is 6,800 ft (the two go by different echo strengths, so only part of that gap is this fault).

**What to change:** Take the top and the heaviest rain only from the storm asked for: the echo joined to its middle, or at least the columns within some 10 to 12 km of it. Never take them from the fading edge. If it stays the whole block, say so: "The highest rain within 22 mi reaches about ...".

## 3. (must) Near the radar the card says "about 28,000 ft" for a storm of 47,000 ft when a lower storm stands further out

"At least" is only said when the highest echo of the whole block lies on the steepest beam. Through stormScan, tilts up to 19.5 degrees: a storm with its top at 15 km (47,000 ft over the ground) 5 km from the radar, another with its top at 9 km 30 km out. Card: "about 28,000 ft tall. Its heaviest rain reaches up to 12,000 ft". No "at least", though the beams passed under almost the whole storm. At 8 km out with a 10 km neighbor it says "about 32,000 ft". At 10 km out with an 11 km neighbor it says "about 35,000 ft". A storm alone is told right ("at least 12,000 ft" at 5 km). The app's own storm list says "At least" for every storm within 30 km of the radar.

The heavy rain never gets an "at least", also where the beams end inside it.

**What to change:** Ask it for the storm itself: if the steepest beam still saw echo of 18 dBZ in any column of this storm, say "at least". Do the same for the 50 dBZ height. The list's 30 km rule can stand behind it as a safety net.

## 4. (should) The line on the ground leaves out heavy rain far from a radar, near high radars and at the block's edge, while the card says it shows where the stronger rain comes down

If one spot in the block has strong echo below 3.5 km over the sea, only such echo counts everywhere, also where the lowest beam is already higher. Made-up line of storms, 52 dBZ from the ground to 9 km, away from the radar, looked at over 60 km:
- Flagstaff radar (2,280 m), block at 170 km: outline from 140 to 157 km, 43 km of the same rain outside it. At 140 km: 13 km outside.
- Grand Junction (3,050 m), block at 110 km: 31 km outside.
- Cedar City (3,240 m), block at 90 km: 26 km outside.
- Salt Lake City (2,000 m), block at 170 km: 29 km outside.
- Denver (1,700 m), block at 200 km: 45 km outside.
- Oklahoma City radar at 230 km: 23 km outside.
Up to about 140 km from Denver and 110 km from Flagstaff and Salt Lake City nothing was missed.

At the block's edge the line closes in an arc 33 km from the middle, though a 160 km long line of storms goes on for 80 km each way. The same arc shows in the browser with the real scan. The flat radar still shows there, at 26% of its strength.

**What to change:** Decide it per column: strong echo below 3.5 km over the ground there, or in the lowest beam that passes there. Don't close the line where only the fading ends it: leave it open in the last 13 km. Say in the card that the rain can go on past the edge.

## 5. (should) The shown storm disappears by itself after about two more full scans, and before that the folded card doesn't tell of a newer one

Run in the browser. With one newer full scan ready the folded card only says "3D, 6:44 AM EST, 10 min ago". The button "Newer scan" appears only after unfolding. With two newer full scans and the next one begun, the storm was gone and the card asked "The radar's full scan from 6:52 AM EST, Load 8 MB", on a computer too. Cause: the scan is looked up by its time in the newest list, which holds only the last three volumes including the one in progress. An older one falls out and file becomes null. In a severe pattern with 5 to 6 minutes a scan, that comes 15 to 20 minutes after the shown scan began. The code's own comment says the first one stays until a newer one is asked for.

By reading only, not run: if the list of pieces fails once, the same scan comes back under its archive name. Then all of it would be downloaded again without asking, on phones too.

**What to change:** Keep the chosen scan itself in the store, not only its time. Then decide on purpose what happens when it's old (next point). Show in the folded line that a newer scan is there, with its button.

## 6. (should) No age limit when the list can't be refreshed, and scans of almost 30 minutes open without a word

Run in the browser. A scan from 27 minutes ago opened by itself on a computer, looking just like a fresh one. Then I cut off the radar's list, as with a weak signal. Six minutes later the storm still stood there: "3D, 6:29 AM EST, 33 min ago. Storm 17 mi west of Milford". The kept list never gets old in the code, so it would stay as long as the page is open. At 46 mph such a storm has moved some 25 miles. The app's own rule takes storm marks off the map after 20 minutes (CELL_OLD_MS).

With a working list and a silent radar it's right: once the scan was over 30 minutes old the storm was gone, with "has no full scan from the last half hour".

**What to change:** Go by the scan's own age, not by the list. From about 10 minutes on, say how far the storm has likely moved since (its speed is known). At 20 minutes put it away and bring the flat radar back, also without a connection.

## 7. (should) In the mountains the ground under the whole block is one single spot: the same storm is thousands of feet lower when its middle lies over a peak

groundUnder reads one pixel at the storm's middle. The same sums on the real elevation pictures: Sandy, Utah 1,402 m, Lone Peak 10 km further 3,374 m. A storm with its top at 12 km over the sea is told as "about 34,000 ft tall" with its middle over Sandy, and "about 28,000 ft" over the peak. All echo below 3,374 m is then cut off from the picture, also over the city.

Where the elevation picture can't be read (a failed download, or a browser that blocks reading pictures) the radar's own height is used for good, with no word in the card. For St George (801 m) with the Cedar City radar (3,232 m) that is 8,000 ft too low. For Grand Junction with its radar on the mesa it is 5,400 ft too low. The picked heights are measured; the wrong card text is worked out from the code, not seen in the browser.

**What to change:** Take the ground from many spots in the picture under the storm (the lower quarter, for example), not from one. If the ground can't be read, give the heights over the sea and say so.

## 8. (small) The card doesn't say above what the heights are, and in meters they look more exact than they are

The card's heights are over the ground at the storm's middle. "Tall" hints at that, but "Its heaviest rain reaches up to 7,000 ft" says nothing. The panel beside it shows "Height of the storm" (echo top) with another number and no word on the difference.

In meters the thousand-foot steps are only converted: 39,000 ft becomes "about 11,887 m tall" (by reading down() and fmt.height, not seen in the browser).

**What to change:** Write "above the ground" once in the sentence. In meters round down to 100 m or 500 m steps instead of 304.8 m.

## Checked

Commit 33ecdba16 in my own worktree.

**Place.** I made scans of point-like echoes with my own beam sums, not the app's: 20, 60, 120 and 200 km from the radar, two directions each, at 6 and 10 km height, radar at 0 and 2,000 m, at 25 and 49 degrees north. I followed them through stormScan and the map library's own conversion. The storm stands where the radar saw it. Echoes that a beam crosses in full lie within 0.1 km at 20 to 60 km and within 0.6 km at 200 km. Thin echoes that a beam only cuts at the edge are up to 2.5 km off, which is the beam's own limit. The middle height is mostly within 0.3 km and always within half a beam's width. The stated top is up to 1.7 km above the true top of a thin echo at 200 km, again half a beam. The radar's own height is counted right.

**Drawing.** In a browser I put a box of the same true size as a building and as storm cells on one map, at 25 and 49 degrees north, up to 25 km from the middle, seen tilted. Both lie on the same pixels, within about one pixel, in all ten cases. The scale of heights agrees too.

**Terrain.** With 3D terrain on at 3 times exaggeration, it goes off as soon as the storm stands there.

**Time and age.** In the running app with a real scan: the scan's own time and age are on the card, in the legend and in the time bar's place. I also ran a newer scan, two newer scans, a silent radar, and a list that can't be loaded.

**Second storm left out.** The flat radar stays around the storm at 26% of its strength, and at 13 to 23% within 6 km of its edge.

**Small far storms.** Storms of 3 to 10 km width up to 230 km away are not mistaken for specks (225 tries).

## Not checked

- A real severe storm in 3D: today's real scan had only ordinary rain with a few strong cells.
- The way it looks on a phone, in light and dark, and in Spanish.
- The 3D view over a real mountain town in the browser: those numbers come from the elevation pictures and the code.
- A failed or blocked elevation picture in the browser.
- A red warning coming while the storm is open: I only read the rule and its place in the code.
- The archive fallback and its possible second download: read, not run.
- Speed, memory and the choice of which pieces of a scan are loaded.
- Radars whose real tilt differs from the planned one.
