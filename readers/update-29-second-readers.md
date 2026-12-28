# Update 29: words and warnings, 3D view and phones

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
