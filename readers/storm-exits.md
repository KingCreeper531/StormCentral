# Readers' findings: storm-exits

Verdict: NOT YET

## 1. (must) A tornado warning that arrives while you are on another page doesn't close the storm: back on Radar the old 3D scan still stands under "Take cover now"

Finished build, computer (1440x900) and phone (390x844), same result on both. Open the 3D storm on Radar, press Daily, let a Tornado Warning for the place arrive (mocked weather.gov answer), press Radar. Result: the red bar says "Tornado Warning ... Take cover now, Milford is inside the warning area", and below it the 3D storm is still drawn (9 storm layers) with "3D, 6:46 AM EST, 14 min ago", the flat radar is still paled to about a quarter, the time bar is off and the text says "The loop waits while 3D is open". On the computer the map was also left almost flat (tilt 1.4) with the storm still standing.

This breaks the branch's own rule in src/components/radar/storm-3d-rules.ts (a red warning that comes ends it, because an old scan is no picture to take cover by). When the same warning arrives while Radar is on screen, the storm closes at once on both sizes.

Cause: src/components/radar/storm-3d.tsx line 182, `const [opened] = useState(now)`. What counts as "already there when it was opened" is taken anew each time the component mounts. The store keeps `cell` while Radar is away, so on return the new warning counts as an old one. By the same code this should also hold for Settings, News and Broadcast, where I saw the storm open again on return but sent no warning.

**What to change:** Keep what was there at the opening (red warning id, place, archive) in the storm-3d store next to `cell`, set only by showStorm3d, and compare against that on every mount. Or close the storm when Radar is left. Add a test: open, unmount, new red warning, mount, expect closed.

## 2. (must) On tablets, in computer windows 768 to about 1155 px wide, and on a phone turned sideways, the storm's card lies under the color key: "Load 7 MB" and the X can't be pressed, and the scan's age can't be read

Checked with elementFromPoint at the middle of each button, and by a real click that failed on tablet size.
- Covered at 1112x834, 1080x810, 1050x760, 1024x768, 1024x1366, 834x1194, 820x1180, 768x1024, and a phone turned sideways with the storm open (844x390 and 915x412).
- Free at 1180 px and wider, at 744x1133, 600x960 and 390x844.
- iPad upright (820x1180) and iPad sideways (1080x810) with touch: after "See it in 3D over the map" the map tilts, the card asks "Load 7 MB / Close 3D" beneath the Reflectivity/Velocity key, and the click is caught by the key. The storm can't be loaded at all, and nothing visible says why.
- With a mouse it loads by itself, but "3D, 6:59 AM, 13 min ago" and the X are hidden.

Ways out that remain: "Close the 3D storm" in the panel, Escape, Back.

Cause: storm-3d.tsx picks the phone's place for the card by the map's width (`brief` = map under 700 px) and puts it at the top left with z-[33]. The computer layout has its key exactly there with z-[35], and the open side panel makes the map narrower than 700 px.

**What to change:** Choose the card's place by layout and not by the map's width: use the notes at the foot of the map whenever the computer layout (key at the top) is on, or put the card below the key. Add a browser test that presses Load and Close at 820x1180, 1024x768 and 844x390.

## 3. (should) Another place chosen on Daily while the storm is open: Radar then shows the old storm, and Back leaves the old place's map under the new place's name

Phone size. Storm open at Milford, DE; press Daily; search and choose Tulsa, Oklahoma; press Radar. The header says "Tulsa, Oklahoma" and the panel "Radar shows nothing within 60 mi", but the map stands in Delaware with the 3D storm and "3D, 6:34 AM CST". Back then closes the storm and leaves the flat map at 38.84, -75.38, zoom 6 (Delaware) with Tulsa in the header.

Somebody can take Delaware's radar for their own. If the place is changed while Radar is on screen, it works: the storm closes and the map goes to Tulsa.

Same cause as the first finding: the `opened` place is taken anew on mount. Also, `before` in the store still holds the old view.

