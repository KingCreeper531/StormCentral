# Readers' findings: flat-map

Verdict: READY

## 1. (small) Dust Storm Warning's pale outline and the white freeways look nearly alike to color-blind eyes from zoom 11 on

Computed from the layer colors, NOT seen in a picture (unproven on a real map). Color distance (CIEDE2000) between the outline and a freeway, usual eyes / worst color-blind eyes. Dark look, zoom 11, over 20 dBZ rain: 20/5, in 22a29b46c 28/12. Over 35 dBZ: 11/4, before 16/12. Streets look, zoom 11, over 35 dBZ: 10/2, before 13/6. A road is curved and thin and the outline is straight, and a dust storm rarely has rain in it, so this is rare. At zoom 11 the tornado, severe thunderstorm and high wind outlines are well apart (22 or more for color-blind eyes).

**What to change:** Give the pale outlines (Dust Storm) a dark edge line from zoom 11, or let the freeways be a little weaker over radar there. Add the Dust Storm outline to the color test in street-lines.test.ts for the color-blind case too.

## 2. (small) When the satellite map's file doesn't come, nobody is told

Phone 412x915, dark, made-up tornado warning at Moore, satellite map switched on, its script file held back in my browser. The map, the red banner and the outline stayed (cured), and the photos came by themselves within 10 s once the file was let through. But while it was missing, the plain dark map stood there with no word, although the switch was on. In radar-map.tsx this LayerPart has no `says`; the flood key and the map key have one. Pictures: /tmp/claude-0/s/321482972071/scratchpad/fm2-second-look/pics/file-missing.png and /tmp/claude-0/s/321482972071/scratchpad/fm2-second-look/pics/file-came.png

**What to change:** Give the satellite map's LayerPart a `says` with a short line such as "Satellite photos didn't load. Trying again.", in English and Spanish.

## 3. (small) Detroit has no name at zoom 3; it had one in 22a29b46c

Dark look, bare map, 1000x700, zoom 3, centers 39/-98, 50/-100 and 25/-95, and again at 700x460 around 41/-85: the old map names Detroit, the new one doesn't. Chicago's name now stands to the right of its dot, toward Lake Michigan and Detroit. From zoom 3.5 on Detroit is there. Picture (top row, old left, new right): /tmp/claude-0/s/321482972071/scratchpad/fm2-second-look/pics/names.png

**What to change:** Let Chicago's name go to the left first at this zoom, or place Detroit before Charlotte, Austin and Oklahoma City in the far list.

## 4. (small) In Spanish, Los Angeles changes its spelling between zoom 4.4 and 5.5

Spanish, 34/-118.2: at zoom 3.5 and 4.4 the name is "Los Angeles" (from the hand-made far list), at 5.5, 6.5, 7.5 and 9 it is "Los Ángeles" (from the map tiles). FAR_IN_SPANISH has only New York and Saint Louis. Picture (middle row): /tmp/claude-0/s/321482972071/scratchpad/fm2-second-look/pics/names.png

**What to change:** Add "Los Angeles": "Los Ángeles" to FAR_IN_SPANISH in src/lib/own-map/style.ts, and compare the other far cities with the tiles' Spanish names once.

## 5. (small) Some big or important places still have no name (the same in 22a29b46c, so not made worse)

Montréal (4.3 million) has no name below zoom 5, while the smaller Ottawa and Québec do; Halifax too below 5. Ciudad Juárez (1.5 million) has no name at zoom 7, 8, 9, 10 and 10.95, only from 11: beside El Paso there is a large nameless city. Newcastle, Oklahoma, named in the archive's tornado report of May 20, 2013, is only named from zoom 11. Picture (bottom row, Montréal left, Juárez right): /tmp/claude-0/s/321482972071/scratchpad/fm2-second-look/pics/names.png

**What to change:** Put Montréal and Halifax in the far list until zoom 5 and Ciudad Juárez until 11. Newcastle would need a look at why the zoom 10 tile gives it no name.

## Checked

