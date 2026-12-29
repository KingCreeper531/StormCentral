# Update 29: the last three readers and their doubter

# Reader: READY

RESULT: I found nothing that hides, delays or weakens a warning compared with live. All pictures, scripts and logs are in /tmp/claude-0/s/321482972071/scratchpad/read29b/words-warnings-desktop/.

FAULT OF THE TEST STAND, NOT OF THE BRANCH (matters to the other readers): on http://localhost:3381, /vendor/maplibre-gl-worker.mjs, /vendor/us-county-lines.json and /sw-push.js answer 404, because `postinstall` didn't run in wt/b29r. So maps there have no ground, no names and no warning outlines (boston-daily-desktop-en-new-full.png). I put the two vendor files in through my browser (the worker is byte for byte the one in b29r's node_modules). Make sure the real build runs postinstall.

SIDE BY SIDE WITH LIVE, minutes apart at most (Dec 28, 21:50 to 22:46 UTC):
- Daily desktop English at 12 places: Salinas PR (real Flash Flood Warning), Passaic, Delhi NY (Winter Storm Warning), Tahoe (Blizzard Warning from tomorrow), Boston, Haines AK, Reno, St. John's, Honolulu, Tokyo, Berlin, at sea.
- Daily phone English at Boston, Salinas and Haines; Daily phone Spanish at Salinas, Tahoe, St. John's, Berlin, sea and Reno.
- Radar desktop at Salinas, Boston, Tahoe, Haines, Delhi, St. John's, Honolulu, Reno, Tokyo and sea; Radar phone at Tokyo, sea, Salinas and Tahoe.
- Headline, warnings and their order, what to do, hour list and the text for screen readers were the same. Differences were only the loop's time, buffering, or parts still loading. Once the new version showed 'forecast couldn't be loaded' at Tahoe; I couldn't make it happen again with Open-Meteo answering 429, nor with the weather service slowed by 6 s (both versions the same), and that code is unchanged. The sea and land on Radar are bluer than on live, on purpose (night land).

FED WARNINGS (answered at api.weather.gov and at our /api/alerts):
- Tornado, dangerous-situation update, flash flood emergency, two and three at once, one from tomorrow, one that ends in a minute, one cancelled. On Daily desktop, Radar phone, and Radar desktop in Spanish (not every kind on every page).
- Same slab, order, steps and spoken text; the ended and the cancelled ones went away at the same second as on live. 'Issued' now gives the first issue, as intended.

THE SEVEN CURES:
- Silent radar (faked, Phoenix): new says 'No estimate here', live 'No rain to follow'.
- 'Top of its strong core' seen on a real storm.
- Archive 1999: 'Storm reports don't go back this far'; 2013 the same as live except 'Issued'.
- Band: hides only while the warning's line is in sight. It is there when scrolled away, under the search window and on a phone held sideways. On a low window it no longer covers the button that closes the column, and with the column closed the full slab shows.
- The low and high still to come: only read in the code and seen as equal sentences; no morning case came up.
- Spacing: only looked at in the pictures.

DESKTOP APP PRETENDED:
- Tray words and red/orange dot the same as live, in English and Spanish; each warning notified once.
- Visible for ten minutes: own place asked 24 times (live 21), saved place 8 (live 6), national list 11 in both. Hidden: each place 10 times (live 5), and a new emergency was told 47 s sooner than on live.
- The note stormcentral:alerts:watching is there only with the bridge; its `watch` is null with notifications off.

BLOCKED PICTURES: all forecast pictures blocked: 'Later: Not there right now', live shows an empty map. Forecast run found but its pictures failing, or one scan failing: the new note, live says nothing. Germany's radar blocked: the new one says so within 45 s, live didn't in that time.

DRIVE AND HEALTH: /drive and /api/drive answer 404 and no link leads there. /api/health has 'load'.

CODE READ line by line: src/lib/alerting, src/components/alerts, src/hooks/queries.ts (no difference), tray-words, asks, watch-note, warning-in-view, radar-column, mode-parts, health. Nothing told on live is lost. I also compared the new shortcut `mayBeWithin` with the exact distance in 300,000 random cases: none lost.

NOT CHECKED: a real desktop app or a real notification; sound (only the text for screen readers); light theme; very large text; UAV, Angler, Air and Professional pages; Safari and Firefox; the practice warning; river gauges, satellites and space weather (their hosts are refused here); speed (the machine was too busy to measure). My browser is stopped; I changed nothing in the repository or in b29r.

## (small) Desktop app: the new 61-second warning round is often answered from the kept answer, so a saved place is really asked only up to every 122 seconds

