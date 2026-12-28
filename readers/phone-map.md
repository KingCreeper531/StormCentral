# Readers' findings: phone-map

Verdict: NOT YET

## 1. (must) Phone held sideways: the place and most of the red box slide behind the orange warning, so the map no longer shows where the danger is

Finished build against the live app (version b3c8f86a9, exactly the merge base). A Flash Flood Warning over Omaha, page in English.
- 740x360: main shows map from y=146 to 207 with the place dot at y=204, in sight. The branch shows map from 146 to 202, but the dot is at y=126, under the orange slab. The same after a 25-second wait.
- 760x360: the same.
- 744x390: main has the dot at y=209, in sight, with the whole box in view. The branch has it at y=141, hidden, with only the lower part of the box below the slab.
- 744x390 in Spanish: main y=229, in sight; branch y=141, hidden.
- 736x414 stays right. In 740x336, 744x342, 720x360, 667x375, 693x320 and 640x360 the dot is hidden on main too.
Cause, from reading the code: with a warning the time bar in one row now stays in sight (`oneRow`, src/components/modes/severe-mode.tsx:144). That makes the map itself lower (155 px at 740x360, 213 px on main). `clampPadding` in src/lib/map/padding.ts always wants 160 px left over, so on such a low map it shrinks the room kept free for the slab to nothing, and the camera centers on the whole map, slab included.

**What to change:** Keep the camera's top padding at the slab's real height on low maps, for example by letting clampPadding go down to what is really free instead of 160 px. Or use the one-row bar only when the map is at least slab + 160 px high. Then check in the browser at 740x360, 760x360 and 744x390, in both languages, that the place dot is not covered.

## 2. (must) Folded foot drops "1 more nearby": a second warning close by is no longer told in words

390x844: a Flash Flood Warning over Omaha and a Tornado Warning whose box begins about 14 miles north, not heading here.
- Main's foot: "Flash Flood Warning / Over your location, until 6:57 AM / 1 more nearby".
- Branch: the foot says only "Layers", and the slab says nothing about a second warning.
What is left is the edge of a red outline at the top of the map, and a count on the Warnings tab after opening the sheet. Somebody using a screen reader gets nothing at all. The code comment says the slab already gives warning and count. That holds for further warnings at the place (they get their own row and "+2"), but not for nearby ones. `repeatsSlab` in src/components/radar/radar-phone.tsx only compares the first warning's id.

**What to change:** Don't fold while there are warnings nearby that the slab doesn't name, or put "1 more nearby" in the folded row (it has room to the left of Layers). Add a test with one warning at the place and one beside it.

## 3. (should) Keyboard, switch or screen reader focus is lost the moment a warning arrives or ends

390x844, focus on the foot's "Radar & layers" button or on its line, then a Flash Flood Warning comes in with the next check. On the branch, document.activeElement becomes BODY in both cases. When the warning ends, focus on the Layers button is lost again. On main the focus stays on the same button when the warning arrives, in both cases. Cause: folded and unfolded draw the button in a different place in the tree, so it is thrown away and made new.

**What to change:** Keep the same Layers button mounted in both states (same position and key). If the focus was on the line that goes away, move it to that button.

## 4. (should) "hasta el mar" is still there in Broadcast and in the Android widget

Test run of the Broadcast model with a warning ending Tuesday noon, in Spanish: the headline gives "Hasta el mar" / "12:00 p.m." and the ticker "... hasta el mar a las 12:00 p.m.". Cause: its own `weekday()` with weekday "short" (src/lib/broadcast/model.ts:113, used at line 327).
Android widget (read, not run): WeatherWidgetData.java `dayUnlessToday` uses "EEE", and with "%1$s hasta %2$s" and "el %1$s a %2$s" that gives "... hasta el mar a las 6:00 p. m.".
Also read only: src/components/daily/severe-risk-panel.tsx:70-76 gives "mar 6:00 a. m." for the SPC outlook's end.
All three are the same on main, so nothing got worse, but the cure is not everywhere. On the radar's cards "hasta el martes a las 12:03 p.m." is right and not cut off, even at 320 px.

**What to change:** Use the same day word (src/lib/weather/view.ts) in Broadcast and the risk panel, and write Tuesday out in the widget's dayUnlessToday for Spanish. Check the width of Broadcast's headline and of the smallest widget.

## 5. (should) After a refused location the search covers the reason

390x844, first visit, "Use my location", refused. The search opens over the whole screen with an empty field and one row, "Use my current location". The sentence "Location is off for Storm Central. Type your town instead, or allow it in your settings." lies underneath, and is seen only after Cancel. Somebody who blocked the location earlier gets no browser prompt, so they press "Use my location", get an empty search, and the only row offers the same thing that just failed. Same in Spanish. It also covers a Tornado Warning for the example town Norman until Cancel is pressed.

