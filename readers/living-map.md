# Readers' findings: living map (afe4960e8)

# living:honest

Verdict: NOT YET

## 1. (must) When the river feed freezes for more than 3 hours, the app says the rivers were just read and shows none high

In src/lib/server/living.ts, highRivers skips every reading older than 3 hours. If all are older, `newest` stays 0 and it returns `time: newest || now`, so the answer is stamped "now" with no high rivers. I ran the function with a river in major flood whose reading gets older. At 1.4 h it is shown. From 1.6 to 2.9 h the server answers "not available", which is right. At 3.1, 6, 24 and 48 h it returns high = nothing, time = 0.0 h old, and the server hands that out as fresh. I then rendered the Settings lines with that answer: "Rivers at their gauges: 10:00 AM EST", in Spanish "Ríos en sus medidores: las 10:00 a.m. EST", with no river colored. An outage during a flood therefore turns into an all-clear after three hours. An empty list from NOAA (`features: []`) takes the same path. ARCHITECTURE.md says the opposite: "all of them gone when the newest is 90 minutes old".

**What to change:** Never fall back to `now`. If NOAA sent high gauges but none is recent enough, throw, so it reads "River levels aren't available right now." Treat an empty list the same way: 204 gauges were high at 11:19 UTC today, so none in the whole country is not believable. To know the feed is alive on a quiet day, ask for the newest reading of all gauges. Add the frozen feed to living.test.ts.

## 2. (must) The key says only rivers without a gauge have no color, but rivers with a gauge in flood have none either

The key says: "Rivers without a gauge, and lakes, aren't colored." By ARCHITECTURE.md only 5,630 of 8,840 gauges have a line. I compared NOAA's list of 11:19 UTC today with reaches.json. 204 gauges were high and 42 of them get no color. That includes 12 of the 56 in minor flooding, all read within the last 2 hours. Examples: Pee Dee River at Pee Dee SC (19.55 ft, flood stage 19), Northeast Cape Fear River at Burgaw and Chinquapin NC, Contentnea Creek at Hookerton NC, and the Pawcatuck at Westerly RI (8.55 ft, flood stage 7). Someone who knows the Pee Dee has a gauge will conclude from the key that it is not flooding. Gauges at their usual level and gauges silent for more than 3 hours also have no color, and nothing says so. If no high river is in view, the key has no word about rivers at all, even with a flood warning on the screen. In the Altamaha picture most of the river inside the flood warning is plain gray.

**What to change:** Replace the sentence with a true one, in both languages, for example: "A river with no color isn't always safe. It may be at its usual level, have no gauge, or have one we can't show. Go by the warnings." Show it whenever the map is close enough for rivers (zoom 5 and up), not only when a high river is in view.

## 3. (must) On the dark map lying snow is wiped out around all rain and snow on the radar, and nothing says so

The land shader in ground-layer.ts ends with `mix(land, u_plain.rgb, u_plain.a * gives)`. The dark look sets that to 0.95, so within about 60 miles of any echo of the last hour 95% plain ground is drawn over the snow. Warned areas and tracked storms do the same. I ran the app's own functions (snowDepths, widened) on NOAA's snow and radar pictures of 11:21 UTC today. Of the snow-covered area of the lower 48, 26% was wiped out nearly whole and 48% was more than half gone. NOAA has snow at Ely MN (4 to 10 in), Brainerd MN, Syracuse NY, Burlington VT and Lake Placid NY. The map draws 80 to 95% bare ground over all of them. The one-hour memory of old echoes makes it more than that. The pictures storm-beside-snow and squall-over-snow show it: black ground around the band, and snow only farther off. The key still says "Snow on the ground, NOAA's analysis of ...", and neither the key nor Settings mentions the hole. Someone looks for snow exactly where it is snowing and sees none. In the fading edge deep snow also gets the gray that the key calls "Under 4 in". Light maps are not affected.

**What to change:** Say it in the key next to the snow on the dark map, for example: "Not drawn near rain or snow on the radar, so that the radar stays clear. There can be snow there." Put the same under the switch in Settings. Keeping a faint snow tint or pattern under the radar would also help.

## 4. (should) "The ground as it is now" isn't true for snow or for city lights

The switch says: "The ground on the radar map as it is now: snow, high rivers and, on the dark map, night and city lights."