Not worse than live (live: up to 120 s), but the new promise of a round every 61 s is only partly kept. Steps: open Radar at El Reno with a faked window.stormcentralDesktop, notifications on, a second saved place (Tulsa), window visible for ten minutes, and write down every question to api.weather.gov/alerts/active. Tulsa was asked at 2, 64, 125, 246, 307, 369, 490 and 612 s: the rounds at 186, 430 and 551 s asked nothing. Reason: an answer is kept 60 s from its arrival (ownList, ttlMs = 60_000 in src/lib/feeds/alerts.ts), the round comes 61 s after the last round began (WARNING_EVERY_DESKTOP_MS in src/components/alerts/alert-checks.tsx). If the weather service takes more than 1 s to answer, the next round falls inside the kept minute. Log: /tmp/claude-0/s/321482972071/scratchpad/read29b/words-warnings-desktop/desk-visible-new.json (live: desk-visible-live.json).

**Proposed:** WARNING_EVERY_DESKTOP_MS = 65_000, or count the kept minute from when the question was asked. One line.

## (small) The new note 'The radar (forecast) pictures couldn't be loaded' goes away for 0.6 to 4 seconds at every new try, over an empty map

Better than live, which says nothing at all here. Steps: Radar at Boston, answer all pictures of one scan (or of the HRRR forecast run) with 503, stop the loop on that picture. Scan: note there at 5.7 s, gone 7.2, back 7.9, gone 8.6, back 11.8, gone 19.0, back 19.6, gone 30.1, back 30.7. Forecast: there 14.5, gone 18.4, back 20.4, gone 44.8, back 45.6, gone 73.0. In the gaps the map is empty without a word, and as a role=status it can be read out again each time. Times: /tmp/claude-0/s/321482972071/scratchpad/read29b/words-warnings-desktop/still.log; pictures there: still-fc-desktop-en.png, still-scan-phone-es.png, m6.png.

**Proposed:** In src/hooks/use-radar-loop.ts keep `lost` for that frame until one of its pictures has really come, not only until the next try begins.

## (small) Same on live, not new: while the page counts as hidden, the tray keeps saying 'El Reno: 53°F, clear' under a flash flood emergency

Doesn't hold up this update. Today's Electron app isn't affected: its pages always count as visible (backgroundThrottling: false, desktop/main.mjs:138). It matters for an app shell that lets a minimized page rest, which alert-checks.tsx itself describes. Steps: faked bridge, visibilityState hidden, feed a flash flood emergency at 780 s. The notification came at 795 s (live 842 s), but the tray still said 'El Reno: 53°F, clear' without a red dot until the window was visible again at 1262 s. The tray reads useAlertsHere, whose question rests while the page is hidden; the checks go on. Logs: /tmp/claude-0/s/321482972071/scratchpad/read29b/words-warnings-desktop/desk-hidden-new.json, desk-back-new.json, desk-hidden-live.json.

**Proposed:** With desktopBridge() there, let the place's own warning query go on in the background (refetchIntervalInBackground), or give the tray the list the checks just got.

# Reader: NOT YET

All pictures and scripts are in /tmp/claude-0/s/321482972071/scratchpad/read29b/view-3d-phones/ and I changed nothing outside that folder.

TEST COPY: localhost:3381 lacks /vendor/maplibre-gl-worker.mjs (404), so its map stays black in every browser. That is a fault of the served folder, not of the update. I gave my browser the live site's same file. Anyone testing on 3381 needs that too.

COMPUTER, looked at in the browser:
- Tilting over Denver (dark, zoom 5 to 16), Miami (light), Seattle (satellite) and Oklahoma City (3D terrain). The limit is 60.5 degrees up to zoom 11, 65.3 at 12 and 70 from 13. With terrain it stays 60.5, as the notes say. Names, signs, buildings and sky were fine.
- The loop playing at 70 degrees; El Reno's archive at several tilts, new beside live; a grid of taps near the horizon.
- The 3D button: at zoom 6 it says "Zoom in to see buildings in 3D". Without the 3D buildings setting it never reaches the horizon, which is by design.
- Tilt by right-drag, wheel and Shift+arrows, "Flat map" back, resizing the window: fine.
- Storm in 3D at El Reno, new and live: the same, and closing returns to the earlier view.
- Haze did not cover rain in any view I tried.
- Professional mode with four maps: they stay flat, with their warnings and names. Live's code was not compared there.