**What to change:** Show that sentence inside the search when it was opened by a refusal. Don't open it by itself while a warning for the shown place stands on the page.

## 6. (should) A layer of your own that is on doesn't show on its closed group

Spanish, 390x844: a GeoJSON file added under "Tus capas" and switched on draws a yellow area over the radar. With the group closed the row says only "Tus capas", without a count, while other groups say "4 activas". The group's own comment says that what is hidden mustn't surprise on the map. From reading the code, the same is true of the signs for hospitals, schools, airports, nursing homes and mobile home parks (not counted in "More on the map"). In the run, Single site with velocity showed nothing on "Radar source".

**What to change:** Pass `on` with the number of enabled own layers to that group, and count the place signs in "More on the map".

## 7. (small) "1 activas" in Spanish

Layers list in Spanish with one layer on in a group: "Radar futuro 1 activas", "Satélite y nieve 1 activas". It should be "1 activa".

**What to change:** Use t.plural for "{n} on".

## 8. (small) Under a tornado warning the foot can fold first and unfold seconds later

390x844, Tornado Warning, storm tracks answering 4 seconds late. The foot folds at 1.7 s (sheet top 736). At 4.7 s "It can be here any minute..." comes and it opens again (sheet top 682), and the map loses 54 px. The Layers button moves from the row's height to 19 px higher and 31 px further right while somebody may be reaching for it. With a fast answer it goes straight to the open foot.

**What to change:** Don't fold for a tornado or severe thunderstorm warning until the storm tracks have answered.

## Checked

Finished production build of a56d2855f in Chromium with touch, warnings fed in by me, compared with the live app (it runs b3c8f86a9, the merge base). I looked at the pictures myself.

WHERE EACH LINE OF THE FOOT STANDS NOW
- Warning at the place, with its end time: in the slab above the map. The text is one tap away (\"What to do\"). A press on the folded row now opens the Warnings list instead of the warning itself.
- Further warnings at the place: own row in the slab, with \"+2\".
- Warnings nearby: lost (finding).
- Storm coming, minutes, \"It can be here any minute\": stays, the foot doesn't fold once the tracks have answered.
- Something selected on the map: stays, the foot unfolds.
- \"Warnings unavailable\": stays, plus \"We can't check warnings right now\" above the map, in both languages. When a warning came afterwards it folded correctly.
- Red box: in sight upright in the single-warning sizes I ran, lost sideways (finding).
- Age of the picture and radar out of service were never in the foot; they are in the time bar and the notes on the map (read in the code).

FOLDING
- It folds when the next check brings a warning and unfolds when it ends. The foot takes a moment to slide, and the map gets 40 to 58 px higher or lower. I saw no flicker back and forth.
- Upright from 320x480 to 390x844, English and Spanish, one and two warnings: the place dot is as visible as on main or better.
- Text at 150% and 200% (browser font size): 200% doesn't fold and looks like main; 150% folds at 390 px and shows more map.
- Gesture bar and notch simulated at 360x640, 667x375 and 844x390: nothing cut off. 844x390 has the desktop page and works.
- First load already folded on a touch screen: the Layers button is whole (44 px).

LAYERS LIST
- All groups opened and compared with main: no control is missing. The only difference, \"Chance of rain in the next hour\", depends on the server; its code is the same on both.
- I pressed the switches and choices in the list and saw the stored setting change each time, except the ones named under notChecked.
- Height went from 6293 to 1083 px in my run.
- The settings search never found radar layers on main either; it points to Radar, Layers. Unchanged.

REFUSED LOCATION
- Opens only after a refusal, not after a timeout. It doesn't open again by itself after closing; a second press and refusal opens it again.
- With a saved place the question didn't appear at all.

Worktree, server and files of mine are removed.

## Not checked

- No real phone and no real screen reader; what is read aloud is judged from the focus and the page's structure.
- The Android widget, phone notifications and the lifeboat page were read, not run. The SPC risk panel too.
- Not pressed in the Layers list: \"Smooth cross-fade\" and \"Future radar (next 6 hours)\" (gone after an earlier switch in my run), the check boxes for kinds of warnings, sliders, color buttons and the archive's date. They are there, and their code matches main.
- \"Position unavailable\" (as opposed to a timeout) was still searching when I looked; from the code it doesn't open the search.
- Radar out of service and an old picture were not produced in the browser.
- A warning that goes stale because checks fail later was not run.
- Rotating the phone while folded was not tried.
- Main was tested as the live app, with the live server's settings; the branch ran on a local server without them.
- The full test suite was not run.
