# Places no radar sees, second photo, warning edges over 3D ground

# Reader: NOT YET

Read origin/second-photo-page at 490f92fab against origin/main and served its website/ folder on port 3362 with the live security headers and /one-photo addresses.

WHAT WORKS
- Both tornadoes turn in Chromium:
  - by tap and swipe at 390x844, 320x640 and 844x390 sideways;
  - by Enter, arrow keys, Home, End, Page Up and mouse at 1440x900 and at 1280x800 with reduced motion.
- Swiping one never moves the other, and an up-down swipe still scrolls the page.
- No sideways scrolling at any size, and no browser errors.
- Neither picture file is requested on load or after scrolling the whole page. Each tap loads only its own file.
- Sizes are right: 2,245,220 bytes is 2.2 MB and 1,935,094 bytes is 1.9 MB. Each file holds 72 pictures of 1280x720.
- I sampled 24 pictures per tornado all the way round, plus every one within 15 degrees of the front. All carry the printed line "Computer picture made from one photo. The photo shows one side only; the back is a guess."
- The description and og:description both say the back is a guess.
- A failed load gives "The pictures didn't load. Please try again.", and the second tap works.
- With a 6 times slower processor each set was ready in about 1 second (file on the same machine).
- Heading order, alt texts, links, menu, home page anchors and the Discoveries entry (phone and computer) are fine.
- npm run website:versions changes nothing. The 6 test files that mention the website pass (121 tests). The branch merges into origin/main without conflicts.

FACTS
- Lakeview: www.spc.noaa.gov/faq/tornado/torscans.htm confirms April 19, 1977, "Lakeview TX", public domain, the credit "Photo courtesy of NSSL", and that it crossed a sparsely developed valley and "did little damage". I compared the page's photo with NOAA's lakeview.jpg by eye: it is the same photo, cropped, and the page says so.
- NOAA's tornado record (1950-2024) has one tornado in Hall County that day: F1, nobody killed, nobody hurt. "Little damage" is fitting.
- Dimmitt: search results from NOAA's photo library credit Harald Richter, NSSL, June 2, 1995, south of Dimmitt.

NOT CHECKED
- Real iPhones or Android phones, Safari, Firefox, or a real screen reader.
- Memory on weak phones with both sets loaded (no trouble in Chromium here).
- The photo library pages themselves (they refused or were missing), so I didn't match the exact Dimmitt photo to its library entry.
- Where the aerial ground photos come from.
- The "2,000 made-up tornadoes" figures, and whether those included thin, bent ones.
- The live site itself.

My worktree is removed and my server is stopped.

## (misleads) Lakeview: a green dot and "Close to the side in the photo" stand under a sky and cloud that are completely made up

At slider steps 1 to 3 and 69 to 71 (5 to 15 degrees either way), turn.js says "Close to the side in the photo" with the filled green dot (class "seen"). In Lakeview the picture swaps the whole sky at the first step: the photo's blue cloud, bright gap and dark mass on the right vanish, and a different black cloud against a white sky appears. Seen in a 390 px browser at steps 0, 1 and 3. Only step 0 of 72 shows the photo's sky. For Dimmitt the photo's sky does stay in view near the front, so the shared 15 degree rule fits there and not here. The paragraph above does say "Turn it even a little, and the cloud above it is our own", but the label under the picture says the opposite, and that is what people read while turning. The list below also says "From the photo: ... the sky on that side" for each tornado.

**Proposed:** Let each tornado set its own words and limit. For Lakeview, from the first step, say for example "Close to the photo, but the sky and cloud are our guess" with the open orange ring; keep green for step 0 only. In the list: "the sky on that side (at Lakeview only in the first picture)".

## (misleads) The text about Dimmitt states how the back looked as a fact