**What to change:** The same cure as the first finding: hold the opening's place in the store. If it differs on return, close the storm, drop `before` and let the map go to the new place.

## 4. (should) On a computer, closing the storm often doesn't bring the earlier map back

Finished build at 1440x900. Before opening: zoom 7.908 at 39.0255/-75.6597. After X or Back: zoom about 8.8 at 38.88/-75.44. A second start view (zoom 7 at 39.3/-75.9) ended at 8.70 at 38.89/-75.45.

It is a race. It happened in all 5 first opens of my first series and again in 3 later runs; in 4 later runs on a more heavily loaded machine the view did come back. Opening the same storm again within the cache time was fine.

With 3D ground and 3D buildings on (one run) it is worse: before, tilt 40, turned 25, zoom 8.2; after Back, tilt 59.8, turned -49.4, zoom 8.85. The map stays in the storm's view.

Traced: with "Flat map" gone the tool strip shrinks by 50 px, so the map's padding changes. use-radar-camera.ts then calls `easeTo({padding, duration: 250})` about 40 ms into the 700 ms way back, and that cuts it off. On phones the view came back exactly in every normal close I ran.

**What to change:** Make the way back safe from the padding step: jump back (duration 0), or have the camera effect wait or skip while the return is running, or start the return only after the new padding is in. Test the view after closing with the tool strip's change included, with 3D ground on and off.

## 5. (should) The confirmation asks for "7 MB" and downloads 10.7 MB when the storm is near its radar

Phone size, KDOX scan of 7:27 AM EST, storm about 29 km from the radar. The card asked "Load 7 MB", and then "Loading the full scan ..., 7 MB". What came: 61 files from unidata-nexrad-level2-chunks.s3.amazonaws.com, 10.66 MB both as measured and by the server's own content-length, about half more than was agreed to on mobile data. (The flat radar's own pictures came on top.)

Cause: `cost()` in storm-3d.tsx always takes half of the file (LIVE_SHARE = 0.5). `toward()` gives half = 180 degrees, so every piece of each needed turn, for storms within about 38 km of the radar. If the scan isn't as its pattern says (`piecesWanted` returns null), all of it is loaded, about twice the number shown.

**What to change:** Work the share out from `toward()` (all pieces of the needed turns when half is 180), or say the larger number ("up to 11 MB"). Better too much than too little here.

## 6. (should) The flat map can stay turned by about 50 degrees with nothing to turn it back

Phone and computer: storm open, graphics context lost twice within a minute, "The map stopped working", Back, then "Try again". The new map is flat (highest tilt 0, turning off) but still at bearing -50.3 and at the storm's view, not the earlier one. The phone's picture shows only plus and minus, no compass and no "Flat map" button. North is then not up, and somebody reads a storm's direction wrongly.

The same comes from the app loading itself again for a newer version while the storm is open: I put the view the app would save (bearing -50.3, tilt 76) into its own session entry and reloaded, and got a flat map at bearing -50.3 with no button to turn it back. That entry was written by me, not by a real version change.

Cause: map-view.tsx `lastView` and severe-mode.tsx `movedView` keep the storm's bearing, and a map that can't turn takes it over.

**What to change:** When a map is built without 3D, start it at bearing 0. While the storm is open, save `before` from the store as the view instead of the storm's camera.

## 7. (should) Back needs two presses after a reload, and does nothing visible on Daily

All in the finished build.
(a) Storm open, page reloaded (a phone that threw the tab away should do the same): the storm is gone but the history step keeps `closes: true`. Coming from News, the first Back does nothing; a second is needed to leave.
(b) Reload, open the storm again, Back: the storm stays open, because the step below is also marked and `back()` returns early on `marked()`. Only the second Back closes it.
(c) Storm open, press Daily, Back: nothing visible happens (the unseen storm is closed), the address says ?mode=severe while Daily is on screen, and a second press is needed.
(d) Storm open, News or Settings, Radar by its button, Back: leaves for News/Settings instead of closing the storm. After that Back goes to Radar without a storm, and then one more press does nothing.