PHONES (Chrome with a phone's settings, notch margins injected):
- Radar at 320x568, 360x640, 375x667, 390x844, 412x915, and sideways at 812x375 and 667x375. English and Spanish, text at 100, 130 and 200 percent. Not every combination; about half beside live.
- Daily, UAV, Angler and Air at 320x568 and 667x375, and Daily also at 412x915 and 812x375, mostly on the new version only.
- "forecast from 10 AM" / "pronóstico de las 10 a.m.": I forced an older run. It fits in one or two lines and nothing is cut.
- 11 PM local time was checked with London, not a US place. The night land is readable, and rain and warned areas stay on black.
- Nothing lies under the notch.
- Is a phone still held to the old tilt? Yes, at 60.5 degrees with 3D on, as on live. Without 3D the map stays flat. Storm in 3D goes to 82 on both.
- The phone's lower panel is 12 px taller than live when its title has two lines (room so letters aren't cut), so the map is 12 px lower.

No page errors in any run.

NOT CHECKED: real phones, iOS Safari, real graphics speed; Broadcast mode; two-finger tilting; the horizon with live warnings (none were near, only the 2013 archive); velocity and lightning at the horizon; Professional mode's 3D volume tool; a US place at 11 PM; a full-size light or satellite picture with warnings at the horizon.

## (misleads) At the horizon, 'our estimate' shows no rain where the last scan has it: the far strip counts as out of view

Steps: computer, 1280x800, map setting '3D buildings' on, /?mode=severe&lat=45.2&lon=-120.8&name=Antelope, zoom 13.4, looking west (bearing 270), tilted all the way (70 degrees). Pause on the last scan: a wide green and blue rain band lies under the horizon. Step to the first estimate frame (+7 min): the band is gone and the land looks dry. Pictures: e2-horizon-scan.png and e2-horizon-est.png, side by side in m14.png (top row).

Cause, tested: src/lib/map/ground-in-view.ts groundTop() uses HORIZON = 0.85, so getBounds() starts at y=103, but the map draws ground, rain, warnings and signs up to y=57. The view was reported to end at longitude -121.21 while the picture reaches -122.69. When I made getBounds() reach y=60 in the browser, the estimate drew rain in that strip (m14.png, second row right).

The same bounds decide which countries' radars are asked for (use-mosaic-areas.ts), and lightning, signs and the rain check for the haze also use them. From reading the code, a warning's area is still drawn there; only its finer edge is not fetched. Live can't tilt this far with 3D buildings, so this is new. Rain in the strip was lost in the estimate in all three other places I tried too (m13.png).

**Proposed:** In ground-in-view.ts let groundTop() end where MapLibre really ends the ground: about y=57 instead of 103 in this view, a pixel or two below the edge. Add a test that the strip's far corner lies inside getBounds().

## (misleads) Toward the horizon a tornado warning's outline breaks into dots or is gone

Steps: computer, 1280x800, '3D buildings' on, /?mode=severe&lat=35.53&lon=-97.95&name=El%20Reno&at=2013-05-31T23:20Z, zoom 13, tilted to 70 degrees, looking at the El Reno warning from the west (center 35.5, -98.7, bearing 88). The near and far edges show only a few red dashes and the side is a dotted line; what's left is a faint red wash. Pictures: w1c.png (enlarged, sharp screen), w1-2-1-70.png, w1-1-1-70.png (normal screen), w1-2-0-70.png (nearer, zoom 13). I hid the radar in these to see the line. With the radar drawn, the red core and the tornado report sign are there but no red outline (m11.png), so the warned area can't be told from heavy rain.

The same edge on live at its lowest tilt (60.5 degrees) is clearly thicker: c2.png live, c1.png new. At live such far warnings were not in the picture at all, and the list beside the map still has the warning.

The app already cures this for the storm in 3D (src/components/map/layers/warnings-over-storm.ts with lineTimes(pitch), whose comment says far edges would be thin dashes in a low view), but not for this new view.

**Proposed:** Use the same widening, lineTimes(map.getPitch()), for the storm warnings' lines whenever the map is tilted past 60.5 degrees, not only while a storm is open in 3D.

## (misleads) A click on the sky opens a tornado warning

Steps: computer, 1280x800, '3D buildings' on, /?mode=severe&lat=35.53&lon=-97.95&name=El%20Reno&at=2013-05-31T23:20Z, zoom 13, bearing 240, tilted to 70 degrees. Click at (1100, 50), in the sky; the ground begins at y=57. The El Reno tornado warning opens with 'El Reno is inside the warning area'. Picture: b2-new-sky2.png.

