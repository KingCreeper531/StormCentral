# Readers' findings: flat-map

Verdict: NOT YET

## 1. (must) Satellite map on + its code doesn't load = the whole page is gone, warnings included

Proven in the production build of 212e4f893. Input: Radar open at Boston with a High Wind Warning in the list, the network drops new code files (as on a weak signal), then the switch "Satellite map (no clouds)" is turned on. Output: the page is replaced by "This page couldn't load. Reload to try again, or go back.", with 0 maps and no warning text. Browser error: "Failed to load chunk /_next/static/chunks/0lgzspcgk1_vd.js". Cause: src/components/radar/radar-map.tsx now loads SatelliteMapLayer with a bare dynamic(() => import(...)) and nothing around it catches a failure. In b3c8f86a9 it was a plain import, so there was no separate file that could be missing (read in the diff, the old version was not built). The switch had already been saved as on, so Radar needs that file again at every opening. With the network back, a reload worked. Unproven but likely: the same happens offline with the kept app, or after an update, when that file was never fetched.

**What to change:** Load it through LayerPart (layer-part.tsx), which other optional layers already use and which tries again, or put a PanelBoundary around it that draws nothing. Or go back to the plain import. Add a test in which the import fails and the map and warnings stay. AirMarks a line below has the same bare pattern; it was there before this branch.

## 2. (should) Streets look: freeways now have nearly the color of a High Wind Warning's outline

Seen today at Boston, zoom 9, Streets look, next to the live app: there freeways are white with a dark edge and the gold warning line stands out. On the branch they are #ffd980 and run beside and across the #daa520 outline as if they were part of it (I-95/Route 128 west and south of Boston). Computed color distance (CIEDE2000, radar at 85%, zoom 9) between freeway and High Wind Warning outline: over 20 dBZ rain 28 before, 11 now; over 25 dBZ 24 before, 10 now; over 35 dBZ 26 before, 9 now; for red-green color-blind eyes 20 to 25 before, 6 to 9 now. Wind Advisory: 13 to 18 before, 8 now. A Severe Thunderstorm Warning's orange over green rain: 35 before, 27 now, but for red-green color-blind eyes 20 to 22 before, 6 to 8 now (that outline is thicker and has a dark casing). The order is right: warnings lie above the roads. Only the color confuses.

**What to change:** Over the radar keep the white freeway with the dark edge in the Streets look too, or take a color no warning and no palette uses. A test could hold road colors a minimum distance away from the warning colors, also for color-blind eyes.

## 3. (should) From afar (zoom 4 to 4.5) the new names push away lightning marks and a hurricane's name

The state names (place_state) sit directly under the warnings and therefore above slot-tropical, where lightning and hurricane names are drawn. MapLibre places higher layers first, and lightning-bolts and trop-names are not allowed to overlap. Lightning, 943 test bolts at zoom 4.2: over the Plains 875 shown before, 693 now (790 with state names off); over the Southeast 861 before, 717 now (791 with state names off). Hurricane name, a test storm at 42 spots around the Carolinas at zoom 4.3: name missing at 2 spots before, 19 now, for example at 30.4,-81.6 (Jacksonville), 32.8,-81.6 (near Savannah) and 27.9,-81.6 (central Florida). Gulf and Florida: 9 before, 12 now. The hurricane's circle and cone stay, only the name goes. From zoom 5 on, old and new are about equal, except around Puerto Rico, where the new sea label takes a few spots (zoom 6.3: 3 before, 6 now).

**What to change:** Put place_state under the storm layers instead of between them and the warnings. Tried by moving it before slot-streets: the hurricane name is then missing at 11 instead of 19 spots (Carolinas) and 10 instead of 12 (Gulf). For the rest, let the current storm's name (trop-names) overlap or place it above the city names.

## 4. (small) San Francisco has no name between zoom 4 and just under 5; San Jose stands there instead

Center 37.8,-122.4, zoom 4, 4.4 and 4.8, both 1000x700 and 390x460: b3c8f86a9 shows San Francisco; 212e4f893 shows San Jose (and Fresno from 4.4) and no San Francisco. It is there at 3.5 and again at 5. Also Saint Louis is gone at zoom 3 to 3.5 and Detroit at zoom 3, where the old one had them. In return many cities that were missing now show (Boston, Philadelphia, Nashville, San Diego, San Juan, Honolulu side, Fairbanks, Juneau).