Snow: NOAA's file of today is valid 02:00 UTC and arrived at 11:05 UTC, so it is 9 hours old when it comes. If it comes once a day, it is about 33 hours old before the next one. The app keeps it for up to 36 hours. Snow that fell in the last hour is never on it. The key gives the time, but not what follows from it, and it has no snow line at all when no snow is in view.

City lights: they are a 2016 picture. The key says "City lights: NASA, 2016", but nothing says they are not live. During a power cut after a hurricane or ice storm the dark city keeps shining under "as it is now".

The note in now.ts ("of midnight UTC and comes six hours later") also doesn't match today's file. If NOAA is two or three hours later than today, all snow goes off the map.

**What to change:** Change the switch's sentence, for example: "Snow on the ground (NOAA, once a day), high rivers and, on the dark map, night and the cities' lights as of 2016." In the key add "Snow that fell or melted since isn't on it" and "City lights: NASA, 2016. Not live, doesn't show power cuts". Show the snow line whenever the map shows part of the lower 48, also when there is no snow in view. All of it in Spanish too.

## 5. (should) The time given for the rivers is the newest reading in the country, not that of the rivers one sees, and the key gives none

highRivers takes the newest reading of all high gauges, also of those with no line on the map. I ran it with one river read 2.9 h ago and another gauge without a line read 6 minutes ago. The first river is drawn and the time shown is 6 minutes ago. The repo's own test expects exactly that (gauge "NOLINE"). In NOAA's list of 11:19 UTC today the newest reading was from 10:20, but half of the rivers the map would color were read at least 1.6 hours before, the oldest 2.6 hours. Small rivers can rise a full flood step in that time. Settings shows that one time. The key only says "Rivers at their gauges" with no time, though the snow and the lights beside it are dated.

**What to change:** In the key say "River levels as measured in the last 3 hours, not the forecast". Settings should say the same, or give the oldest reading that is drawn. The words "not the forecast" also explain why the Altamaha is yellow ("Near flood stage") inside an active flood warning.

## 6. (should) A missing part is only mentioned in Settings, and a snow picture that didn't load isn't mentioned at all

With no snow and no rivers available I rendered the key: it says only "City lights: NASA, 2016". The lines "Snow isn't available right now" and "River levels aren't available right now" are only in Settings, under the map style. On the map, missing snow looks just like bare ground.

Worse is a picture that fails to load. usePicture (living-layer.tsx) tries three times within about 35 seconds plus timeouts, then gives up until the picture's address changes. For snow that is the next day. The store still gets the snow's time, so Settings says "Snow on the ground: Sun 1:00 AM" with none drawn. If an older picture was there before, `grid` is not cleared either, so the key goes on explaining snow that is gone. If the graphics layer fails (`ground.works` is false), Settings still lists every time. I traced this in the code and did not reproduce it in a browser.

**What to change:** Repeat the "isn't available right now" lines in the key whenever the living map is on. Tell the store what is really drawn: after the last failed try set that part to missing and clear `grid`. Try again every few minutes instead of giving up for the day.

## 7. (should) The credit is missing on the whole-country view, where snow and city lights are most visible

The credit line hangs on the rivers' source, whose layers start at zoom 5. MapLibre only lists sources that have a layer visible at the current zoom. I tested it in Chrome with the app's MapLibre 6.13. At zoom 3.6 and 4.9 the credits are empty. At 5.1 and 7 they read "Living map: NOAA / NWS (snow, rain, rivers), NASA (night lights, plants), Mapzen Terrain Tiles". Exported pictures use the same list (lib/map/credits.ts), so a shared country picture carries NASA's lights and NOAA's snow without naming them.

The line also leaves out GIBS, which NASA asks to be named (from memory, I did not look up its terms). The app's satellite layer does name it ("NASA GIBS"). It also leaves out the elevation sources that the app's own terrain credit names (SRTM, USGS 3DEP, GMTED, ETOPO1).

**What to change:** Hang the credit on something visible at every zoom, for example an invisible layer without a minimum zoom on a source of its own. Write "NASA GIBS (Black Marble 2016, VIIRS plants)", "NOAA / NWS NOHRSC (snow)" and the terrain credit the app already uses.

## 8. (should) In Broadcast mode the living map goes on air with no key, date or word

radar-map.tsx leaves flood zones and signs off the air with the note "Neither is for a small video, where their words would be missing". The Living layer three lines above is only left out for archived days, not while broadcasting. The key exists only in KeyPanel, which Broadcast mode doesn't use. A streamer who has the living map on shows viewers snow of the evening before, lights of 2016 and colored rivers as if live, and the hole in the snow around the radar too. Traced in the code; there is no picture of it.