In a grid over five views, y 34 to 58 found a storm warning across 39 to 41 of 41 columns, though nothing is there. Higher up (y 30 and less) and at y=62 it found none. Cause: beside() in src/components/map/layers/use-layer-click.ts searches a box of 6 and 14 px around the click. When that box crosses the true horizon it turns inside out and covers ground elsewhere. signs-layer.tsx (about line 180) builds the same kind of box. New: live doesn't reach a horizon with 3D buildings.

**Proposed:** In beside(), start the box no higher than the ground (groundBox/groundTop in lib/map/ground-in-view.ts), and look for nothing when the click itself is above it. Do the same for the box in signs-layer.tsx.

## (small) Professional mode on a phone held sideways with a notch: the tools take a third row and the maps shrink from 178 to 101 px

Steps: phone, 812x375, margins of 47 px left and right and 21 px below, Professional mode on, /?mode=professional&lat=45.52&lon=-122.68&name=Portland, two maps. New: three rows of tools, the maps are 101 px high, and Portland's mark and name lie half behind the map's own header. Live: two rows, 178 px, name free (but the map runs under the notch). Pictures: p1-new-812-1.png and p1-live-812-1.png, side by side in m34.png (top row).

The width is missed by about a pixel: with margins of 44 or 46 px it's still two rows (157 px high), with 47 or 50 px it's three. By size that means the small iPhones, such as the 12 and 13 mini (not tried on a real one). From 844x390 up it's two rows.

**Proposed:** Make the station list in Professional mode's tool row about 10 to 15 px narrower on low windows, or let it shrink, so the row fits at 812 px with 50 px margins.

## (small) Phone sideways at 667x375, storm in 3D: the color key covers the date, both hour arrows and part of 'Live' (the same on live)

Steps: phone, 667x375 with margins of 47 px, /?mode=severe&lat=35.53&lon=-97.95&name=El%20Reno&at=2013-05-31T23:20Z, tap 'See it in 3D over the map'. The key (Light to Hail likely) lies on the archive's card: date, 'An hour earlier' and 'An hour later' can't be reached, and only the end of 'Live' shows. Pictures: g3-new-667en-US1-0.png (English), g2-new-667es-US1-0.png (Spanish). Live is identical: g2-live-667es-US1-0.png. Not made worse by update 29, but plainly wrong.

**Proposed:** Leave the color key out while the 3D card and the archive's card are both open on such a low window; the time bar's 'Key' button still has it. This needn't hold up the update.

# Reader: READY

Nothing in the first seconds of the map is worse than live for a warning, and the outline, land and rain come earlier. One old fault that hides a warning's outline is in both versions and cheap to cure (first finding).

TEST SETUP
- The build at localhost:3381 lacks public/vendor/maplibre-gl-worker.mjs (404), so the real map never draws there. This is a fault of the test folder, not the branch, and it affects every reader who uses 3381.
- I ran my own copy of the same build with that file added, on port 3392. It is stopped and removed now; 3381 is untouched and still answers.
- I used Chromium with software graphics. The machine was often loaded by others, so times vary. A tornado warning at Reading PA was fed in.

TIMES, update 29 against live (first outline / land / rain, in seconds)
- Phone cold, 4x slower processor, 1.6 Mbit/s, 4 runs: 4.9 / 7.4 / 8.9 against 8.2 / 11.3 / 12.0.
- The same with the live app served through a local door like the build, 2 runs: outline 4.7 against 7.1, rain 7.6 against 9.8.
- Phone warm, 3 runs: 2.2 / 3.8 / 3.8 against 2.5 / 5.6 / 5.6.
- Computer cold, 2 runs: 1.9 / 3.0 / 3.4 against 3.1 / 5.2 / 4.9.
- 0.4 Mbit/s, 1 run against a local build of the older version: outline 17 against 27.
- On the cold slow phone the real map itself (moving loop, 3D button) comes about 6 to 7 s later than live. The picture covers that time, and ARCHITECTURE.md describes a later loop as on purpose.

LOOKED AT, NO FAULT FOUND
- Handover: no flash, doubling, blank or jump. Outline, land and rain stay in place; names and roads agree.
- Gestures during the handover: drag, pinch, wheel, zoom buttons and a tap on the warning are kept, and the tap opens the warning once. Two zoom taps timed out while the machine was busy; I did not count that as a fault.
- Daily to Radar and back five times quickly; Daily's small map; phone turned while the picture stands.
- Light, dark, living map with dark, satellite map, 3D buildings, single radar; satellite switched on while only the picture stood.
- Library refused (picture stays with a clear message, map comes by itself later), in English and Spanish. Library that never answers; own map files refused.
- A new warning given out, and one ended, while only the picture stood.
- Page frozen for 20 s in the handover; page left open ten minutes (memory steady, outline there).
- Opened offline: outline from the kept warning, 0.2 to 0.4 s when the device knows it is offline, about 3 s when it doesn't. About the same as live.
- El Reno at=2013-05-31T23:20Z, river gauge, history, a past tornado page, /broadcast, practice warning.