THE FIRST READER'S SIX FINDINGS
1. A missing file takes the page down: cured. Tried in the browser with the satellite map's file held back: map and tornado warning stayed, and the photos came by themselves within 10 s once the file was let through. A test forbids the old way of loading, and I found none left.
2. Yellow freeways: cured, white in every look. High Wind outline against freeway in the streets look over 20 dBZ, usual / color-blind eyes: 32/12 at zoom 7 (22a29b46c: 30/19), 29/23 at zoom 11. I also looked at today's real High Wind Warning at Boston (computer, streets look, zoom 9.3), also as color-blind eyes see it: the freeways can be told from the gold outline (/tmp/claude-0/s/321482972071/scratchpad/fm2-second-look/pics/sim-boston-neu.png, sim-boston-old.png in the same folder).
3. State names pushing away lightning and a hurricane's name: cured. With 260 made-up flashes the phone showed 25, 95, 77 and 7 bolts at zoom 5, 6.5, 8 and 9.5; old: 19, 90, 78, 7. Two made-up hurricanes close together were both named at 3.5, 5 and 6.5 (m-trop.png).
4. San Francisco: cured, named in every view checked from 3.5 to 5.95. Saint Louis is back too.
5. Satellite nearly black when close: cured. Rural Oklahoma on the phone at zoom 14, 16 and 17.5: fields and trees can be seen (m-sat.png).
6. Spanish names: Nueva York and San Luis at every zoom checked. Los Angeles is left (finding).

FRESH LOOK
- Names collected from the bare map, old against new, dark, 1000x700: 125 views at zoom 3 to 6.5 and 123 views at zoom 5 to 16 (New York, Boston, Los Angeles, Moore, Miami, Washington, San Juan, Honolulu, Montréal, El Paso, San Diego, San Francisco, Monterrey, Guadalajara). Big cities without a name at zoom 3 to 6.5: 430 times new, 668 old, out of 1424. Newly missing are only Detroit at zoom 3 and Tijuana at 5 to 6.5 (on purpose, for San Diego). No town stood on another's place and none was named twice close by. Alaska, Hawaii and Puerto Rico are named; New York's boroughs stand from zoom 10.
- Spanish at phone width: 60 views at zoom 3.5 to 9. Tilted 60 degrees: 15 views at zoom 5 to 12, no fewer names than before apart from one or two at zoom 7 and 9.
- Made-up tornado warning at Moore, old beside new: phone, dark and light, zoom 7, 9 and 10.5; computer, dark, zoom 9. No name covers the person's dot, the rotation mark, the storm's path or the red text. "Oklahoma City" crosses the outline in both versions.
- Archive, Moore 2013, computer, dark: Oklahoma City at every zoom; Norman, Mustang and Moore from zoom 8; Del City and Midwest City from 9.5. When the person's own place is Moore, the name stands at their dot. The radar over it can be read (archive-9.5-neu.png, archkc-10.5-neu.png).
- Running radar loop over Boston and New York: names, roads and outlines can be read in the pictures taken while it played.
- Street and county lines switched off (New York, phone, light): the lines are gone, warnings, names and radar stay.
- Load and speed on the phone size, plain map: the same 29 map files, 401 kB in both. Moving the map: new 152 and 155 frames, middle 37 and 40 ms; old 152 and 153 frames, middle 35 and 37 ms. Satellite: 92 frames at 64 ms against 98 at 63 ms. No slower that I can measure. Memory was no higher.
- Tests: 11 files, 170 passed.
- All pictures are in /tmp/claude-0/s/321482972071/scratchpad/fm2-second-look/pics/

Not faults of the branch: two of my browser pages with the new version crashed early on; the kernel's log shows the shared machine was out of memory then, and later runs were fine. In some later runs my own script didn't find the map; the page itself stood there complete and answered, and 15 further opens had the map in 2 to 3.5 s.

## Not checked

- No real phone, no production build, no real slow connection, and not without a connection: all on a dev server with a software-drawn browser on a busy machine. The speed numbers only compare old with new.
- Of the files that can go missing I held back only the satellite map's. Air marks, 3D buildings and the live sky I only read in the code. Photo tiles that fail and are asked for again: only the tests, not in the browser.
- Tilted views: only which names stand there, on the bare map. My tilted pictures of the whole app didn't come out.
- The light and streets looks were not swept for names; I looked at single places only (Moore, New York, Boston). Satellite was seen on the phone only, and not with rain or a warning outline over it.
- Color-blind values are computed for all looks but looked at only for Boston in the streets look. The Dust Storm case was not seen in a picture.
- Hurricane names were tried only in the new version; that the old one lost them I take from the first reader's report.
- The new version asked our own server for warnings 26 to 30 times where the old one asked 19 or 20 times, with nearly the same amount of data (155 to 157 kB against 151 to 152 kB). The branch changes nothing in that code, and the two test servers each cut their own packs, which is the likely reason, but I didn't prove it.
- Took about 50 minutes instead of 40. Both worktrees, servers and scripts are removed; only the pictures are left. Two or three of my own scripts I stopped by their exact command line instead of by pid. Nothing was changed on the branch.
