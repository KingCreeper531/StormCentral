# Readers' findings: read:crossings-dams

Verdict: NOT YET

## 1. (must) A dam the warning names gets no mark when it is outside the picture; other dams are marked instead

damsToMark (src/lib/water-marks/dams.ts) first cuts the list to the current map view and only then looks for the dam's name. If the named dam isn't in view, every other high-hazard dam in view is marked.

Real case: flash flood warning for the failure of Sanford Dam, May 19-20, 2020 (texts 202005200037 and 202005200554), phone-sized view centred on Midland, MI.
- Zoom 9 and 10: Sanford Dam, named (right).
- Zoom 11: Number 6 Brine Pond Dam, Tertiary Pond Dam, Midland Storage Basin, none of them named. The card says "The warning here speaks of a dam. That may be another one", although the text names Sanford Dam plainly.

Real case: Wilmore Dam, PA, Sept 1, 2021, view on Johnstown.
- Zoom 9: Wilmore, named.
- Zoom 10: Big Spring, Hinckston and Saltlick instead.

This happened in 7 of the 34 real dam warnings whose named dam is found. Somebody in Midland who zooms in on their own street sees the wrong dams.

**What to change:** Look for the named dam in the whole list around the warning first, and cut to the view only at the end. If a named dam was found but is out of view, mark none, or say in words which one it is.

## 2. (must) A named dam that isn't in the list, stands farther off or is spelled differently leads to wrong dams being marked

In the 76 real dam-failure warnings the rule recognized (National Weather Service, 2019 to 2026), the app marks the named dam in 34, other dams in 20 and none in 22.

Real cases:
- Sept 27, 2024, failure of Walters Dam (Pigeon River, TN/NC): only Bryant Dam is marked. Walters is in the list, but 10.1 km outside the outline, and the limit is 3 km (BESIDE_KM).
- March 8, 2021, "imminent failure of Kaupakalua Dam", Maui: 12 other reservoirs are marked. Kaupakalua isn't in the list.
- July 6, 2025, a farm pond in Moore County, NC: 27 dams marked.
- Dec 15, 2025, a levee on the Green River, WA: 2 stormwater ponds marked.
- Sept 27, 2024, flash flood emergency for Oconee and Pickens counties, SC, where water is let out at "Keowee Hydro Station": about 95 dams marked.
- Sept 27, 2024, Duke Energy's standing line "For more information on lake levels or dam releases, people are encouraged to visit...": 14 dams marked in one warning and 9 in another.

Names:
- "McLeod" is "Mclead" in the list.
- "Carraizo Dam" is only there as "Loiza Dam", because make-dams.py drops the OTHER_NAMES column.
- My own constructed case: "failure of the Little Cypress Lake Dam" marks "Cypress Lake Dam" with the card "The warning here names this dam".

The card's "That may be another one" is only seen after a tap.

**What to change:** When the text names a dam that isn't found, or speaks of a levee or a farm pond, mark none (or say it in words). Without any name, mark only up to a few. Search the name farther out, some 30 km. Keep OTHER_NAMES. Don't call it "named" when another word belonging to the name stands before the match. Skip the "For more information" line.

## 3. (must) A crossing without a mark can be read as safe, and nobody is told before tapping

The sentence "A crossing without a mark can flood too. Turn around when there is water on the road." stands only on the card after tapping a mark. Nothing on the map, in the Key or in Layers explains the marks or says what is missing; the branch's changes to the Key are only about storm surge.

Example: Bexar County, TX, inside a flash flood warning at zoom 11. 24 crossings are marked. 72 more bridges on local roads (Old Judson Rd, Buckhorn Rd at Mud Creek) carry the inventory's rating for water over deck and road now and then, and have no mark. A driver sees some roads marked and others not.

The list can't hold ordinary low-water crossings or culverts up to 20 feet long at all, because the inventory leaves them out.

**What to change:** While at least one crossing mark is on the map, show one short line that needs no tap, such as "Only some roads that flood are marked. Turn around when there is water on the road." Put the mark in the Key with the same sentence.

## 4. (should) About 10,300 local bridges with the same words in the inventory have no mark

The marks take codes 2 and 3. Item 71 means something else by road class. Code 3 on collectors and arterials and code 4 on local roads and minor collectors have the same words: occasional overtopping of deck and approaches, significant delays. The first group is marked, the second isn't.

The inventory file has 10,337 such bridges (closed ones left out), against 2,672 marks. By county, marked / same rating without a mark:
- Travis, TX: 6 / 28 (among them Fitzhugh Road at Barton Creek)
- Bexar, TX: 24 / 72
- Hays, TX: 3 / 5 (Old Martindale Rd at Blanco River)
- Westchester, NY: 15 / 30
- Washington County, VT: 0 / 1