UNSURE
- Terrain switched on beforehand: no picture can stand in, so the map is blank for about 10 s in both versions. Served the same way, the outline came at 14.2 s against 14.1 s (medians of 5 pairs, later in 4 of 5, on average 0.4 s). That is within the noise; measure once more after it is live.

NOT CHECKED
- Real phones, Safari and Firefox.
- The app has no links with a zoom, so none were tried.
- The service worker was off in the timing runs and on only in the offline runs.
- Hawaii, Alaska, Canada; colour-blind safe colours; data saver; large text; desktop and Android apps.

## (hides or delays a warning) A tornado warning's outline disappears from the map 30 seconds after the map starts, if the map's worker file never comes (same in live)

Old fault, also in the live version, but plainly against the rule. Steps: phone 390x844, /?mode=severe&lat=40.34&lon=-75.93&name=Reading,%20PA, tornado warning over Reading. Let everything load except /vendor/maplibre-gl-worker.mjs, which gets no answer (a stalled weak line). The picture shows the outline. At 31.0 s (update 29) and 31.3 s (live) the outline and the land lines go, although the map has drawn neither. Rain, the place's dot and the red bar stay, and nothing on the map says that something is missing. Refusing the file instead gives the same result. Pictures: /tmp/claude-0/s/321482972071/scratchpad/read29b/first-map/pics/fail-hangworker-new.png, /tmp/claude-0/s/321482972071/scratchpad/read29b/first-map/pics/fail-noworker-new.png, live: /tmp/claude-0/s/321482972071/scratchpad/read29b/first-map/pics/fail-noworker-live.png. Cause: LONGEST_MS = { land: 30_000, scan: 10_000, warnings: 30_000 } in src/lib/map/opening-picture.ts line 74; partGoes lets a part go by the clock alone, counted from when the map has its style, even if the map never drew its own.

**Proposed:** In LONGEST_MS set warnings to Infinity (better land too), so the picture's outline goes only once the map has drawn its own. One line, plus a test that partGoes("warnings", …) stays false without `drawn`, however late it is.

## (misleads) When a new scan comes while only the picture stands, the rain goes out until the new one is loaded, and for that time nothing says so

Steps: phone, 2x slower processor, 0.6 Mbit/s, map library held back, tornado warning at Reading; wait for the next scan (about a minute). At 70.2 s the rain fades out, the land and outline stand there without rain, and the time bar already says 5:47 PM. "Loading radar" appears only at 71.7 s, together with the new rain, so for about 1.4 s the map looks dry at that time. On a faster line the gap was about 0.8 s. It lasts longer the slower the line is. The same code is in live, but there the picture stands only after the library is in, so it is met less often. Picture: /tmp/claude-0/s/321482972071/scratchpad/read29b/first-map/pics/fail-slowscan-new.png (second to fifth frame). Cause: setScan in src/components/map/opening-picture.ts sets the scan's canvas to opacity 0 as soon as another frame is asked for.

**Proposed:** Keep the old scan (and its time) on the canvas until the new one's tiles are in, as is already done when the view changes zoom. Or, smaller: call wait() at once in that branch, so that "Loading radar" shows from the first moment.

## (small) Over the picture it says only "Loading map", for minutes, never that it's taking long

Steps: Radar on a phone with the map library stalled, or arriving only half (status 200, cut off). Live says after 6.5 s "This is taking long. The connection may be weak." Update 29 shows the picture with rain and outline, which is much better, but its card says "Loading map" with no change, seen for 60 s with half a file and for about two minutes with a stalled one. The 3D button stays grey and the loop stands still without a reason given. Half a file is asked for only once in both versions. Pictures: /tmp/claude-0/s/321482972071/scratchpad/read29b/first-map/pics/fail-half-new.png, live: /tmp/claude-0/s/321482972071/scratchpad/read29b/first-map/pics/fail-half-live.png.

**Proposed:** In src/components/radar/map-stage.tsx let the card's `loading` text become SLOW_WORDS (src/lib/loading-words.ts, already in Spanish) once SLOW_AFTER_MS has passed.

# The doubter: each finding tried again