**What to change:** Leave it out while broadcasting, like the flood zones, or put one line on the picture, for example "Snow: NOAA, Sun 9 PM. Lights: 2016".

## 9. (small) Snow under 0.4 inch isn't drawn, and the key says "Under 4 in"

In NOAA's own legend the first step, "0 - 0.39" inch, is fully transparent, and the first color starts at 0.39 inch. The comment in server/living.ts ("from a hundredth of an inch up") is wrong. A dusting, which is enough to make roads slick, looks like bare ground.

**What to change:** Write "Half an inch to 4 in" (1 to 10 cm) for the first step, or add "A dusting isn't shown". Correct the comment.

## 10. (small) Wet ground, green land and hills aren't in the key, nor that everything ends at the border

On the dark map soaked ground is darker, green land is greener and the hills are shaded. Settings has a line for rain and one for plants. The key names none of them, and it is empty when no snow, high river or city light is in view (Texas at noon). Snow stops sharply at Canada (49° north in the pictures), and only the switch's text says "Lower 48 states". From Detroit or Buffalo, Ontario looks free of snow.

**What to change:** Add one line to the key: "Darker ground: rain of the last 6 hours. Greener: plants, the last 8 days. Only in the lower 48 states, so no snow is shown in Canada or Mexico."

## 11. (small) "Up to 5 mi each way" is as the crow flies, and the water is often much longer

make-rivers.ts takes everything of the river's name within an 8 km circle around the gauge. I measured the lines in reaches.json: 3,722 of 5,630 gauges have more than 10 miles of line and 1,289 more than 15, up to 33 miles on winding rivers. Side channels count too. Five of the 162 rivers that would be colored now also have a separate piece not joined to the gauge's own water, for example the Wanaque in New Jersey, 7 km from its gauge.

**What to change:** Say "within about 5 miles of the gauge, which is our guess", and leave out pieces that aren't connected to the water at the gauge.

## Checked

I read all code of the three commits: server, map layer, shader, key, Settings lines, Spanish words and the two scripts that made the pictures and river lines. I looked at 10 of the pictures, shrunk.

In my own worktree (removed since) I ran the app's functions:
- River readings of 0.5 to 48 hours.
- What is still drawn by age. After 1 h: snow, wet ground, plants, rivers. After 6, 24 and 33 h: snow and plants. After 36 and 48 h: plants only.
- The key and the Settings lines rendered in English and Spanish, in three states.

I tested in Chrome at which zoom the credit appears.

I asked NOAA five times in all: the snow's time and legend, the list of 204 high gauges, one snow and one radar picture. From that I counted which flooding rivers stay uncolored and how much snow the radar's room hides.

What is right:
- The snow steps in the key match NOAA's legend.
- The dark-map key gives the year 2016 for the lights.
- The 5-mile stretch is called our guess in both languages.
- Every living-map word I rendered in the key and Settings is in Spanish.
- Archived days leave the living map out.
- A phone that goes offline drops rivers after 1.5 h and snow after 36 h.

## Not checked

- I did not run the whole app in a browser, so what the key looks like on screen, the failed snow picture and Broadcast mode are traced in the code only.
- NASA was not asked: that the lights are the 2016 picture comes from the script, and that GIBS wants to be named is from memory, not looked up.
- Whether NOAA's snow file comes once a day or more often, and how late it can be, I saw for one file only.
- How often the river feed really freezes is unknown.
- Whether the numbers in ARCHITECTURE.md about nearby gauges (66% and 94%) are right, I did not recount.
- Colors, readability, speed and battery belong to the other readers.

# living:storms

Verdict: NOT YET

## 1. (must) At night, bright city lights can hide the core of a new storm over a city, and can themselves look like a storm. The author measured and named only daytime snow.