**What to change:** Also take code 4 on classes 08, 09 and 19 as "goes under water in some floods", and check the file size and the crowding again. If not, say on the card which roads are left out.

## 5. (should) The dam rule is silent for real texts about a dam in trouble, and shouts at all-clears

speaksOfDam run on whole real texts, silent although a dam is in trouble:
- "water is flowing over the dam along Smith Brother's Lake southwest of Claxton, Georgia, and is flooding nearby areas" (Aug 5, 2024; six products, flash flood and flood warnings with their follow-ups)
- "THE THREAT FOR EARTHEN POND DAM BREAKS REMAINS HIGH" (South Carolina, Oct 2015; "breaks" isn't in the word list)
- "HOWEVER THE DAM REMAINS IN A WEAKENED STATE" (Oct 2015)
- "release of water over Oxford Dam and Lookout Shoals Dam" on an IMPACTS line (Sept 27, 2024)

Of my own 38 texts 10 came out right. 14 were silent wrongly:
- "could give way at any time", "has given way", "washed out", "the gates of the dam were opened"
- "Emergency declared at Lake Wilson Dam. Failure is imminent." (two sentences)
- Spanish "la represa ... esta fallando", "compuertas ... abiertas"

14 shouted wrongly:
- "no threat of failure at the dam", "Dam failure is no longer expected", "Reports of a dam failure are false"
- a beaver dam, a debris dam, an ice dam, an old failure quoted from an earlier statement

Real shout: "Sanford dam was reported as intact. If the water behind the dam happened to be released..." marks Sanford Dam.

Place names alone, levee breaches, ice jams and gauge impact lines came out right. So did 76 of 78 warnings the Weather Service itself tagged as dam failure (the other 2 don't mention a dam) and 125 river flood warning segments with the word "dam": no false alarm.

**What to change:** Use the Weather Service's own dam tag (floodtag_dam in the Iowa archive) where the alert carries it. Otherwise add "flowing over", "give way", "washed out", "breaks", "weakened", "gates opened", "discharge" and the Spanish words (represa, presa, compuertas). Look at the neighbouring sentence too. Leave out negations ("no longer", "no threat", "not in danger", "intact") and beaver, debris and ice dams. Put the real texts above into the tests.

## 6. (should) When a warning speaks of a dam without a findable name, the marks cover small warnings from far out

Pixel count of the real outlines, 20 px marks and 16 px tap circles:
- Moore County, NC, July 6, 2025, 27 marks. At zoom 8 the warning is 44 x 31 px; the marks cover 95% and the tap circles 100% of it. At zoom 9: 52% and 75%.
- Oconee and Pickens, SC, Sept 27, 2024, flash flood emergency, 94 marks. At zoom 8 the warning is 317 x 275 px; marks 41%, tap circles 62%.

The outline, place names, the place's dot and reports are drawn above the marks, so they stay visible. But the tap circles lie above the warning, so a tap on the warning opens a dam's card instead. By code only: the calm map a phone shows under a red warning doesn't put these marks away, and Layers has no switch for them.

Crossings are no problem: at most 15 in a phone view at zoom 11, tap circles 3%.

**What to change:** Show dams that aren't named only from zoom 10 on, and only a few. Let the warning take the tap outside the mark's own picture. Put the marks away in the calm map, except a dam that is named.

## 7. (should) Only eight river flood warnings are read for a dam; a ninth is skipped without a word

River flood warnings come without their text, and dams-layer.tsx asks for the first 8 in view only (MOST_TEXTS). With the warnings open on Dec 28, 2026, 50 of 75 desktop views (1280 x 800, zoom 8, centred on a warning) held more than 8 such warnings, up to 22. On a phone it was 2 of 75. If the dam is spoken of in a later one, no mark appears until the view changes. I saw no real case of a missed dam today; the skipped texts are certain, the harm is unproven.

**What to change:** Read the ones nearest the middle of the picture first, then the rest in turn, a few at a time.

## 8. (small) Eight crossings are drawn 5 to 183 km away from their county

make-crossings.py checks a position only against the state's outline. Against the other bridges of the same county, 8 of 2,672 stand more than 5 km from any of them:
- CR 138 at East Yegua Creek, TX: 183 km off (drawn at 31.7626, -94.309)
- Ivars Road, AK: 103 km
- Walton Road, VA: 36 km
- PR 838, Puerto Rico: 21 km
- SH 124, TX: 11.5 km
- Yard Ave, MO: 11 km
- M-120, MI: 8.7 km
- Creek Road, PA: 5.3 km

Otherwise the places are good. Of 300 marks checked against the app's own map, 9 (3%) stand more than 30 m from a road, 6 (2%) more than 100 m and 1 more than 1 km.

**What to change:** In the script, leave out a crossing that stands more than 5 km from every other bridge of its county.

## 9. (small) Some crossing words don't fit the rating

- The title "Often under water" is used for everything rated "frequent", which by the guide means more often than every 3 years. A road that goes under once in two years isn't "often under water".
- For 78 marks on interstates and freeways (I-70 at the Colorado River, I-25 at Ancho Canyon, I-196 at Rush Creek), code 3 means the approaches go under and the bridge deck stays above. The card says the road at the bridge goes under.
- Code 2 on small roads means "occasional or frequent", but is told as "every few years".

The branch's table itself is right as far as I could check it.

**What to change:** Title "Goes under water more often than every 3 years". For interstates say "the road beside the bridge". For code 2 on small roads say "every few years or more often".

## 10. (small) The crossings file loads although no flood warning is near

crossings-layer.tsx asks for the list as soon as the map is at zoom 11 and any flood warning or watch is open anywhere in the US. Somebody in Arizona at zoom 11 loads 51 KB (packed) while the only flood warning is in New Jersey, and sees nothing from it.

The rest is as promised. Neither file is in the first load, and the first-load tests pass. The dams file (296 KB packed) comes only from zoom 8 with a warning in view that speaks of a dam.

**What to change:** Ask for the file only when a flood warning or watch touches the picture.

## 11. (small) Without a connection the marks are missing and nothing says so

public/sw.js keeps /_next/static, /icons, /vendor and /fonts/map, but not /water/. If a list can't be had, the layer shows nothing, says nothing and tries again quietly about every 60 seconds. On the map that looks the same as "no such roads here". The Android app has both files with it. Read from the code, not tried on a phone.

**What to change:** Keep /water/ in the service worker once it was loaded, and say "Roads that flood can't be shown right now" in the line proposed above.

## 12. (small) Credits are nearly complete

The dam card names the Corps of Engineers, SeerAI and CC BY 4.0 with a link to the licence. It says only "names shortened", but the list was also cut to high-hazard dams, and there is no link to the source. README.md lists the app's other sources with links, but neither the bridge inventory nor the dam inventory.

The bridge inventory is US government work and needs no licence; its card names it.

**What to change:** Write "shortened to high-hazard dams, names changed", link the source, and add both lists to README.md.

## Checked

I read the crossings commit (b3a4aebb1) and the dams commit (127a2332c) in my own clone. The branch has moved to 64697b97b since. The new commits don't touch the dam rule, the crossing rule or the lists; they only bundle the layers' code into one shared file.

**Bridge table**
- The meaning per road class was compared with search excerpts of the federal guide and with New Jersey's and Florida's copies. The branch's table fits, and so does "frequent = under 3 years, occasional = 3 to 10 years".
- All 624,193 bridges of the inventory file were counted by code and road class.

**Places**
- All 2,672 crossings were compared with the bridges of their own county.
- 300 random marks and 300 other bridges were compared with roads on the app's own map.
- About 16,750 dams were checked between the file's two position columns and against their neighbours: no clear fault.

**Dam rule**
- 38 texts of my own.
- 78 real warnings tagged as dam failure by the Weather Service, 2019 to 2026.
- 3,268 river flood warning segments from 22 offices.
- 101 flood alerts open on Dec 28, 2026.
- 167 real warning segments with the word "dam" from big events, 2015 to 2026.
- Which dams get marked was run through the branch's own code, also with phone-sized views at zoom 9 to 12.

**Crowding** was computed from the real outlines and mark sizes at zoom 8 to 11.

**Loads**
- File sizes, and when each file is asked for.
- The first-load and dictionary tests and the branch's own water-marks tests pass.

**Harm**
- The dam file holds only place, name, river and that it is high-hazard, all of it in the public national list. The condition grades are left out. I found nothing on the map that goes beyond the public list.

I removed my clone and its files. Nothing in the shared folder was changed.

## Not checked

- The federal coding guide itself: its site and the state copies I tried are blocked from here. So the table was compared with search excerpts, not word by word against the full document.
- No real phone and no browser picture. What covers what comes from the layer order in the code and from computed sizes.
- The storm surge commits, as told.
- Whether each dam stands exactly where the list says: only against neighbours and the file's second position column.
- A flood watch that speaks of a dam: the branch leaves watches out by design, and I didn't measure how often that matters.
- Whether the alerts the app receives carry the Weather Service's dam tag. I took it from the Iowa archive.
- No production build. The offline behaviour is read from the code, not tried.