## A tornado warning's outline disappears from the map 30 seconds after the map starts, if the map's worker file never comes (same in live)

real: True; alsoLiveNow: True; blocksTheUpdate: False

Reproduced in both versions. Phone 390x844, Radar at Reading PA with a made-up tornado warning, /vendor/maplibre-gl-worker.mjs left unanswered. Update 29: outline and land go at 31.1 s. Live: 31.5 s (refused file on live: 31.4 s). Nothing is drawn in their place and the map doesn't say that something is missing. The red bar, the place's dot and the rain stay. It breaks the rule that a warning is never hidden, but it needs one particular file to fail, the red bar still tells of the warning, and update 29 makes it no worse. Picture: /tmp/claude-0/s/321482972071/scratchpad/read29b/verify/f1-sheet.png. The cure was tried by changing the served code in the browser only: with the file refused, outline and land were still there at 60 s and after moving and zooming; with the file arriving at 38 s, the map took over cleanly at 38.4 s (/tmp/claude-0/s/321482972071/scratchpad/read29b/verify/f1fix-sheet.png). Tilting the map still takes the picture away. Not checked: a real phone or a really weak line.

**Smallest fix:** src/lib/map/opening-picture.ts line 74: LONGEST_MS warnings and land to Infinity, so each part goes only once the map has drawn its own; plus a test of partGoes. Already done on update-30 in commit 6e99a78d7 (not on update-29). Worth bringing forward, but no reason to wait.

## When a new scan comes while only the picture stands, the rain goes out until the new one is loaded, and for that time nothing says so

real: True; alsoLiveNow: True; blocksTheUpdate: False

Reproduced on update 29. Phone, 2x slower processor, 0.6 Mbit/s, map library held back: the new scan came at 130.6 s, the rain was gone at once and back at 132.2 to 132.4 s. For about 1.5 s land and warning outline stand without rain under the new time, and only 'Loading map' is shown, not 'Loading radar'. Picture: /tmp/claude-0/s/321482972071/scratchpad/read29b/verify/f2-sheet.png. On live I did NOT see it in the browser. 'Also live' rests on the code: setScan is the same on origin/main, but there the picture only stands once the library is in, so it should be met much less often. Small to moderate: a dry-looking map for a second or two, longer on slower lines, and only when a scan arrives before the map is ready. Live shows a black map in that time, so update 29 is still the better one.

**Smallest fix:** src/components/map/opening-picture.ts, setScan: also call this.wait() in the branch that sets the canvas to opacity 0. Tried in the browser: 'Loading radar' then shows after about 0.5 s. The full cure (the old scan stays until the new one is in, plus the words) is on update-30 in commit 6e99a78d7.

## Over the picture it says only "Loading map", for minutes, never that it's taking long

real: True; alsoLiveNow: False; blocksTheUpdate: False

Reproduced with the map library stalled and with half a file, watched for 60 s each. Update 29: 'Loading map' from 2.3 s, unchanged to 60 s, 3D button grey. Live says 'This is taking long. The connection may be weak.' from 8.1 s. So a useful sentence was lost, but live shows a black map with neither rain nor outline there, while update 29 shows both. On the whole update 29 is clearly better. A half file is asked for only once in both. Picture: /tmp/claude-0/s/321482972071/scratchpad/read29b/verify/f3-sheet.png. Watched for 60 s, not for the two minutes the finder names.

**Smallest fix:** src/components/radar/map-stage.tsx: the card's loading text becomes SLOW_WORDS (src/lib/loading-words.ts, already in Spanish) after WORDS_AFTER_MS + SLOW_AFTER_MS. Already done on update-30 in commit 6e99a78d7.

## At the horizon, 'our estimate' shows no rain where the last scan has it: the far strip counts as out of view

real: True; alsoLiveNow: False; blocksTheUpdate: True

Blocks only the build that was read (9e2ca8579). The branch has moved on: origin/update-29 is now 05cdbc171 and has the cure (631bc8241), so nothing is left to do if that is what goes live. Reproduced at another place, Madera CA (37.0, -120.0): computer 1280x800, '3D buildings' on, zoom 13.4, looking west, tilted to 70 degrees. The last scan has a wide green and blue band under the horizon; one step on, in the estimate, it's gone and the land looks dry. The view is reported to end at longitude -120.41, while ground is drawn to -122.40. Live tilts only to 60.5 degrees and has no horizon, so it's new. It breaks the rule that what wasn't loaded is never shown as dry. Few people meet it: a computer, a setting that is off by default, tilted all the way. Picture: /tmp/claude-0/s/321482972071/scratchpad/read29b/verify/f4-sheet.png. On 05cdbc171 the estimate draws the band: /tmp/claude-0/s/321482972071/scratchpad/read29b/verify/f45-tip.png (top row). Not checked: lightning and which countries' radars are asked for, which use the same bounds.