New sentence in this branch: "The tornado stands dark in front of a bright sky. From behind, the light falls on its dust, so it looks brown there." The photo never shows that side; the brown back is the computer's guess, as the page itself says further down. The first paragraph doesn't mention a guess either, so somebody reading from the top (or hearing the page read aloud, where the line printed inside the picture isn't spoken) meets this claim first.

**Proposed:** For example: "The photo shows it dark in front of a bright sky. Our guess for the back: the light falls on its dust there, so we made it brown." It would also help to end the first paragraph with "The back is a guess."

## (misleads) Three people were hurt at Dimmitt and the page doesn't say so, while it now says Lakeview did little damage

NOAA's tornado record (www.spc.noaa.gov/wcm/data/1950-2024_actual_tornadoes.csv) for June 2, 1995, 7:02 PM Central Standard Time, Castro County, from 34.50,-102.32 to 34.57,-102.28 (south of Dimmitt to just east of it): F2, 3 injured, 0 killed. A search result for Wikipedia's list of 1995 tornadoes also gives 3 injuries. The page names only Lakeview's harm ("crossed nearly empty land and did little damage"). Next to that, silence about Dimmitt reads as if nothing happened there. The missing injuries were already the case on main; the contrast is new.

**Proposed:** Add one plain sentence to the Dimmitt text: "Three people were hurt." For Lakeview, "Nobody is recorded as hurt" would also be true (same record, Hall County, F1, 0 and 0).

## (small) On a phone the button hides the lower half of the thin tornado

At 390 px the picture is about 201 px tall and the 52 px button sits 14 px above its bottom edge, in the middle. For Lakeview it covers the lower part of the funnel, its foot and the dust. Until the tap, a visitor sees only the top of the tornado the section is about. The wide Dimmitt tornado survives this; the thin one doesn't. Seen at 390 px; the button is the same size at 320 px.

**Proposed:** On narrow screens put the button below the picture, or at least do so for Lakeview.

## (small) "Its size isn't known either" isn't quite true

NOAA's tornado record has one tornado in Hall County on April 19, 1977 (4:05 PM, F1): 30 yards wide, half a mile long. The photo alone doesn't give the size, but the sentence says it isn't known at all. The recorded spot (34.72,-100.53) is northeast of Lakeview, so I can't prove it is the same tornado; it is the only one recorded in that county that day.

**Proposed:** "The photo doesn't show how big it was either."

## (small) Without JavaScript the page tells people to swipe or move a slider that isn't there

With JavaScript off, each of the two pictures shows "Swipe over the picture, or move the slider." directly above "Turning the tornado needs JavaScript." There is no button and no slider. This was already so on main with one tornado; now it appears twice.

**Proposed:** Leave the help paragraph empty in the HTML and keep its words in a data attribute that turn.js reads.

## (small) Both buttons have the same name

A screen reader's list of buttons gives "Turn the tornado (2.2 MB)" and "Turn the tornado (1.9 MB)"; only the megabytes tell them apart. The sliders are called "Go around the tornado" and "Go around the second tornado".

**Proposed:** "Turn the Dimmitt tornado" and "Turn the Lakeview tornado", and the same names in the sliders' labels.

## (small) On a phone held sideways the picture never fits the screen

At 844x390 the picture is 448 px tall, and 326 px are free below the fixed top bar. After the tap, the top of the tornado, its cloud and the printed "the back is a guess" line lie behind the bar while the slider is on screen. Swiping works on the visible part (step 0 to 20), and the label under the picture still says when it is a guess. The same was already true on main for the first tornado.

**Proposed:** Limit the width of the computer picture on low screens, for example max-width: calc((100svh - 190px) * 16 / 9), so picture, label and slider fit together.

# Reader: NOT YET

Tested: origin/mexico-now 9f4f3dcd7, as a local production build on port 3361 with live data, on phone (320 to 412 px wide) and desktop. The branch starts from 9cbe4a178, older than batch-twentyeight's tip 46e107abf, so the browser runs were WITHOUT the batch's last commits (drive flooding, ice jam, storm taps). The branch's own change is 6 files. Merging the two is clean. On the merged tree I ran only tests, no browser: 811 of 811 pass in radar, daily, i18n and lib/radar.

RIGHT:
- Mexico City and the Gulf (25 N, 90 W): sentence and button. Yellowknife and Utqiagvik: sentence, rightly no button, because the lightning satellites don't see there.
- Tijuana, Ciudad Juarez, Havana, Monterrey, Dallas: no such sentence, right, a US radar reaches them. Nassau: the older sentence "The nearest radar is too far from Nassau to see most of the rain there." Berlin: none, right, Germany's radar sees it. I found no case where the live sentence stands at a place a US radar sees.
- By code only, not in a browser: about 35 more places, including Alaska's gaps (Prudhoe Bay, Unalaska, Adak, St Paul said to be unseen; Kotzebue, Fairbanks, Anchorage, Juneau seen).
- The button sets satellite infrared plus lightning and nothing else, survives a reload, and can be turned off under Layers, after which it comes back. Lightning really is drawn (seen over Brazil).
- US radar list and pictures blocked: Mexico City keeps its sentence plus "No connection: the radar pictures can't be loaded."; Dallas shows only the no-connection line. Nothing says dry. Germany's radar list blocked: "The radar for Germany couldn't be loaded." appears after about 35 seconds.
- Under a warning (made up and fed in): the warning's own card is never hidden, and on phones the button steps aside.
- Archive: the button is rightly absent. Daily: "No radar here / It may rain all the same.", also in Spanish, fits at 320 px.
- First load: 21 of 21 pass, on the branch and on the merged tree. Merged, Radar shows 418.5 KB against a limit of 418.5 (418.2 without this branch), so there is no room left: any fix here has to save size elsewhere. Daily is unchanged at 119.1 KB.

NOT CHECKED: the merged tree in a browser; Japan's and the Netherlands' radar pictures (hosts refused here); Pro and Broadcast modes; the dark theme; real phones and screen readers; Hawaii, Guam and Puerto Rico in a browser; real warnings; satellite delay on other days or at night (watched for about 25 minutes on one afternoon, plus one count over 24 hours). Larger text was imitated by raising the page's base font size to 130%, not with a phone's own setting. At Mexico City I saw both a map with a time loop and one without; I didn't find out what decides that.

Cleaned up: server, pollers and browsers stopped, both worktrees removed, no branch changed, nothing pushed. Scripts and pictures are in /tmp/claude-0/s/321482972071/scratchpad/read29/mexico-now (js, pics).

## (misleads) The new button leads to an empty map that is labelled as a satellite picture

The app assumes a satellite picture is ready 20 minutes after its time (src/lib/radar/satellite.ts line 23, DEFAULT_LATENCY_MIN = 20). Measured once a minute at NASA's server: GOES-East 20:50 UTC came at 21:20, 21:00 at 21:30; GOES-West 20:40 at 21:11, 20:50 at 21:21. So about 30 minutes. For a time it doesn't have yet, the server answers 200 with a fully transparent 334-byte picture (a real one is about 49,000 bytes), and the app takes that as loaded.
Browser, after pressing the button:
- Lima, Pago Pago and Mexico City (320 px phone), where the map has just one picture and no loop: at 21:21 every tile was empty (16 of 16, 20 of 20, 4 of 4). At 21:30, just as the 21:00 GOES-East picture arrived, the app moved on to 21:10, again all empty. In the 9 minutes watched none of the three ever showed a cloud, yet all said "GOES-East infrared, 4:00 PM EST" (or GOES-West), then 4:10 PM (pics/n-cdmx320-3.png).
- Brazil: dozens of lightning bolts on a pure white map labelled "GOES-East infrared, 4:00 PM EST" (pics/i-bolts-after.png).
- Mexico City on a desktop with a loop: older frames show real clouds, the newest, where the loop rests, is empty (pics/b-after.png, pics/b-reload.png). On a page left open 16 minutes, 5 of the 10 times it had asked for were empty, and none of those was asked for again, though 20:10 and 20:50 had since arrived.
The satellite layer is already like this on main, but this branch sends people to it exactly where no radar can correct the impression. An empty map with a time on it reads as "no clouds".

**Proposed:** Use the newest time the server really has, or treat an empty or failed tile as "not there yet": keep the last real picture on the map with ITS time in the label, and ask again every few minutes. Raising the assumed delay to about 40 minutes would help at once but does not cover holes (GOES-East 20:40 was still missing 51 minutes later).

## (misleads) When the satellite pictures and lightning can't be loaded, the map says nothing and still shows a label

NASA's picture server blocked, the lightning feed answering 502, NOAA's map server blocked; then the button pressed at Mexico City. The button disappears, the map stays empty and the label reads "GOES-East infrared, 3:20 PM EST" (pics/b-satfail.png). No word that neither clouds nor lightning came. In src/components/map/layers/satellite-layer.tsx line 101 the first picture counts as shown without being loaded (prev === null), and line 107 then reports it to the label. The layer is on main already; this branch is what now offers it as the replacement for radar.

**Proposed:** Show the label only once a picture has really loaded. Otherwise say "The satellites' clouds couldn't be loaded." and the same for lightning, and keep trying.

## (misleads) The longer sentence covers the place's own dot on a small phone under a warning

320x568, Pago Pago with a made-up Flash Flood Warning. The note grew from 2 lines to 3 (4 in Spanish). Its box now starts at y 281 (Spanish 265) and reaches x 168; the dot sits at x 151 to 169, y 273 to 291, so it is covered. With main's text the box starts at y 297 and the dot is free (pics/m4.png). Whether you are inside the warned area is what people look for at that moment. Caused by this branch. With a Tornado Warning at 320 px the note also lies over the lower part of the warned area, though the dot stays visible. At 390 px, sideways and on desktop it is fine. The warning's own card is never hidden.

**Proposed:** Under a warning on a phone (the `brief` case, which CoverageNote in map-notes.tsx already uses for the striped note) use a short form such as "No radar here. It may rain."

## (breaks) The button's words are cut off on both sides on common phones

The button never wraps. Measured at Mexico City, how far the text sticks out of the button on each side:
- English, normal text: 25 px at 320, 13 px at 344, 5 px at 360 (a very common Android width). At 320 it reads "ow clouds and lightning from satell".
- Spanish, normal text: 11 px at 320 ("er nubes y rayos desde los satelite"); fine from 344 up.
- Text at 130%: cut at every width tried from 320 to 412, by 27 to 73 px in English and 10 to 56 px in Spanish.
Pictures: pics/m6.png, pics/e-es-tiny.png. At 320 px the note above it also covers the place's dot in both languages, without any warning open. New in this branch.

**Proposed:** Let this button wrap onto two lines, or use shorter words such as "Clouds and lightning" / "Nubes y rayos". Test at 320 and 360 px in both languages and with larger text.

## (misleads) In the archive the sentence speaks of now, and is untrue for places whose radar the app has

Archive set to May 6, 2024, 6 PM. Mexico City and Yellowknife: "No radar sees Mexico City. It may rain there all the same.", which is about today on a map of a past day. Berlin and St. John's: "No radar sees Berlin. It may rain there all the same.", which is untrue: their radar is on the live map, only the archive lacks it. Cause: NOT_ARCHIVED in src/components/radar/use-radar-data.ts line 57 switches the other countries' radar off, and the note then takes them as unseen. Anchorage gets the right sentence: "The radar archive has the lower 48 states only." The untrue first half was on main before; the "It may rain there" is new.

**Proposed:** In the archive use the sentence Anchorage gets for every place outside the lower 48, and never "It may rain".

## (misleads) Large parts of Europe that no radar in the app sees get no sentence at all

There before this branch, but it is exactly the case the branch is meant to cover. For the German, Finnish, Dutch and Japanese pictures the app counts a place as seen when it lies inside the picture's rectangle (src/lib/radar/intl.ts line 204: `if (!r.beyondNoaa) return true`). Paris, phone and desktop: empty white map, "Seen by radar" in the time bar, no note (pics/a-phone-Paris.png), while the German radar's reach ends about 150 km further east. In the pictures themselves Lille, Geneva, Vienna, Ljubljana and Wroclaw lie in the German one's grey "not seen" area and Riga and Tromso in the Finnish one's; Oslo, Gothenburg and Trondheim are not in the Finnish picture at all. By code all of these count as seen. Seoul, Shanghai and Taipei lie in the Japanese rectangle too; that picture could not be loaded here to compare.

**Proposed:** Judge by real reach, as is already done for Canada (radar positions plus a distance), or read the picture's own "not seen" color at the place.

## (misleads) Germany's radar pictures fail to load: Berlin shows an empty map marked "Seen by radar"

There before this branch. Every request to the German weather service's pictures blocked (88 blocked), Berlin on a phone. For the full 60 seconds watched there was no note; the time bar kept playing, "3:41 PM, Seen by radar", over a map without any echo (pics/h-dwd-pics.png). If only the list fails, the app does say "The radar for Germany couldn't be loaded."

**Proposed:** Say the same sentence when the pictures themselves fail, not only when the list does.

## (misleads) With a single radar chosen, the sentence never appears, however far away the place is

There before this branch. Source set to one radar (Fort Worth, KFWS) and the place Mexico City: empty map, "Seen by radar" 3:24 PM, no sentence and no button (pics/f-site.png). The same with "nearest radar" at Chihuahua, 365 km from it, which the app's own 350 km rule counts as unseen (pics/f-site-chih.png). Only a text for screen readers says "No radar reaches here."

**Proposed:** Show the sentence for the place in single-radar view too when it lies outside that radar's reach.

## (misleads) Moving the map to a part no radar sees brings no sentence

There before this branch. Place San Antonio, map dragged south in five steps until Mexico City, Oaxaca and Acapulco were in view: no note at any step, although nearly the whole view has no radar (pics/f-pan-4.png). A corner touched by Brownsville's reach is enough to silence it.

**Proposed:** Judge by the middle of the view, or by how much of it is unseen, instead of by any touch of a radar's reach.

## (small) Small things around the sentence and the button

1. After pressing, the button disappears with no way back beside it; you have to find Layers, Satellite and snow, Off. The satellite picture then stays on for every other place as well: Dallas came up under "GOES-East infrared".
2. Pressed with the keyboard, the focus drops to the top of the page.
3. With other countries' radar switched off in Layers, Berlin says "No radar sees Berlin.", though the person only switched it off.
4. Utqiagvik in December, under a Blizzard Warning: "It may rain there all the same."
5. Nassau and other "too far" places get no button, although the satellites see them and radar misses most of the rain there.
6. After merging, Radar's first load stands exactly at its limit (418.5 of 418.5 KB).

**Proposed:** 1 and 2: keep the button in place as an on/off switch ("Hide clouds and lightning"). 3: "Other countries' radar is switched off." 4: "It may rain or snow there all the same." 5: offer the button there too. 6: make room before adding the fixes above.

# Reader: NOT YET

Own build of origin/outline-over-ground (c7497b05c) on port 3363, headless Chromium with software graphics. "Without" means the same page with only the new layer's drawing switched off. The branch adds 6 files on top of its parent 46e107abf. I didn't build origin/main or the parent separately.

HOLDS (seen in the browser)
- Mountains, Aug 17, 2021 21:30Z (Spruce Pine, Boone, Asheville), zoom 10 to 13.5, pitch 60: every piece hidden by a slope is there, and colors are right. The tornado double line is right wherever it stands alone.
- One line at rest. While dragging or gliding, a faint second line a few px off shows until the map rests.
- Flat ground with terrain on: El Reno, May 31, 2013 23:20Z.
- Phone size, satellite map (z11, z15), light map with 3D buildings, houses near Asheville at z15.6, and color-blind-safe colors (the flood ticks stay readable).
- Order: names, signs and storm marks stay above the outline. No popup can be covered: details open in the side panel.
- Taps: 16 of 16 opened the right warning. The light band comes and goes with it.
- Warnings switched off and on in Layers: gone, then back. "Live" clears the archive's edges.
- Terrain switched off and on (also 5 quick taps) and "Flat again": layer gone, then back in the right place, no page errors.
- Storm in 3D: terrain and outline are off while it is open, and come back after closing.
- Height tiles arriving 4 s late (Boulder, Sept 12, 2013): the edge is redrawn on the finer ground.
- MapLibre's own drawing isn't disturbed: 136 frames, no buffer mix-up, no graphics errors.
- Speed: no steady difference in pan and tilt with or without. Medians on/off/on/off were 232/103/154/156 ms and 172/158/123/157 ms on desktop. Placing the pieces takes 3.5 to 10 ms (9 to 45 ms with a 4x slower CPU), drawing about 0.1 ms per picture. Software graphics is noisy, so a small cost could hide in it.
- First load: the code is in none of the 18 scripts of the first page. It sits only in chunks that load later, about 9 to 10 KB packed each. 530 unit tests pass (map tests and scripts/first-load.test.ts).

Seen, and not worse than before: Broadcast mode's own tornado line gets no outline (0 edges) and still thins to a hairline behind ridges on 3D terrain.

NOT CHECKED: a real graphics chip or a real phone, Safari and Firefox, Denver and Salt Lake City, a real evacuation order (I used made-up ones with the app's own fields), the Spanish page (the branch adds no words on screen), a radar loop playing for long under the outline, and Professional mode's panels.

## (misleads) Where a tornado warning shares an edge with a flash flood or severe thunderstorm warning, its double line turns into one thick line

Seen on real storms with 3D terrain on, z11.5, pitch 60. (1) /?mode=severe&lat=37.0&lon=-79.9&at=2018-10-11T20:00Z, map moved to 36.39,-79.15: RNK tornado warning 15 shares 33 km of one side with severe thunderstorm warning 207 and flash flood warning 125. (2) at=2022-11-05T00:30Z, map at 35.275,-93.92: TSA tornado warning 33 with flash flood warning 37. Without the new layer the line is red, white, red. With it the middle is dark red (orange where only a severe warning lies under it), so it reads as one thick solid red line. warnings-style.ts says a tornado warning must be told apart 'not by color alone' and draws the double line's middle on top of all lines for that. Cause: in src/components/map/layers/ground-outline-layer.ts all casings are drawn first, then all lines, and the tornado's gap is only left see-through, so another warning's line drawn earlier shows in it. Not rare: at 15 moments from 2011 to 2022 in the IEM archive, 12 of about 69 tornado warnings shared more than 3 km of edge with another kind of warning. Pictures: /tmp/claude-0/s/321482972071/scratchpad/read29/outline-over-ground/t/shots/real1.png and real2.png (left without, right with).

**Proposed:** Draw the tornado warnings' casing and line after all other warnings, as the map's own layers do, and paint the gap in the casing's color during the line pass instead of leaving it see-through. Add a test with a tornado and a flash flood warning on the same edge.

## (small) Orders for whole counties or zones (evacuation and the like) get no outline, though the text says orders do

edgesOf() in src/lib/map/ground-outline.ts returns nothing unless look is 'storm'. Orders without a polygon of their own come from src/lib/feeds/hazards.ts with area: true, so their look is 'area'. Tested with a made-up 'Evacuation Immediate' for a zone, run through the app's own warningFeatures and put on the map with terrain on: 0 pieces, and its edge still disappears behind slopes (/tmp/claude-0/s/321482972071/scratchpad/read29/outline-over-ground/t/shots/sh-evac-zone.png). ARCHITECTURE.md says 'the edges of official storm-based warnings and of orders are drawn once more', and the code comment says the same. Not worse than the live app, but mountain wildfire evacuations are where it would help most.

**Proposed:** Also take features with act = 1 and look 'area' or 'edge' (with the 3000-piece limit still in force, storm warnings first). Or correct both texts to say that only orders with their own polygon are included.

## (small) An order's outline can cover a storm warning's line completely where they share an edge

warnings-style.ts puts orders under the storms' lines on purpose ('the other way round nothing would be left of the storm's'). The new layer sorts only by the order number, so an order with a higher number is painted last. Tested with a made-up evacuation polygon numbered above a severe thunderstorm warning on the same edge: the orange line is gone with the new layer and visible without it (/tmp/claude-0/s/321482972071/scratchpad/read29/outline-over-ground/t/shots/sh-evac-svr.png). From the ranks in src/lib/alerts.ts this should be rare in real life: an order normally ranks above only the lower storm polygons, such as flood, marine or dust storm warnings, not above severe thunderstorm, flash flood or tornado warnings. I found no real case.

**Proposed:** Sort in the map's own order: orders first, then storm warnings by their number, tornado warnings last. The same change cures the first finding's order.

# The doubter: each finding tried again

## The new button leads to an empty map that is labelled as a satellite picture

real: True; alsoLiveNow: True

REAL and serious for the branch. My own production build, 21:47 to 21:49 UTC. Mexico City, phone and desktop: the 21:10 and 21:20 pictures were completely empty (9 of 9 and 16 of 16 tiles) under the label "GOES-East infrared, 4:20 PM EST". Lima has only one picture: 16 of 16 tiles empty, same label.

The fault itself is live; the button that sends people to it is new. The satellite files are the same on main. In a build whose radar files equal main's (except three storm-in-3D files), Dallas at 22:13 UTC had its newest picture, 21:50, all empty (9 of 9 tiles), labelled "3:50 PM CST" over a white map.

Correction to the reader's fix: a 40 minute delay is not enough. The server the app uses had no 21:10 GOES-East picture until about 62 minutes after its time, although 21:20 had already come.

NOT CHECKED: Pro mode, which uses the same address and delay in code and so probably has the same fault; night; other days; the live site itself (refused here).

**Smallest fix:** TRIED, works. In src/lib/radar/satellite.ts take the pictures from NASA's other address for the same layers (GIBS WMTS, best/{layer}/default/{time}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png). In my polling it had each picture about 20 to 30 minutes after its time, and it answers 404 for a missing one instead of a blank picture. In satellite-layer.tsx count a time as shown only once one of its tiles has really loaded, ask again for missing ones every 2 minutes, and keep the last real picture with ITS time. At 22:04 to 22:05 UTC the 21:40 picture was missing (404); Mexico City and Lima showed the real 21:30 clouds labelled 4:30 PM EST.
One test in satellite.test.ts pins the old address and must change; the other 424 radar tests I ran pass, and so do the 21 first-load tests (on the branch, not on the merged tree). Visible-light pictures (level 7) were not tried in the app. Diff: /tmp/claude-0/s/321482972071/scratchpad/read29/doubt/try-mexico.diff

## When the satellite pictures and lightning can't be loaded, the map says nothing and still shows a label

real: True; alsoLiveNow: True

REAL, misleading. With NASA's pictures and NOAA's map server blocked and the lightning feed answering 502, the map was empty, the label still read "GOES-East infrared, 4:20 PM EST", and no sentence said anything was missing. The cause is as described: the first picture counts as shown without being loaded.

The same code is on main, so it is live for anyone who switches the satellite layer on; I compared that by code only. The branch makes it worse because it offers this layer in place of radar.

**Smallest fix:** TRIED for the clouds, works. With the "really loaded" rule from the first finding, if no picture came after about 15 seconds the label goes and the note says "The satellites' clouds couldn't be loaded.", while the app keeps asking. I saw that sentence at Mexico City with the servers blocked.
Still to do: the same sentence for lightning, and the Spanish words. Neither was written or tried.

## The longer sentence covers the place's own dot on a small phone under a warning

real: True; alsoLiveNow: False

REAL and new, but SMALL rather than misleading. Pago Pago with a made-up Flash Flood Warning at 320x568: the note has 3 lines in English and 4 in Spanish and covers the dot; with main's sentence the dot is free. At 360x640 and 375x667 the dot stays free in both languages.

It needs a 320 px screen, a place no radar sees and a US warning at once, and the warning's own card still says "Pago Pago is inside it."

**Smallest fix:** TRIED, works. While a warning is open on a phone, say "No radar here. It may rain." / "Sin radar aquí. Puede llover." In my build the note was then 1 or 2 lines and never covered the dot at 320, 360 and 390 px. The Spanish words were put in by hand in the browser, not added to the app's translations.

## The button's words are cut off on both sides on common phones

real: True; alsoLiveNow: False

REAL and new. The text sticks out on each side by 25 px at 320, 13 px at 344 and 5 px at 360 in English, and by 11 px at 320 in Spanish. With text at 130% it is cut at every width from 320 to 412: 27 to 73 px in English, 10 to 56 px in Spanish.

At normal text size on a 360 px phone it looks bad but can be guessed. With large text the words can't be read, and that hits exactly the people who need large text. The button still works when tapped.

Large text was imitated with the page's base font size, not with a real phone's setting.

**Smallest fix:** TRIED, works. Let this button wrap: h-auto max-w-full py-1.5 text-left whitespace-normal in src/components/radar/map-notes.tsx. Nothing sticks out any more at 320, 360 and 390 px, at 100% and 130%, in both languages; the button is then 44 to 88 px high.
Left over: at 320 px with normal text, and at 360 px with 130% text, the notes still lie over the place's dot, with long or short button words alike. Shorter words ("Clouds and lightning" / "Nubes y rayos") don't cure that.

## In the archive the sentence speaks of now, and is untrue for places whose radar the app has

real: True; alsoLiveNow: True

REAL, misleading. Archive at May 6, 2024: Mexico City, Yellowknife, Berlin and St. John's all get "No radar sees X. It may rain there all the same." For Berlin and St. John's that is untrue: only the archive lacks their radar. Anchorage gets the right sentence.

The first half is live today: a build whose radar files equal main's says "No radar sees Berlin." for that date. The present-tense "It may rain" is new. Few people open the archive abroad, so it matters less than the satellite faults.

**Smallest fix:** TRIED, works. In the archive, use the sentence Anchorage already gets for every place outside the lower 48: "The radar archive has the lower 48 states only." Seen for Mexico City and Berlin in my build. It exists already, so no new words are needed.

## Large parts of Europe that no radar in the app sees get no sentence at all

real: True; alsoLiveNow: True

REAL and live; misleading, because an empty map marked "Seen by radar" reads as dry. Paris on a phone: no note, and "Seen by radar" in the time bar, also in the build whose radar files equal main's.

In the pictures themselves:
- Geneva, Vienna and Ljubljana lie in the German picture's grey "not seen" area.
- Riga and Tromso lie in the Finnish picture's grey.
- Oslo, Gothenburg and Trondheim are outside the Finnish picture.
By code all of these count as seen.

Two corrections: Wroclaw lies just outside the German rectangle and by code does get the sentence. Lille also lies in the Dutch picture's rectangle and is probably seen by it.

NOT CHECKED: the Dutch and Japanese pictures (refused here), so Lille, Seoul, Shanghai and Taipei are open.

**Smallest fix:** Don't build a second cure here. The branch europe-radar (cfa83c9a2) already replaces the rectangle with a mask of what the radars really reach (europe-seen.ts). I read that in code only and didn't run it. mexico-now needn't wait for it, since this fault is older. Until then, its text shouldn't claim that every unseen place gets the sentence.

## Germany's radar pictures fail to load: Berlin shows an empty map marked "Seen by radar"

real: True; alsoLiveNow: True

REAL and live by code; misleading while it lasts. With 88 requests for the German pictures blocked, Berlin had no note after 60 seconds and the time bar went on saying "Seen by radar". If only the list fails, the app does say "The radar for Germany couldn't be loaded." after about 35 seconds.

It needs the list to work and the pictures to fail at the same time, so it should be rare. Not caused by this branch. I ran it on the branch's build; on main I compared only the code.

**Smallest fix:** Say the same sentence when the pictures fail. This is already written on europe-radar (cfa83c9a2): a note when a picture failed, and a new try after 65 seconds. Read in code only, not run.

## With a single radar chosen, the sentence never appears, however far away the place is

real: True; alsoLiveNow: True

REAL and live. Fort Worth's radar (KFWS) chosen with Mexico City as the place: empty map, "Seen by radar", no sentence, also in the build whose radar files equal main's. The same with "nearest radar" at Chihuahua, 365 km from its radar (seen on the branch).

Someone who picked a far radar by hand did so knowingly, so that case is mild. "Nearest radar" is worse, because the app chose it and still says nothing. Not caused by this branch.

**Smallest fix:** TRIED, works. In single-radar view, when the place is farther from that radar than the app's own 350 km limit: "This radar doesn't reach {place}. It may rain there all the same." Shown for KFWS with Mexico City and for nearest radar at Chihuahua; rightly nothing at Dallas. Spanish words still to be added.

## Moving the map to a part no radar sees brings no sentence

real: True; alsoLiveNow: True

REAL and live by code. From San Antonio, five drags south until Mexico City, Oaxaca and Acapulco were in view: no sentence at any step. The note only speaks about the chosen place or a view that no radar touches at all.

Medium to small: people looking around Mexico from Texas can take the empty part for dry, but their own place is judged correctly. Not caused by this branch; on main I compared only the code.

**Smallest fix:** TRIED, works. Judge the middle of the view: "No radar sees the middle of this map. It may rain there all the same." On the same path nothing appeared for the first steps and the sentence came at the last two. Spanish words still to be added. I didn't test how it behaves along other coasts and borders.

## Small things around the sentence and the button

real: True; alsoLiveNow: False

REAL and small, except point 6, which I did not check. Points 1, 2, 4 and 5 are new with the branch.
1. True by code: the button goes away and the setting stays on for every other place.
2. Seen: after Enter the keyboard focus falls to the top of the page.
3. Seen: with other countries' radar switched off, Berlin says "No radar sees Berlin." By code that half is live already.
4. True by code: the sentence always says "rain", also at Utqiagvik in December.
5. Seen: Nassau gets the "too far" sentence without the button.
6. NOT CHECKED: Radar's first load at its limit after merging. The 21 first-load tests pass on the branch with my trial changes, but I didn't merge it with main, so the reader's warning about size stands.

**Smallest fix:** Point 5 TRIED: the button is offered at Nassau too, one condition in map-notes.tsx.
Point 4: "It may rain or snow there all the same."
Points 1 and 2: keep the button in place as an on/off switch ("Hide clouds and lightning"), which cures both.
Point 3: say "Other countries' radar is switched off."
Points 1 to 4 were not tried. Measure the first load on the merged tree before adding any words.

## Lakeview: a green dot and "Close to the side in the photo" stand under a sky and cloud that are completely made up

real: True; alsoLiveNow: False

REAL and misleading, but ALREADY CURED on main. At steps 1, 3, 69 and 71 I saw the green dot and "Close to the side in the photo" under a completely different sky.

It was in the version called live in the task (2723bc43c), whose website folder equals this branch's. Main's #509 (e1892ae7d, 21:20 UTC) now says "Close to the side in the photo, but the sky and the cloud are a guess" without green; I served main's website folder and saw that.

I can't open the live site from here, so I don't know whether #509 is installed there yet.

**Smallest fix:** Nothing more to do: #509 has it. Drop this branch, or bring it up to main, so the old words don't come back.

## The text about Dimmitt states how the back looked as a fact

real: True; alsoLiveNow: False

REAL and misleading, but ALREADY CURED on main. The sentence told the brown back as a fact, though the photo never shows it. It was in 2723bc43c. Main's #509 now says "The back is our guess".

**Smallest fix:** Nothing more to do: #509 has it.

## Three people were hurt at Dimmitt and the page doesn't say so, while it now says Lakeview did little damage

real: True; alsoLiveNow: False

REAL as an omission, and ALREADY CURED on main. NOAA's tornado record, which I downloaded, has Dimmitt on June 2, 1995, 19:02 as F2 with 3 injured and 0 killed. Hall County (Lakeview) on April 19, 1977 is F1 with nobody hurt or killed. Nothing on the page was false, but the contrast could suggest that nobody was hurt. Main's #509 now names the three people hurt.

**Smallest fix:** Nothing more to do: #509 has it.

## On a phone the button hides the lower half of the thin tornado

real: True; alsoLiveNow: False

REAL, small, and ALREADY CURED on main. At 390 px the button covered the lower 66 of the picture's 201 px, exactly where the thin funnel meets the ground, until the first tap. It was in 2723bc43c. Main's #509 puts the button below the picture.

**Smallest fix:** Nothing more to do: #509 has it.

## "Its size isn't known either" isn't quite true

real: True; alsoLiveNow: False

REAL, very small, and ALREADY CURED on main. NOAA's record has one tornado in Hall County that day, 30 yards wide and half a mile long. That it is the same tornado as in the photo is likely, not proven. Main's #509 now says "The photo doesn't show how big it was either."

**Smallest fix:** Nothing more to do: #509 has it.

## Without JavaScript the page tells people to swipe or move a slider that isn't there

real: True; alsoLiveNow: False

REAL, very small, and ALREADY CURED on main. With JavaScript off, "Swipe over the picture, or move the slider." stood above both pictures with neither button nor slider. Hardly anyone will meet it. Main's #509 leaves that line empty until the script runs.

**Smallest fix:** Nothing more to do: #509 has it.

## Both buttons have the same name

real: True; alsoLiveNow: False

REAL, small, and ALREADY CURED on main. Only the megabytes told the two buttons apart. It matters to people who use a screen reader; I read the names in the page, not with a real screen reader. Main's #509 names Dimmitt and Lakeview.

**Smallest fix:** Nothing more to do: #509 has it.

## On a phone held sideways the picture never fits the screen

real: True; alsoLiveNow: True

REAL, small, and the only one of the eight STILL on main after #509. At 844x390 the picture is 448 px tall under a 64 px top bar, so the top of the tornado and the slider can't be seen together. Turning still works, and the label under the picture still says what is a guess.

Tested in Chromium at phone sizes, not on a real phone.

**Smallest fix:** TRIED on main's page, works: @media (max-height:500px){.turn,.turn-slide{max-width:calc((100svh - 190px)*16/9);margin-inline:auto}}. At 844x390 the picture then runs from 70 to 270 px, the label from 282 to 308 and the slider from 308 to 352, all visible. It also fits at 667x375 and 568x320.

## Where a tornado warning shares an edge with a flash flood or severe thunderstorm warning, its double line turns into one thick line

real: True; alsoLiveNow: False

REAL and new; the one finding that should hold this branch back. My own build, two real storms:
- Oct 11, 2018, 20:00Z: tornado warning RNK 15 shares 33 km with a severe thunderstorm and a flash flood warning.
- Nov 5, 2022, 00:30Z: tornado warning TSA 33 shares 10 km with a flash flood warning.
Without the new layer the line is red, white, red. With it the white middle fills with dark red or orange and reads as one thick line.

The line stays red and the warning stays on the map, so nothing is lost. What goes is the sign that marks a tornado without color. Only with 3D ground on, tilted and zoomed in.

The branch has moved on to 2f8360e44, but these files are unchanged. NOT CHECKED: a real graphics chip or phone. I didn't recount how often warnings share an edge.

**Smallest fix:** TRIED, works. Add a third pass after the lines that paints the tornado line's middle in its casing's color, over anybody else's line, and sort tornado warnings last (about 10 lines in ground-outline-layer.ts and ground-outline.ts). Both real storms then show a clean red, white, red line. The layer's 3 unit tests pass. Still to add: a test with a tornado and a flash flood warning on one edge. Diff: /tmp/claude-0/s/321482972071/scratchpad/read29/doubt/try-outline.diff

## Orders for whole counties or zones (evacuation and the like) get no outline, though the text says orders do

real: True; alsoLiveNow: False

REAL, small. A made-up evacuation order for a whole zone got 0 pieces, and its edge still vanishes behind slopes. The code only takes look "storm", while zone orders are "area" or "edge".

For users it is no worse than the live app, where every edge behaves like this. What is new and wrong is the text in ARCHITECTURE.md and the code comment, which say that orders are included.

NOT CHECKED: a real evacuation order.

**Smallest fix:** Smallest: correct the two texts to "orders with a polygon of their own".
Better, TRIED: in edgesOf() also take act = 1 with look "area" or "edge" (a few lines, same diff as above). The made-up zone order then got 346 pieces and an unbroken edge across the ridge. Orders sort first and the 3000-piece limit keeps the last ones, so orders would be dropped before storm warnings. Zones that share an edge come as loose lines; the change takes them, but I tested only one whole zone.

## An order's outline can cover a storm warning's line completely where they share an edge

real: True; alsoLiveNow: False

REAL and new, but rare. A made-up evacuation order numbered above a severe thunderstorm warning on the same edge: with the new layer the storm's orange line is gone, without it the line is visible. That breaks the map's own rule that orders lie under storm lines.

The storm's area, its entry in the list and its details stay. I have no real case either, and by the app's own ranking an order seldom stands above a storm warning.

**Smallest fix:** TRIED, works. Sort in the map's own order: orders first, then storm warnings by number, tornado warnings last (one line in ground-outline.ts, part of the first outline finding's cure). In the same made-up case the orange line is back on top.