**What to change:** Put San Francisco in FAR_CITIES until zoom 5, or rank it ahead of San Jose there.

## 5. (small) Satellite map: in the country the ground turns nearly black when you zoom in past 16.3

Photos fade to about a third between zoom 16.3 and 17 because "our own houses and streets take over". Rural Oklahoma (34.93,-97.94): at zoom 16 a clear photo with trees, tracks and a pond, at 17.5 an almost black picture without a single house or road. Downtown Norman at 17.5 shows only two or three buildings on the dimmed photo. Someone looking at their own farm loses the picture.

**What to change:** Leave the photos at full strength, or much stronger than 0.2 each, at least where the sharp US pictures (USGS) are shown.

## 6. (small) Spanish: some far cities stay English next to Spanish ones

Language Spanish, zoom 3.5 to 4.9: "New York" stands next to "Nueva Orleans", "Filadelfia", "San Luis" and the state name "Nueva York"; from zoom 5 the same city is "Nueva York". The far list (place_city_far) shows its fixed English name only.

**What to change:** Give the far list a Spanish name where there is one (Nueva York) and use it when the language is Spanish.

## Checked

Code: the whole diff of 212e4f893 against b3c8f86a9 and the order of all layers (light, dark, satellite, streets, Professional, Broadcast), in the code and in the running map. Warning outlines, storm marks, rotation marks, reports, your own place's dot and name and the radar's meaning on the dark and light look are not covered: roads and county lines lie over the radar but under every warning, and all names lie under storm marks and reports.

Tests: 5 test files, 91 tests passed. One production build passed.

Names: 55 places in the US and Canada, zoom 3 to 14.5 in half steps, old against new. No city stood twice at one spot, except state and city of the same name (New York) and two real Kansas Cities. A neighborhood and a hill with the same name at zoom 13 to 14.5 was already there before. No name in the wrong state seen. Boroughs of New York are right, and a place saved as \"The Bronx\" is not doubled (our search uses that name). Puerto Rico, Hawaii, Alaska, Quebec and Halifax looked right. At zoom 6, New Jersey and Massachusetts lose their state names to city names.

County lines: in real tiles for Kansas, Georgia, Alberta, Ontario, Puerto Rico, Alaska, Louisiana and Virginia drawn once from zoom 8, no gap and no double line.

When something is missing: own map server blocked (the map still came with names, streets and warnings), all map tiles blocked (plain map with county lines at every zoom, radar, warnings and own place), fonts blocked (browser letters step in). Satellite tiles that fail first and come later: the holes close by themselves after 2 to 6 seconds, no page errors.

Speed: names per picture are about equal from zoom 5 on (zoom 7: 97 before, 88 now; zoom 8: 94 and 97). At zoom 4.3 there are 66 instead of 13. Time per step about the same on a busy machine.

Looked at, with today's nor'easter: New York, Philadelphia, Halifax, Chicago, Norman, Denver, Miami, San Juan, Honolulu and Anchorage, three zooms each, on a phone and a computer, each place in dark on one and light on the other (52 of the 60 pictures looked at). Plus Boston in dark, light, streets and gray satellite, Broadcast (dark) and Professional, and color satellite near Norman and in Red Deer, Alberta.

Already so before this branch, seen on the live app too: at San Juan, zoom 11, hospital marks push away the names of Bayamon, Guaynabo and Carolina.

## Not checked

No real hurricane and little real lightning over land today: both were tested with made-up points in the same layers. Color distances and color-blind eyes were computed, not tried with people, and only for the NOAA palette and the yellows of the color-blind-safe one. The Streets look over the radar was only looked at around Boston. Not every place was seen in both light and dark on both devices, and 8 of the 60 pictures were taken but not looked at one by one. Broadcast in light was taken, not looked at. The size of the first load against the old version was not measured in the app, because only one build was allowed; a test bundle with all map code was 8 KB bigger (1,505 against 1,497 KB, not compressed). The page crash was made by blocking the files in the browser, not on a real weak phone, offline or after a real update, and the old version was read, not built. Only Chromium with software graphics was used, no Safari, Firefox or real phone. River gauge data and one other data source were blocked or rate-limited here, so those layers were partly empty.