From reading, the Android app does the same: nothing in the app listens for `backButton`, so @capacitor/app calls the web view's goBack for each press. Nothing got stuck for good or closed the app too early.

Today only the storm uses backCloses. A second layer would hit (b) every time.

**What to change:** On start, if history.state carries the mark and nothing is open, take it off (replaceState). Give each step its own number and close when the present step isn't one's own or newer, instead of only asking whether any mark is there. Closing the storm when Radar is left also cures (c) and (d).

## 8. (small) The storm disappears by itself after about 12 minutes and the map stays tilted

Left open and untouched, on a computer and on a phone size: the scan of 6:59 AM was shown from 12:09 UTC. At 12 to 13 minutes it was gone, with 0 storm layers. The map stayed at tilt 76 and the card said "The radar's full scan from 7:13 AM EST, Load 7 MB / Close 3D". The code's own comment says the first one stays until a newer one is asked for (storm-3d.tsx line 160).

No old picture is left standing, so nothing untrue is shown, but on mobile data it costs another download.

Cause: `file` is looked up in a list that only holds the newest finished scans of three (nexrad/aws.ts `liveVolumes(icao, 3)`), so the shown scan falls out of it.

**What to change:** Keep the chosen scan itself (not only its time) once it is loaded, and offer the newer one beside it. Or, if it is meant to end by age, say so and lay the map flat.

## Checked

I ran the finished build of 33ecdba16 on my own server and drove it with Chromium and software graphics at 390x844 and 1440x900. Real radar scans came from KDOX; the storm cell and the warnings were mocked.

What held up:
- **Loading before it is asked for:** no full-scan request on a plain Radar page. A phone fetches only the file listing (about 0.1 MB) and then asks; a computer loads at once. scripts/first-load.test.ts, back-closes.test.ts and storm-3d-rules.test.ts pass.
- **New tornado warning with Radar on screen:** the storm closes at once, the view is back and the map is flat, on phone and computer. Opened again under that warning, it closes with one Back.
- **Page in the background for 70 seconds, with and without lost graphics, while a warning came:** on return the warning was in sight in under 1 second and the storm was gone.
- **Graphics lost once:** the map is rebuilt and the storm stands again. Lost twice: the message, Back and "Try again" work, apart from the turned map in the findings.
- **No connection when opening:** it opens by itself once the connection is back. Connection lost while open: the storm stays with its age, and Back closes it.
- **Archive:** choosing the Moore 1999 storm closes the 3D storm and restores the view.
- **Broadcast:** the storm isn't shown there. Back returns to Radar with the storm open, and one more Back closes it.
- **15 openings and closings on a phone, 10 on a computer:** layers, sources, map listeners and shader programs were the same afterwards. Textures, buffers and memory moved up and down without growing. History grew by one step only.
- **Settings and loop:** the 3D ground and 3D buildings settings and their layers come back, and a loop that was playing goes on.
- **Keyboard:** Enter opens and closes it, focus stays on the button, Escape closes. The status line says looking, loading and shown in words, and the longer description is there for a screen reader.
- **200% text on a phone:** it can be opened and closed.
- **Slow device:** with the processor slowed 6 times the storm stood after 18 seconds and Close worked in 1.3 seconds. The code draws it coarser in three steps when frames are slow.

## Not checked

- A real phone, a real iPad, Safari and a real screen reader. Speeds here are from software graphics on a very busy machine and say nothing about real frames per second.
- The installed Android app: I only read how its Back button is handled and did not run it.
- A full ten minutes in the background (I did 70 seconds hidden, plus about 15 minutes left open in the foreground).
- The Follow switch before and after.
- Going live in Broadcast with its leave question: I only opened /broadcast through the app's router.
- The app's own reload for a newer version with a real version change.
- A warning list that changes without a red warning for the place.
- Computers: 10 rounds of opening and closing instead of 15, because that run stopped before the end.
- Whether the storm's shape, heights and ground line are right: that was not my part.
- The download size for a storm far from its radar.
- The full test suite and the join with today's main.
