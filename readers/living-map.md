# Readers' findings: living-map

Verdict: READY

## 1. (should) On the velocity picture, snow by day has the same gray as calm wind

Real data, Dec 28, 8:09 AM Central, KMPX Minneapolis, dark map, 1280x800, living map on, Velocity chosen. Snow ground was (81,83,87), a little deeper snow (94,94,99). The palette's 0-knot gray is (110,110,110), so at the usual radar opacity it comes out as (94,94,94). I calculated color distances of 5.3 and 3.0; the branch's own test asks for more than 8.5. In the picture, the gray between the two green bands at Litchfield is snow with no echo. It looks like measured calm air, and the key's middle step is the same gray. City lights at night are farther off: Detroit (70,67,73) 11.7, Chicago (90,87,97) 6.7 and at its brightest (107,101,106) 5.3. By calculation it is worse for color-blind eyes: 1.4 for thin snow by day and 1.6 for the brightest city, both red-blind. ARCHITECTURE.md line 418 says no snow and no city may look like an echo and that living.test.ts holds it, but that test only checks reflectivity from 5 dBZ up. Below 5 dBZ, the color-blind palette comes down to 3.3 to 4.0 for blue-blind eyes (calculated). What helps today: every echo has a dark rim, and the echoes' own colors stay right. It hides no rotation. Pictures: /tmp/claude-0/s/321482972071/scratchpad/lmr2/pics/real-mpx-vel-day.png and /tmp/claude-0/s/321482972071/scratchpad/lmr2/pics/real-mpx-vel-crop.png

**What to change:** While velocity is shown, draw no snow and no city lights, or make both much darker, or give snow a clear tint that velocity doesn't use. Have the key say so. Extend the "looks like no echo itself" test to the velocity palette and to echoes under 5 dBZ, or correct the sentence in ARCHITECTURE.md.

## 2. (small) Scattered single echo pixels turn into fields of black diamonds

Real clear-air velocity from KDTX (night forced in my browser) and KMPX (day), 1280x800, zoom 7.8. Each echo of about one pixel gets a plain spot around it of roughly 7 pixels, so over city lights or snow you see hundreds of black diamonds and hardly the echo inside. No color is wrong, but it reads as holes in the map. Pictures: /tmp/claude-0/s/321482972071/scratchpad/lmr2/pics/real-dtx-vel-crop.png and /tmp/claude-0/s/321482972071/scratchpad/lmr2/pics/real-mpx-vel-day.png

**What to change:** Hiding snow and lights on velocity, as above, also cures this. Otherwise make the whole area plain where many single pixels lie close together.

## 3. (small) The longer credits in an exported GIF cover the lower corner of a warning

GIF export at 480 px (480 x 404) from a 1100x640 window at zoom 8.6, with a made-up tornado warning over Detroit in my own browser. With the living map on, the credits take three lines above the time bar and lie over the lower left corner of the warning's outline. The living map's own sources fill about two of the lines, although near the warning nothing of it was drawn. I did not export the same loop with it off, so how much shorter the credits are then comes from reading the text. Picture: /tmp/claude-0/s/321482972071/scratchpad/lmr2/pics/t10-export2.png

**What to change:** In exports use a short credit ("Living map: NOAA, NASA, Mapzen"), or put the credits below the map picture.

## 4. (small) Unproven, from reading the code: a plugin picture below the radar can lie under or over the night, depending on which was switched on first

plugin-layers.tsx puts a "below-radar" picture in front of the base slot, and living-light goes in front of living-warned, which sits at the same place. A plugin picture that was there before the living map would be darkened by the night and get city lights over it; one added later would lie over them. I did not run this.

**What to change:** Give living-light a fixed place below all plugin pictures, and add a test for both orders.

## 5. (small) Unproven, from reading the code: with a see-through field over the whole map, the ground turns plain but the key still explains snow