**Smallest fix:** Put 05cdbc171 live, not 9e2ca8579. The cure is in 631bc8241: the view's bounds in src/lib/map/ground-in-view.ts reach to where the ground is really drawn.

## Toward the horizon a tornado warning's outline breaks into dots or is gone

real: True; alsoLiveNow: False; blocksTheUpdate: True

Blocks only the build that was read (9e2ca8579); origin/update-29 at 05cdbc171 has the cure (631bc8241). Reproduced: El Reno, 2013-05-31 23:20Z, computer 1280x800, '3D buildings' on, zoom 13, tilted to 70 degrees. The far edge is a row of broken red dots with gaps, and seen from the west the near and far edges are almost gone. Live at its steepest, 60.5 degrees, has a thin but unbroken line, so this is worse than live and weakens a warning on the map. The list beside the map still has the warning, and it needs a setting that is off by default. Pictures: /tmp/claude-0/s/321482972071/scratchpad/read29b/verify/f5-sheet.png, enlarged f5-crop.png, live f5-live-before.png in the same folder. On 05cdbc171 the line is thick and whole all around: f45-tip.png in the same folder.

**Smallest fix:** Put 05cdbc171 live. The cure is in 631bc8241: the lines are widened with the tilt whenever the map is tilted past the old limit, not only while a storm is open in 3D.

## A click on the sky opens a tornado warning

real: True; alsoLiveNow: False; blocksTheUpdate: False

Reproduced in 9e2ca8579: same view as the outline finding, bearing 240, tilted to 70 degrees. Clicks at (1100,50) and (1000,40), both in the sky, open the tornado warning with 'El Reno is inside the warning area'; (1000,20) opens nothing. On live, clicks at the same heights open nothing. It's wrong and puzzling, but it hides nothing, and what opens is a true warning, so it wouldn't hold up the update by itself. It's already cured on origin/update-29 at 05cdbc171 by the same commit as the two findings above: there all three sky clicks open nothing, and a click on the ground still opens the warning. Picture: /tmp/claude-0/s/321482972071/scratchpad/read29b/verify/f5-new-sky.png. Not checked: the signs' own click box in signs-layer.tsx, separately.

**Smallest fix:** Already in 631bc8241 (on 05cdbc171). Note for the finder's proposal: cutting the search box off at the horizon isn't enough. When I tried only that, (1000,20) opened the warning. A click above the ground must itself find nothing.

## Professional mode on a phone held sideways with a notch: the tools take a third row and the maps shrink from 178 to 101 px

real: True; alsoLiveNow: False; blocksTheUpdate: False

Reproduced at 812x375 with side margins of 47 and of 50 px: three rows, and the tools are 169 px high. With 0, 44 or 46 px it's two rows (113 px), and at 844x390 with 47 px too. Live has two rows at every margin, but its map runs under the notch. The row needs 660 px and has 658 at 47 and 652 at 50. By size this means the iPhone 12 and 13 mini. It costs map height, nothing is lost. No branch I looked at has a cure (update-29 at 05cdbc171 and update-30 at ada5c01ed both still have the old width). Picture: /tmp/claude-0/s/321482972071/scratchpad/read29b/verify/f7-sheet.png. Not checked: a real mini, and Spanish.

**Smallest fix:** src/components/pro/toolbar.tsx line 128: the station list's max-w-[12rem] becomes max-w-[11rem]. Tried with CSS in the browser: two rows at 47 and 50 px, and 'Nearest (KRTX)' still fits.

## Phone sideways at 667x375, storm in 3D: the color key covers the date, both hour arrows and part of 'Live' (the same on live)

real: True; alsoLiveNow: True; blocksTheUpdate: False

Reproduced and the same in both versions at 667x375 with 47 px margins: the date and both hour arrows can't be reached, 'Live' is partly covered. No phone I know has exactly that size: the real 667x375 ones (SE, 8) have no notch, and there everything is free. But it also happens at sizes that fit real phones: 693x320 with 40 px margins (an iPhone with enlarged display), in update 29 in English and Spanish and in live in English, and 640x360 with 24 px (a small Android with a camera hole), tried in update 29 only. There the date and both arrows are covered and 'Live' is free. At 812x375 all is free. It needs both the archive's card and the 3D card: without 3D nothing is covered. Close 3D brings the arrows back, so it's small. Pictures: /tmp/claude-0/s/321482972071/scratchpad/read29b/verify/f8-sheet.png and f8fix-sheet.png in the same folder (left as it is, right with the cure).