Computed from looks.ts, the ground-layer.ts math and the two radar palettes, at zoom 6 (where the app opens), dark map, night, where the ground hasn't given way yet. Numbers are the color difference (dE) between echo and ground, against today's map.
- Brightest city (#ffe5a0), usual palette, usual eyes: 40 dBZ 50 of 111, 60 dBZ 32 of 86. Weakened, but visible.
- Slightly dimmer city (light 0.85), usual palette: red-blind at 20 dBZ 13 of 71, green-blind at 20 dBZ 22 of 65, blue-blind at 45 dBZ 11 of 80.
- Brightest city, COLOR-BLIND SAFE palette: 60 dBZ is 3 of 87 for red-blind and 3 of 86 for green-blind eyes, 15 of 88 for usual eyes. The strongest core vanishes for exactly the people that palette is made for.
- The other way round, for green-blind eyes a city (#efbd82) differs by dE 1.0 from a 63 dBZ echo in the safe palette, so it reads as a violent storm. In the usual palette the closest match is dE 5.9 (#856744 against 57 dBZ).
This isn't rare: 4,448 pixels of the 1024-wide light picture (about 3 miles each) are at 0.9 or brighter, at nearly every large metro. In country-night-dark-computer.jpg, Dallas, Atlanta, Chicago and Miami are solid pale yellow patches.
Once the ground has given way, 97% or more of today's clearness is left, so the give-way itself works. The gap is the time before it (see the next findings). living.test.ts has no case of city light without give-way, and ARCHITECTURE.md line 411 speaks only of daytime snow.

**What to change:** Cap the glow at the strength it already has close in (0.12 at zoom 8.5) at every zoom. Computed: at least 82% (usual palette) and 81% (safe palette) of today's clearness for usual eyes, and at least 60% and 78% for any eyes, even with no give-way. Add 'brightest city, echo not yet known', both palettes, all four kinds of eyes, 5 to 65 dBZ, to living.test.ts.

## 2. (should) "2 to 8 minutes" isn't true for small new storms: many are never counted while they stay small

src/lib/server/living.ts, widened(): `if (any[i] < 2) continue`. A block of 4x4 pixels (one pixel is about 5 km / 3 miles) counts only with 2 or more echo pixels. I ran round storms at random positions through the same count:
- 8 km (5 miles) wide: missed in 53% of positions at 35N, 42% at 40N.
- 10 km: 18% and 12%. 6 km: 96% and 91%. 14 km or more: 2% or less.
On the real mosaic of Dec 28, 11:20 UTC, 24 of 342 echo areas (4 or more full-detail pixels) lay on ground giving way less than half. The largest was about 75 km2, up to 16 dBZ, near 66.8 W, with give-way 0. One on snow near 95.0 W covered about 35 km2 at 8 dBZ, with give-way 0.10 to 0.18.
A new thunderstorm is typically this size, and a miss lasts as long as it stays this small, unless a tracked cell or a warning triggers the give-way.

**What to change:** Count a block with 1 echo pixel. If that lets in too much clutter, ask NOAA for the picture at 2048 wide and keep 2. Correct the sentence in ARCHITECTURE.md and the settings text if it says the same.

## 3. (should) The loop's forecast frames, and old frames of a 2 or 4 hour loop, put storms on ground that never gives way

The give-way knows only the echoes of about the last 65 minutes and roughly 60 miles around them, fading: 0.84 at 24 miles, 0.58 at 36, 0.28 at 47. living-layer.tsx takes nothing from the loop: neither its frame nor whether it plays. The loop by default runs into the next-hour estimate and the 6-hour model forecast.
I laid today's real model forecast tiles (run 09 UTC) over the give-way map of 11:20 UTC, counting pixels over snow of 20 dBZ or more whose ground gives way less than half:
- 13:30 UTC: 0 of 604. 15:00 UTC: 6 of 848. 17:00 UTC: 121 of 1,439 (8%).
- At 17:00 UTC, 183 of all 2,440 echo pixels over snow had no give-way at all.
The example is in the author's own storm-beside-snow picture: bright snow lies just east of the line in western Minnesota, where the later frames move it. This lasts for all those frames, not for minutes. The same holds for frames older than an hour in the 2 and 4 hour loops (from reading the code). The archive is fine: the living map is off there.

**What to change:** When the frame shown isn't a scan of the last hour (forecast, next hour, or older), draw snow and lights as if everything gave way (gives = 1 everywhere). It is one number passed to the shader.

## 4. (should) The simplest rule for the first echo: never draw the snow and lights at full strength (a floor under the give-way)

Is the author's gap acceptable? For a snow squall on daytime snow, usual palette and usual eyes: yes, for a few minutes. 20 dBZ keeps 61%, 25 to 30 dBZ 87 to 89%, 35 dBZ 96%, and a warned squall gets the plain ground at once.
Three cases are worse than the "34 to 50%":
- 0 to 4 dBZ keeps 12 to 24% (dE 7 to 9). About 10% of today's echo pixels over snow are below 5 dBZ.
- Snow on a sunlit slope: 29% at 20 dBZ for green-blind eyes.
- The color-blind safe palette loses the STRONG echoes: 45 dBZ keeps 28% on deep snow (dE 17) and 23% on a lit slope (dE 15) for green-blind eyes, 44% for usual eyes.
The two rules suggested in the task don't close this alone. "Dim near any echo of the last hour" is what the code already does and can't know the first echo. "Dim while the loop plays" doesn't help somebody looking at the newest scan, where the loop stands still.

**What to change:** Use gives = max(gives, 0.65) wherever the radar layer is on. Computed for daytime deep snow (#333537): at least 69% (usual palette) and 74% (safe) for usual eyes, 63% and 64% for any eyes. A floor of 0.75 gives 77%, 81%, 72% and 69%. Bright snow stays possible with the radar switched off. With the capped glow and the frame rule above, the gap is closed without any new feed. If the author wants to keep brighter snow, 0.5 is the least: 60% and 66% for usual eyes, 50% for any eyes.

## 5. (should) An empty or frozen radar picture counts as "no rain anywhere", so snow and lights go to full strength

I ran an all-transparent 1024x640 picture through widened(): give-way 0 everywhere, which is full snow and full glow. radarAt() checks only the picture's width and channels, not whether anything is on it. echo() names the picture by the minute it was asked for ("the picture itself has no time"), so a mosaic that stopped updating also counts as fresh.
The app's own country mosaic would then be empty or frozen too, but its stand-in tiles and any single radar still show the storms, over full-strength ground.
The other failures are handled: a late picture is used for up to 15 minutes, and a failed or older one makes the ground give way halfway, for as long as the outage lasts. Halfway keeps 50% or more on snow, but only 29% (35 dBZ, green-blind eyes) over the brightest city; the capped glow raises that to 89%.
That NOAA really sends such a picture is unproven; the app's handling of it is tested.

**What to change:** Treat a picture with no echo at all in the whole country as unknown (null, which makes it halfway or the new floor). Where NOAA's layer has a newest time, use it for the age instead of the minute asked.

## 6. (should) In Broadcast mode, and for anyone with "storm cells" off, a tracked storm doesn't clear the ground

radar-map.tsx passes `cells={d.cellList}`. In use-radar-data.ts, `cellList = layers.showCells ? drawnCells : tvsCells(drawnCells)`, so with the cell markers off only cells with a tornado signature are left. broadcast-store.ts (FEW_SIGNS) has showCells: false, so on air an ordinary tracked thunderstorm never triggers the give-way. ARCHITECTURE.md says the ground goes back "at once where ... a storm is tracked". Warnings have the same dependency: with the warning layer switched off (`d.alerts.drawn` false) an empty list is passed.
The viewers can't adjust anything themselves and see whatever the presenter has on. From reading the code, not run in a browser.

**What to change:** Give the living map the full list of tracked cells and all warnings, whatever markers are switched on. Or switch the living map off in Broadcast mode at first.

## 7. (should) At night the dark band meant to protect warning and watch lines lies under the city lights, so it doesn't work there

The band (living-warned) is added first, by a child component, and the light layer is added after it, both directly before the same slot, so the light ends up on top. The street lamps go between the two.
The author's own picture confirms it: in country-night-dark-computer.jpg (right half) the glow of Orlando and of Florida's east coast touches the green flood warning line and the pink marine line directly, with no dark band, while the band is visible on the water side.
Measured line contrast at zoom 6 over the brightest city, today / as drawn / as intended:
- Tornado Watch 13.6 / 1.2 / 17.2
- Flood Warning 10.7 / 1.1 / 13.4
- Winter Storm Warning 5.7 / 1.8 / 7.9
- Wind Advisory 7.6 / 1.4 / 10.3
Watches, advisories and winter storm warnings have thin lines (1.1 to 1.2 px) without a dark edge, so a Tornado Watch's line fades out across a metro at night. Tornado, severe thunderstorm and squall warnings are safe: they have their own dark edge, and the ground gives way there. living.test.ts calculates with the band on top, so it passes although the map does it the other way round.

**What to change:** Add the light layer and the street lamps before `living-warned` when that layer exists, as the rivers already do (line 178), and add a test of the real layer order.

## 8. (should) On the light and streets maps the hill shading weakens echoes permanently, and nothing gives way there

Only the dark look has the give-way. On flat light ground 90% or more is left, which is fine, and flat ground is all the author's test measures.
- Shaded slope (relief -0.6): 20 dBZ keeps 59 to 69% (dE 12 to 14). In the color-blind safe palette 50 dBZ keeps 33 to 37% (dE 4 to 5).
- Steepest slope (relief -1): 45 to 50 dBZ in the safe palette keeps 6 to 18% for green-blind eyes (dE 1 to 3), which is invisible.
How often: 2.7% of all pixels in the close-in hill pictures are that shaded, but 22.5% in the Washington Cascades and Olympics piece, where 14.7% are at -0.8 or steeper.

**What to change:** Weaken the shade on the two light looks (second number of `hills`, now 0.17 on land and 0.24 on snow) until the safe palette at 45 to 50 dBZ keeps about 80% at relief -1, and test on the steepest slope as well as on flat ground.

## Checked

Ran the code's own colors and formulas at afe4960e8 (looks.ts, the math of ground-layer.ts, the usual and the color-blind safe radar palette, radar opacity 0.85) for usual, red-, green- and blue-blind eyes, 0 to 65 dBZ, on: day and night snow, thin snow, bare land, lit and shaded slopes, city light at zoom 5.5 to 8.5, river colors, and all three looks, with give-way 0, half and full.

Also ran the server's give-way code on two real NOAA radar pictures of Dec 28 against the full-detail mosaic, on an empty picture, on small round storms, and against today's model forecast tiles. About five calls to NOAA in all.

What holds up:
- Once the ground gives way, 95% or more of today's clearness is left in every palette, for all eyes.
- Over the whole country today, only 0.08% of echo pixels were on ground that hadn't given way.
- Warned squalls, thunderstorms, tornadoes and flash floods clear the ground at once.
- Tornado markers, report icons and lightning lie above everything with their own edges, so I found no weakening (read, not measured).
- Rivers don't give way, but are thin lines far narrower than a storm.

Your questions:
- Single radar: the trigger is still the country mosaic, so echoes only that one radar sees don't clear the ground. Fast winds (20 kt and more) stay clear on snow; light winds (0 to 5 kt, gray) fade.
- Canada: NOAA's mosaic covers it up to the picture's edge (52.6 N), so the ground gives way there too. No snow is drawn in Canada, but its cities glow, so the night finding applies to Toronto and Montreal. Farther north there is only night dimming, and echoes keep 93% or more.

My worktree, results and shrunk pictures are removed. Nothing in the repository was changed.

## Not checked

I didn't run the app in a browser. The layer order was read from the code and confirmed in the author's night picture; Broadcast mode, storm cells off and old loop frames come from reading only.

Also not checked:
- Whether NOAA ever really sends an empty or frozen mosaic.
- How the suggested floor and capped glow look; I only computed their clearness.
- Whether Canadian warnings carry names that trigger the give-way. It matters little, since no snow is drawn there.
- Satellite and 3D views, exported pictures and GIFs, and phones that can't draw the layer.
- The dE numbers are a calculation, not a test with people. The storm shapes in the small-storm test were perfect circles.
- Today's snow and forecast are one winter morning; a spring outbreak at night over cities wasn't measured on real data.

# living:load

Verdict: NOT YET

## 1. (must) A stranger can freeze the whole server for seconds with one burst of 100 requests for the largest snow picture

The picture address takes any width that divides 4096 (lib/living/now.ts readPictureName; lib/server/living.ts lines 283-293). The app itself only ever asks for 1024 and 2048, but snow-<time>-4096.png works too. The finished picture is noted in g.made only after the work is done, so equal requests that come together each do all of it. Measured with a made-up NOAA picture of the real size (4096x2560), on a busy 4-core test machine, through the real route handler, with 100 requests that differ only in ?x=1, ?x=2 and so on: 10.8 s in all, the longest pause of the process 7.4 s, memory from 108 MB to 1,679 MB. Calling livingPicture directly gave: 20 at once 2.3 s, longest pause 1.5 s, 403 MB; 160 at once 16 s, longest pause 11.3 s, 2,654 MB. The app is a single process with no memory limit in vps/setup.sh, on a server with 3.7 GB, and that process also hands out warnings. Caddy lets 160 connections into this lane. I found no limit per visitor for this path in the repository. By default Cloudflare keeps a separate copy for each ?x=, so it wouldn't hold the burst back (from its documentation and our config, not tried live). It works once per picture: after each new snow map and after each restart of the app, until the first request of a burst is finished. Normal visitors hardly cause it: 100 equal requests for the small sizes 512 and 256 still gave a pause of about 1 s.

**What to change:** Keep the promise in g.made instead of the finished bytes, so equal requests share one piece of work (and take it out again if it fails). Accept only the widths the app uses (1024 and 2048 for snow, 1024 for rain, 256 for green and echo). Let only one or two pictures be made at a time.

## 2. (should) When one source hangs, new visitors get no living map at all, for as long as it hangs

livingNow() waits for all five parts together (living.ts line 270). A picture may take 40 s and a question 20 s, but the browser gives up after 20 s (lib/living/client.ts). Measured with a made-up source that never answers: after a restart with the radar hanging, /api/living took 40.0 s, and the next question 40.1 s again. With NASA hanging: 40.1 s and 40.1 s. With the snow question hanging: 20.1 s and 20.0 s. In steady use (measured with time sped up 100 times), from about 4 minutes after the radar's service began to hang every question at 2-minute steps took about 40 s, for the whole half hour I tried. The answers did have snow and rivers in them, but no browser waits that long. So ARCHITECTURE.md's 'A part that fails or is older goes away' and the idea that the others go on are not true for a source that hangs. They are true for one that answers with an error. Radar and warnings themselves are not touched by this.

**What to change:** Give each part only a few seconds in livingNow() (for example 5 to 8 s), answer without it or with its last picture, and let it go on loading behind. Give a short s-maxage to an answer that lacks a part, so it is filled in soon.

## 3. (should) Failures are not remembered, so every uncached question makes the server load and read NOAA's 10-million-pixel picture again

cached() only shares requests that are under way, and living.ts adds nothing for failures. Measured with made-up sources where the snow colors had changed and NASA answered 500: 10 questions one after the other caused 10 snow questions, 10 full 4096x2560 pictures from NOAA and 10 NASA pictures, about 295 ms of processor time each. While the snow part has no picture, any well-formed made-up name does the same (livingPicture lines 279-280): 20 invented names caused 20 full pictures, 236 ms each, and the 404 is no-store, so Cloudflare passes every one on. ARCHITECTURE.md promises 'about 40 requests an hour, however many look'. That holds only while everything works. When it all works, invented names cost nothing.

**What to change:** Remember a failure per part for a few minutes (for example 2 to 5) and don't ask again before then. In livingPicture, answer 404 for a part without a picture unless /api/living has never been asked since the start, or let Cloudflare keep the 404 for half a minute.

## 4. (should) With the living map on, every change of the warnings holds a slow phone's page for 0.2 to 0.35 s more

UnderWarnings (living-layer.tsx line 254) hands MapLibre all warning and hazard outlines whole at each change. The app's own WarningsLayer avoids exactly that with promoteId: what is in view first, then small helpings, later only what changed (use-geojson-source.ts, feature-steps.ts). Measured in headless Chrome with the processor slowed 4 times and 600 made-up hazards of 150,000 points together (the number feature-steps.ts gives for the whole country): the page stood still for 197 to 356 ms at each change, against 29 to 65 ms the way WarningsLayer does it. The new band goes to the same map while the warnings are being handed over. That it delays the warnings' own drawing on a real phone is likely but not measured.

**What to change:** Pass { promoteId: 'id' } as the source option for this band, as WarningsLayer does. All its lines have one color, so their order doesn't matter.

## 5. (should) On the dark map all background map tiles in view are worked out anew every two minutes

The effect that adds the street lamps depends on 'time' (living-layer.tsx, last line of the STREETS effect: [map, ground, nights, time]). So every 2 minutes, and each time the page comes back to the front, the line layer on the background map's source is removed and added again. MapLibre then reloads every tile of that source. Measured in headless Chrome with a made-up street map: each time all tiles in view (2 of 2) were taken apart anew, with MapLibre 6.13.0 and with 6.23.1. Changing only the brightness reloaded 0. On a phone that means extra work for the map's worker and battery during a radar loop. How long it lasts with the real, heavier tiles I did not measure.

**What to change:** Add the layer once per [map, ground, nights] and only set its line-opacity when the time or the center changes.

## 6. (small) After a quiet spell the ground doesn't give way where the radar loop shows rain from the last hour

echo() (living.ts line 130) asks for the older radar pictures only when its list is empty, and drops those older than 65 minutes only afterwards. Test with made-up radar: somebody has it on at 12:00, then nobody until 12:50, rain from 12:15 to 12:35. At 12:50 only the 12:50 picture is asked for and the ground gives way nowhere. A server that has just started asks for 12:50, 12:30, 12:10 and 11:50. ARCHITECTURE.md says it gives way 'wherever the radar shows anything now or did within the hour'. So in the loop's older pictures, light rain can lie on snow with less contrast. It mends itself within the hour.

**What to change:** Drop the old entries first, then ask for whichever of 20, 40 and 60 minutes ago has no picture within about 10 minutes of it.

## 7. (small) The 16 MB limit for a source's file is checked only after the whole file is in memory

picture() in living.ts reads res.arrayBuffer() first and compares with MOST_BYTES afterwards. A far too large answer would be held whole for up to 40 s. Found by reading, not run. The sources are NOAA and NASA, and one file per part is loaded at a time, so it is unlikely. Files with too many pixels, cut-off files and ones that unpack to too much are refused (png.ts).

**What to change:** Refuse by Content-Length first, and count the bytes while reading, stopping at the limit.

## 8. (small) The living map doesn't give way when the server is overloaded

/api/living is not in the list of extras that are turned away under load (lib/server/shed.ts), and it shares Caddy's last lane of 160 connections with the river pages, the forecasters' notes and a single warning's text (vps/setup.sh, lane 9). Together with a hanging source (answers of up to 40 s) or a burst of pictures, those would wait behind a decoration. Found by reading, not run.

**What to change:** Add /api/living and its pictures to the extras in shed.ts, or give them a small lane of their own.

## Checked

Read at afe4960e8: both routes, lib/server/living.ts, png.ts, cached(), respond.ts, the loading code, the two drawing layers, living-layer.tsx, the switch, service worker, Caddy lanes, service unit and Cloudflare rule. Run in my own worktree (now removed) with made-up sources: all well, slow, error page, changed colors, 1 to 160 requests at once, a restart, a quiet spell.

WHEN ALL IS WELL: the first question after a restart makes 10 requests to NOAA and NASA, uses 0.54 s of processor time, with a longest pause of 45 ms and about 57 MB held. The next one costs nothing. Cloudflare keeps /api/living for 2 minutes and pictures for 30 days, so 5,000 visitors look like a few per place where Cloudflare keeps copies. Nothing is written to disk. Real NOAA pictures fetched once each: snow 390 KB in 4.6 s, radar 104 KB in 0.8 s, both well within the limits. When the radar part is missing, the ground gives way halfway everywhere, which is sensible.

SWITCH OFF (by reading): nothing of it is loaded, started or asked. The layer's code comes only once the switch is on, the server module is imported only by its two routes, and it has no timers.

MAPLIBRE 6.23.1: the living map uses custom layers, one GeoJSON source and a layer on the background map, and no protocols or image sources. I ran the real drawing code in headless Chrome with 6.13.0 and with 6.23.1, flat, on 3D ground, and after the graphics card was taken away. Both draw, with no graphics errors. The pictures differ in 1 pixel (flat) and 16 pixels (3D) of 329,600.

BUILD: the type check before each update passes within its 1,500 MB limit. It uses 1,304 MB, of which about 53 MB is the river file.

## Not checked

No real phone and no real graphics card. The author's 100 to 133 ms a frame against 67 to 83 is from software drawing, and I neither repeated it nor can say what it is on a weak phone. I saw nothing in the code that switches the living map off by itself when drawing is slow. It only stays off for devices that save data or have a low battery.

No production build, so I didn't measure the first-load size with the switch off. That nothing more is loaded comes from reading the imports.

The whole app was not run with the living map in a browser, only its drawing layers in a small test page. The round globe view was only read, not run, with 6.23.1 (the app didn't seem to use it in what I searched).

The burst was not tried on the live server or through Cloudflare. That different ?x= values get past Cloudflare is its documented default, and limits set by hand in its dashboard would not show in the repository. My times come from a busy 4-core machine, so the real 2-core server may be slower or faster.

Real slow or broken answers from NOAA and NASA were imitated, not seen. I did not judge the pictures in living2: looks and readability are the other readers' part.
