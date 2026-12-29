# The low 3D tilt in update 29, corrected (05cdbc171): fresh reader, December 28

# Reader: READY

The three faults from the first reading are cured. I found nothing that blocks. I used a dev server from my own worktree at 05cdbc171, Chromium with software drawing, 1440x900 and 412x915, and made-up NWS warnings put in at the network or in the page's own list. It took about an hour, not 25 minutes.

1. END OF THE GROUND
- Kansas and Miami at 60.5, 65 and 70 degrees, zoom 12 to 16. Four directions at zoom 13, two (north and south) at zoom 12, 14.5 and 16.
- I painted the whole ground in one color and compared. At 70 degrees the drawn ground begins at pixel 54 and groundTop says 53.7. At 60.5 and 65 there is no horizon in the picture.
- Our estimate beside the last scan, today's rain in Maine, 70 degrees, four directions: both fill the same strips down to the last 7 pixels. The largest difference is 0.63 against 0.75 of the strip in the last 7 pixels looking south; elsewhere 0.01 or less. The old "looks dry" fault is gone.
- Requests during and just after a 175 degree turn: zoom 13, 14 at 60.5 and 68 at 70 (29 of them NOAA radar pictures); zoom 14.5, 48 and 75. The 70 degree views lay at another place so the cache wouldn't help them, so this is a rough comparison. Tiles held: about 290-310 against 330-358.

2. FAR WARNINGS
- Tornado, severe thunderstorm and flash flood at 20, 60 and 150 km, dark and light, 70 degrees: all there, colors can be told apart, tornado has its double line. The color key covers part of the left ones.
- Cluster of ten (dark): tornado warnings lie on top; the others show between them.
- Denver looking west with 3D terrain, dark and satellite: the outline follows the slopes. I saw none floating, doubled or cut off. Lines behind a ridge show through, as the code intends.
- After the page's list changes, the outline follows in 0.2 to 1.1 s (new, changed shape, cancelled). One that ran out by the clock left the map 33 s after its end; the outline and the map's own warning data went together.
- It goes at 60.5 degrees, on zooming out to 10.5, with "Flat map" and with 3D buildings off, and comes back when they return. Dark to light keeps the view and the outline.

3. CLICKS AND TAPS
- 84 mouse clicks from pixel 8 to 90 at 70 degrees: nothing from the sky; the far tornado warning (60 km) opens where it is drawn.
- A hospital sign 5 miles off opens its own card. I also clicked three school signs but didn't confirm that their cards opened.
- Phone, storm in 3D at 80 degrees: 42 taps in the sky open nothing; a tap inside El Reno's warning opens that warning. Without a storm in 3D a phone stays at 60.5, so it has no horizon there.

4. SPEED (software drawing, so only the proportions count)
- Median frame while turning with ten warnings: 119-129 ms at 60.5; 171-194 ms at 70; 154-159 ms at 70 with the outlines off. Placing the outlines anew takes 4 to 9 ms.
- Leaving Radar and coming back five times: the number of map listeners stays the same. After 3D off and on it is the same too.

5. EL RENO ARCHIVE
- At 70 degrees the tornado warning is clear over the radar. "See it in 3D over the map" works on computer and phone. The ground outline gives way to the storm's own warning lines, so nothing is drawn twice. No page errors.

The five test files for these parts pass (23 tests).

NOT CHECKED: real graphics chips and real phones; iOS Safari; two-finger tilting; the ground's end measured in Denver (only looked at, with terrain, which stops at 60.5); the cluster and the 150 km warnings on satellite; far warnings on satellite without terrain at 70 degrees; panning over 3D terrain while watching the outline; orders to leave, tornado emergencies, whole-zone warnings; satellite cloud tiles near the horizon; "no radar reaches here" and the reading in words in the browser (code only); timers after leaving Radar (I counted map listeners only); Broadcast and Professional mode.

My worktree is removed and my server stopped. Pictures and scripts are in /tmp/claude-0/s/321482972071/scratchpad/horizonread/ (pictures in pics/).

## (misleads a little) At exactly 60.5 degrees on flat ground a far warning's outline is still a hair-thin dashed line, and it jumps to full width a tenth of a degree higher

Kansas, 1440x900, normal screen, 3D buildings on, zoom 13, bearing 90, tornado warning 20 km away. At 60.5 degrees its double line is one row of red dashes 1 pixel high, the severe thunderstorm warning's edge only dots (/tmp/claude-0/s/321482972071/scratchpad/horizonread/pics/m1.png, top; bottom is 70 degrees). In this app dashed means 'not official' (comment in warnings-style.ts). Cause: FLAT_FROM = MAX_PITCH + 0.1 in src/components/map/layers/ground-outline-layer.ts. So the outline never comes up to zoom 11 (limit 60.5 there), nor on phones without 3D terrain. The area's wash and the list beside the map still show the warning. By the code the live app, whose limit is 60.5, should look the same (I didn't open it), so update 29 doesn't make it worse. On a phone's sharp screen at zoom 11 the lines are thinner but whole (pics/m2.png).

**Proposed:** Let the outlines on flat ground begin earlier, for example at 50 degrees (START_PITCH), or widen them bit by bit from there so nothing jumps. This needn't hold up the update.

## (small) The reason why there is no estimate is judged at the middle of the view box, which at 70 degrees lies far ahead of the place looked at

From reading the code, not seen in the browser: gapAt() in src/hooks/use-nowcast.ts takes the middle of map.getBounds(). In Kansas at zoom 13 and 70 degrees the box runs from -99.35 to -95.94, so its middle is about 145 km east of the place at -99.3. When the whole box is dry, 'No rain to follow' or 'no radar' is then decided for that far spot. Somebody in a radar gap looking toward well-covered land could read 'No rain to follow'. The map's own coverage note goes by the place itself and stays right.

**Proposed:** Judge it at map.getCenter() (hand the center over in NowcastView) instead of the middle of the box.

## (small) With a storm in 3D (over 70 degrees) the last strip of drawn ground still counts as out of view

Phone, El Reno archive, storm in 3D at 80 degrees: ground and radar are drawn from about pixel 178 of the map, groundTop says 192 (pics/s8-phone-80.png). A tap on those 14 pixels opens nothing. The code does this on purpose above HORIZON_PITCH ('there air lies over the last of the ground'). I saw no wrong warning open and no false 'dry': the loop waits while the scan is open in 3D.

**Proposed:** Nothing needed for this update. If wanted later, use the same distance formula there for the view box and keep the present edge only for taps.