Model fields, air quality, waves and the snow map are drawn between the two alpha layers. When one covers the whole view, the ground under it becomes plain everywhere, so living snow and lights disappear. living-key.tsx still says "Snow on the ground" with its steps, because it only asks whether the snow picture was loaded. My one try with the snow map had no such layer between the two, so it shows nothing either way.

**What to change:** When such a field is on, have the key say that the living map isn't drawn under it.

## Checked

Commit 1eb2fc0d9 on the dev server with software graphics. The earlier readers' main worry, city lights hiding a storm's core at night, did not show up in any measurement.

(1) Echo colors, living map off against on. I used the same made-up radar tiles in both: blobs of 2.5 to 14 km radius, -10 to 65 dBZ, radar opacity 0.85.
- Flat map, middle color distance 0 to 2.1 for every strength. Cases: dark at night over cities, dark by day over snow, light, streets at zoom 7, color-blind palette, single-radar velocity at zoom 8, phone at double pixel density, and a run with model and next-hour frames switched on.
- The largest single differences were 2 to 6 on the desktop. On the phone they were up to 12, apart from one group at 20 dBZ where about 1% of the pixels differed by up to 80; I did not trace that group.
- 3D terrain (Denver, tilted, night): ten echo middles read from the picture matched the expected color to within 1 step of 255, also over the city's lights.
- Coming on, playing, zooming, panning: I read the echo middles in every third frame. The mismatches (names, lines, tiles not loaded yet) were of the same kinds with it off. No see-through pixel in any frame.

(2) Real pictures of Minneapolis by day and Detroit at night. On reflectivity, snow and lights are clearly different from echoes. On velocity they are not: first finding.

(3) Tornado warning made up in my browser over Detroit at night: lights and snow are gone in and around it, outline and wash are clean. GIF export: right colors, no black or white patches. With the switch on in the usual looks, only radar layers were drawn between the two alpha layers.

(4) Failures.
- Snow picture 404, or snow time moved back 30 or 60 hours (both then past the 36-hour limit): the snow is left out and the key says \"Snow isn't available right now.\"
- /api/living answering 500: radar and map go on, no page error.
- Graphics context lost: a new map comes, with all living layers back.
- Switched on and off 10 times quickly, then 5 times with a wait: the counts of textures, programs, buffers and framebuffers came back to about the same each time, no errors.

(5) Off: no request to /api/living or /living, no living layer in the map. Opening Settings asks for nothing either. With the satellite map on, nothing of it is loaded.

Pictures kept in /tmp/claude-0/s/321482972071/scratchpad/lmr2/pics. My server is stopped and my worktree removed.

## Not checked

- Speed on a slow phone. My frame-time script failed four times on the busy machine, so I have no number. On 3D terrain in software graphics the radar was not fully loaded after 147 seconds with the living map on, against 54 seconds with it off. Those were single runs under different load, so this proves nothing, but somebody should time terrain with the living map on a real phone.
- 3D terrain by day over snow (Colorado): the radar had not loaded in my picture, so it was not measured.
- Model and next-hour pixels: the compared frame with it on was a next-hour frame. I did not confirm that a model forecast frame was ever measured.
- Canada's radar, air quality, waves and model fields: only the layer order was read, no pixels.
- Single-radar reflectivity: only looked at as NOAA pictures, not measured on the map.
- Archive and Broadcast mode: from the code the living map isn't drawn there; not run.
- Clouds and the severe outlook under echoes: neither was visible in my test. From the code, the ground under an echo becomes plain there too.
- 3D buildings, drawings, storm marks and plugins: by reading the layer order only (all but below-radar plugin pictures lie above both alpha layers).
- Video export and the screenshot button: not run. Only the GIF was made.
- No connection at all, a snow picture that never answers, and a device without the needed graphics features: not run. The code falls back to plain ground.
- Switching between dark, light and streets with it on: not run as a series.
- The server part (src/lib/server/living.ts beyond its first 60 lines, the API routes, the scripts) was not read.
- No production build, no real phone, no real graphics card.