**Smallest fix:** src/components/modes/severe-mode.tsx, in the `short` branch where {scale} stands in its own card: change `!tools.drawing && <div ...>` to `!tools.drawing && !(on3d && archived) && <div ...>`. Both values are already there, and the time bar's 'Key' button still has the key. Tried by hiding that card in the browser: date, both arrows and 'Live' are free at all three sizes.

## Desktop app: the new 61-second warning round is often answered from the kept answer, so a saved place is really asked only up to every 122 seconds

real: True; alsoLiveNow: False; blocksTheUpdate: False

Real, but less often here than the finder saw. Faked desktop bridge, El Reno plus Tulsa as a saved place, answers after 0.4 s: update 29 asked for Tulsa at 0, 122, 183, 244, 305, 366, 427, 489, 550, 611 and 672 s, so one round of eleven asked nothing; a second, shorter run missed none. How often it happens depends on how long the weather service takes, since the answer is kept 60 s from its arrival and the round comes after 61 s. At worst it's as slow as live, which asked every 120 s, so nobody is warned later than today. Another reader's log shows the same warning notified again at every round; that came from the faked Notification having no title or text, and with a proper fake there is one notification. Log: /tmp/claude-0/s/321482972071/scratchpad/read29b/verify/f9.txt. Not checked: the real desktop app, or the real weather service's answer times.

**Smallest fix:** WARNING_EVERY_DESKTOP_MS = 65_000 in src/components/alerts/alert-checks.tsx. Already on origin/update-29 at 05cdbc171 (commit eaa1bc620). Tried in the browser on the served code: Tulsa was asked every 65 s, no round lost.

## The new note 'The radar (forecast) pictures couldn't be loaded' goes away for 0.6 to 4 seconds at every new try, over an empty map

real: True; alsoLiveNow: False; blocksTheUpdate: False

Reproduced with one radar scan at Boston answered with 503 and the loop stopped on it. The note was gone at 82.8 to 84.7 s, 85.5 to 86.4 s, 96.2 to 96.6 s and 126.0 to 126.4 s, each time over an empty map; between tries it stood for over a minute. Live says nothing at all there and shows an empty map with a time on it, so update 29 is already the better one. Small: a flicker, though a screen reader may read it out again. Pictures: /tmp/claude-0/s/321482972071/scratchpad/read29b/verify/f10-sheet.png (top left update 29, top right live; the empty fourth picture is a test server that was switched off, no fault of the app) and f10-new-1.png in the same folder. Not checked: the forecast pictures, Spanish, and a phone.

**Smallest fix:** src/hooks/use-radar-loop.ts: the frame stays `lost` until one of its pictures is in. Already on origin/update-29 at 05cdbc171 (commit eaa1bc620). I tried the same rule in the browser on the served code: the note stayed through all tries for 130 s. I couldn't watch the commit itself through a retry, because the server running it was switched off.

## Same on live, not new: while the page counts as hidden, the tray keeps saying 'El Reno: 53°F, clear' under a flash flood emergency

real: True; alsoLiveNow: True; blocksTheUpdate: False

Reproduced in both with a faked desktop bridge and the page marked hidden. A flash flood emergency was given from 492 s. The notification came at 550 s in update 29 and 602 s in live, but the tray still said 'El Reno: 44°F, clear' without a red dot until the window counted as visible again at 691 s, in both. Today's desktop app shouldn't be affected: its windows are set to keep running in the background (backgroundThrottling: false in desktop/main.mjs, the same on origin/main). I read that and didn't try the real app. So nobody meets it today, but it matters for the new desktop app being built, where a minimized page may rest. Then the tray would call an emergency 'clear', against the app's own rule. No branch I looked at has a cure (origin/update-30 at ada5c01ed doesn't). Log: /tmp/claude-0/s/321482972071/scratchpad/read29b/verify/f9.txt.

**Smallest fix:** src/hooks/queries.ts, useLocalAlerts: add `refetchIntervalInBackground: !!desktopBridge()` to the query. Tried in the browser on the served code: with the emergency given at 108 s and the page hidden, the tray turned red and said 'Flash Flood Emergency' at 121 s; without it only at 277 s, when the window came back (/tmp/claude-0/s/321482972071/scratchpad/read29b/verify/f11fix.txt). Do it before the new desktop app ships.
