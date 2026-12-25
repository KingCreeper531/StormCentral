# Two readers on d5c88c98: NOT YET


## Reader

- earlier, partly: A warning told for My location somewhere else counts as told at Home, so Home never makes a sound when that warning is extended to it
  Cured for work 40 miles away, on the page, in the notification check, in web push and in the Java by reading: a spot that is far off or unknown no longer counts. The same fault is left within 1.2 km. If My location was told 1.1 km from Home, just over a county line, while Home was watched itself and not in the warning, Home still counts as told once My location is back there. I ran it: the version that is live makes a sound for Home, this one doesn't. See the first finding.
- earlier, yes: My location 300 m to 1 km from a saved place shares one notification with it: the name flips at every check, and it can close while the warning is still on at Home
  Two places that stay where they are never share an id. The farthest apart two points in one 0.001 degree cell can be is 155 m at Guam, 150 m in south Texas, 144 m in Norman and 133 m at the Canadian border, and places told about apart are at least 300 m apart. The name no longer flips and Home's notification stays. The cure left two smaller faults, reported below: My location's notification can be left behind for good, and the claim 'never share an id' fails once a saved place has taken over the spot of a My location that then drove off.

### hurts: Home still never makes a sound when a warning is extended to it, if My location was told of it up to 1.2 km away
Path: Home is saved and My location is watched. My location is 1.1 km from Home on the other side of a county line, and the phone tells 'High Wind Warning: Norman'. Home is checked at the same time and isn't in the warning. Later the person is at Home, or taps Home in the list, so the saved place stands for both. The first half of takeOverTold copies the warning to Home, because the spot is under 1.2 km away. In the night the weather service extends the same warning, with the same number, to the home county (EXA). The page and the Android check say nothing at all. Web push shows it without a sound. The live version makes a sound in both. This needs a warning by county or zone (hurricane, winter storm, high wind, red flag, or watches at level 'all'), a county line between the two spots, and an extension, so it is rare. Tornado and thunderstorm warnings can't do it, because their outline only shrinks.

Where: src/lib/alerting/watch.ts:37 and :68 (THERE_KM in the first half); WarningRules.java:346 and :363; reached from engine.ts:224, tell.ts:123 and AlertsWorker.java:421

Sure: Certain about the behaviour. I ran the same steps on 228bb863 and d5c88c98 through checkWarnings and through the web push notesFor, and ran WarningRules.takeOver in Java. How often it happens is my estimate: rare.

Cure: Use the 0.3 km rule in both halves: `return km < HERE_KM && !watched.some(...)`, and the same in WarningRules.takeOver. Spots are now exact to 100 m, so 1.2 km isn't needed any more. The worst it can cost is a second sound. With this, Home makes its sound again on both paths, and all 167 tests in src/lib/alerting and push/tell.test.ts pass.

### hurts: After somebody saves their place during a warning, its notification can freeze: it keeps the old end time and never goes away
Path: A flash flood warning is told for My location, 'Until 9:45 PM'. The person opens the app and taps 'Save current'. The GPS fix isn't rounded (use-geolocate.ts:47) but the saved place is rounded to 4 decimals, so in 9.7% of saves the two land in different 0.001 degree cells. With 0.01 degree it was 1%. It also happens whenever the saved place is some 100 to 300 m off, for example picked from the search. Home takes over the old spot, that spot isn't Home's own, and 'current' is noted with the same spot. So isAnothers says the notification belongs to another place, although no other place is watched. From then on nobody looks after it. The warning is extended to 1 AM and it still says 'Until 9:45 PM'. The warning is cancelled and it stays. Hours after its end it is still on the screen (Android sets no timeout, and in a browser it stays until it's dismissed). Somebody who trusts 'Until 9:45 PM' goes out while the warning is still on. The live version makes a second sound at saving and then updates and closes the notification correctly. With web push the new end does come, but silently and as a second notification beside the old one.

Where: src/lib/alerting/told.ts:155-159 (isAnothers) with watch.ts:52 (the spot is copied); used at engine.ts:250 and :253 and tell.ts:133; WarningRules.java:367 and :372, AlertsWorker.java:467 and :470

Sure: Certain. Reproduced with the engine at 35.22252 saved as 35.2225, and with a place 200 m off; the live version is right in both. In Java I ran takeOver and isAnothers with the same result; the rate there is 9.7% too.

Cure: A notification belongs to the watched place nearest to its spot: isAnothers is true only if another place that is watched now has the same spot noted and is nearer to it. Also decide 'moved out' by distance, as in the next finding. Both are in /tmp/claude-0/s/321482972071/scratchpad/readers-click/spots-sound/cure-page.diff (page engine only; tell.ts and the Java need the same). With it the notification follows the extension, closes on the cancellation, and the existing tests pass.

### annoys: After the update, or once My location has moved 100 m, a cancelled tornado warning's notification stays until its old end
Path: (1) A page has a notification up when it gets the new version. Its spot is noted as '35.22,-97.44' and Home's is now '35.223,-97.440'. The texts never match, so the check takes Home for having moved out of the warning and doesn't take the notification down when the warning is cancelled. This happens once per device, only for what was showing at the update. (2) Lasting: somebody gets a tornado warning at My location, walks 150 m and taps My location again. A move of 100 m changes the text in 94% of cases, 150 m always; with 0.01 degree it was 13% and 19%. The warning is cancelled and the notification still says it is on, up to three quarters of an hour longer. The app following the phone by itself isn't affected more than before, as it only moves the place after 2 km. No sound repeats because of a wandering position: the id stays with the spot first told.

Where: src/lib/alerting/engine.ts:250 `const out = gone && spot !== spotOf(place)`; AlertsWorker.java:467

Sure: Certain. Both reproduced: the live version closes them, this one leaves them. The Android part of this is by reading.

Cure: Compare distance instead of text: `const out = gone && kmFrom(spot, place) >= 0.3`, and the same in the Java. All existing tests pass with 0.3; with 1.2 the test about hopping between two squares fails.

### annoys: With Home 300 m to 1 km from the phone, tapping Home leaves My location's notification behind for good
Path: Somebody has saved the middle of their town and lives 500 m from it. A flash flood warning brings two notifications now, 'Norman' and 'Home'; the live version shows one. They open the app and tap Home in the list. The saved place now stands for both, and My location isn't watched any more. When the warning is extended, 'Home' says 'Until 1 AM' and 'Norman' beside it still says 'Until 9:45 PM'. When it's cancelled or over, 'Norman' stays on the screen until it is swiped away. The live version has this only when the two places are more than 1 km apart.

Where: src/lib/alerting/engine.ts:240-262 (the loop only goes over watchedPlaces); AlertsWorker.update has the same shape

Sure: Certain in the page's engine, where I ran it on both versions. By reading in the Java.

Cure: After the loop, go over the noted warnings of places that aren't watched now. Take a notification down when the warning's noted end is past, or when a watched place within 1 km has been told of the same warning.

### annoys: Two places can still share one id: if a warning gets worse after the person saved their place and drove off, 'Home' overwrites the notification for where they are
Path: My location is told of a tornado warning. The person saves the place as Home and drives 4 km, still inside the outline. Both Home and My location are noted with the same old spot. The warning becomes a Tornado Emergency (or 'observed', which is common). Both notifications get the same id: 'Tornado Emergency: Norman' is shown and at once replaced by 'Tornado Emergency: Home'. There are two sounds, but the person on the road reads only 'Home' and may think it isn't about where they are. So 'they never share an id' isn't true: the id holds the spot first told, not where the place is now.

Where: src/lib/alerting/engine.ts:230 and :237 (spotTold without isAnothers); AlertsWorker.java:426. Web push does it right (tell.ts:133).

Sure: Certain, I ran it. The live version does exactly the same, so this change doesn't make it worse. It is rare, and not a reason of its own to hold the change back.

Cure: Do as tell.ts:133 does: if the notification is another place's by now, use the place's own spot for the id and note that one. It is in the same cure-page.diff; with it both notifications stay on the screen.

Not looked at:
- The place search, the history page and the first-visit parts of the change: they belong to the other readers.
- A real browser or a real phone. I ran the page's engine and the web push code in copies outside the worktree, and WarningRules.java alone. AlertsWorker.java, NightAlarm.java and PushReceiver.java I only read, and I didn't run the Android tests.
- Whether Android itself clears an app's notifications when the app is updated. If it does, the first half of the third finding is only about browsers.
- The night alarm beyond reading: a warning Home has taken over doesn't ring for Home, because it isn't news there. That needs somebody to have saved the place during the warning, so they were awake.
- Canadian warnings in detail. They use the same functions, and I saw nothing of their own there.
- My cure was tried only in the page's engine. The matching change in tell.ts and in the Java isn't written or tested.
- Checked and found harmless: our server doesn't use the spot function at all, only the service worker does. Lightning and storm notifications go by the place's id for 'already told', so the finer spot makes none of them repeat. My location going back and forth around 300 m from Home makes one extra sound per warning, not one per check. PushTrial, store.ts, real-warnings.ts and use-real-warnings.ts only pass the country along. The 20 map squares a device may register are enough for 10 saved places and My location.
- The worktree is unchanged and still at d5c88c98. My probes are in /tmp/claude-0/s/321482972071/scratchpad/readers-click/spots-sound/ (probe.test.ts, probe2.test.ts, probe-push.test.ts, java/Probe.java, cure-page.diff).

## Reader

- earlier, yes: Without a connection, old results look like the answer, and Enter picks the wrong town
  In real Chromium: "springfield", connection off, " il". It now says "The search didn't work just now…", no row is marked, and Enter changes nothing at that moment. New side effect: that Enter stays in waiting and chooses by itself when the connection is back (second finding).
- earlier, partly: A row chosen with the arrow keys becomes another town when the new answer comes
  The marked row now stays the same place, and Enter takes it. But the arrow keys may still go to rows from earlier letters, and those rows are then frozen until the words change. So "type, Down, Enter" now takes the first town of the EARLIER letters, and the real answer is never shown (first finding).
- earlier, yes: The highlighted first row isn't the one Enter takes while the next letter is looked up
  While "jackson" is looked up, no row is marked and aria-activedescendant is empty. Enter alone takes Jackson, Mississippi, the first match for what is typed. With Down before Enter the wrong promise is back (first finding).
- earlier, partly: The rows can change just before the finger lands, and the tap picks another town
  A tap 150 ms after the change chooses nothing. Taps 330, 450 and 600 ms after it still took Springfield, Michigan where Massachusetts had stood. So did a double tap whose first tap was ignored (third finding).
- earlier, yes: After a right click in the list, the results freeze and Enter picks the old town
  Only the main button holds the rows, a menu that opens frees them, and new words always free them. In Chromium: the right button went down on a Boston row and never came up, then "tulsa" was typed. It showed Tulsa's rows, and Enter took Tulsa.
- earlier, yes: On a phone, "Searching…" and "The search didn't work" stand at the very bottom, where the keyboard is
  The line is above the list again, at 56 to 102 px of 844, and its height is reserved once something is typed. The two-line failure message still moves the rows: 16 px at normal text, and 64 px at 200 % where a row is 264 px high. Too little to change which row a finger hits in practice.
- earlier, yes: A screen reader may not say that the first town has changed
  The row's id now contains the place's id. The box's pointer is empty while the rows are from earlier letters and comes back with the answer, so it changes each time. Checked in the page's attributes, not with a real screen reader.
- earlier, yes: A list that was scrolled down stays scrolled when the new answer comes
  In a window 420 px high the list is at the top again after new letters, and the best match is in sight. If somebody scrolls the old rows while waiting, the position stays when the answer comes. That is small.
- earlier, yes: Boston's results stand under "b" and under a different word
  With "b" the list is empty and Enter does nothing. After clearing the box and typing "tuls" without a pause, the list is empty too.

### hurts: Type, Down, Enter takes the first town of the earlier letters, and the real answer is never shown
Path: Many people press Down and then Enter in a suggestion list. Somebody types "springfield mi" at a normal pace (180 ms a letter, the server answers in 100 ms), presses Down and Enter. The rows are still those of "springfield m". Down marks the first of them and freezes the list, and Enter chooses Springfield, MISSOURI. The search closes, and warnings are now for the wrong state. In the same way "jackson" gives Jacksonville, Florida. With the real place list the first town also changes with the last letters for "kansas city ks" (Kansas City, Missouri), "columbus ga" (Ohio), "portland me" (Oregon) and "paris tn" (Texas). On a slow connection the wait is seconds instead of a quarter of a second, so it happens to slower people too. On main the list is empty during the wait: the same keys choose nothing, or Springfield, Michigan. Second harm from the same lines: somebody types "springfield michigan" and presses Down once while it says "Searching…". The answer (Springfield, Calhoun County, Michigan and three more) arrives but is never shown. The eight old rows stay without any status, none in Michigan, and Springfield, Missouri is marked. A person who uses a screen reader walks through all eight and concludes that their town isn't there. Nothing says that they must change the words. A nudged mouse during the wait marks an earlier row too, and Enter then takes it.

Where: src/components/shell/place-results.tsx: move() 228-233 (goes to earlier rows and calls hold("words")), useShown 105-106, cursor 187-188 (a picked row counts though `answered` is false), enter() 223, onMouseMove 305. The test "keeps the rows once an arrow key went to one" (place-results.test.ts 143-154) asks for this behaviour.

Sure: Certain. Reproduced in real Chromium with this version's code and the real place list, at normal typing speed and with slow answers. The same keys on main never chose a wrong town.

Cure: Let nobody pick a result row while the rows are from earlier letters. In move(): `if (!item || (item.kind === "place" && !answered)) return;`. In onMouseMove: `(item.kind !== "place" || answered) && …`. Down then does nothing until the answer is there, as on main, and Enter means what is typed. Tapping or clicking an earlier row still works. I ran the move() line on a copy: "jackson", Down, Enter gives Jackson, Mississippi, and "springfield mi" gives Michigan. That one test must change to press the arrows after the answer.

### hurts: An Enter still waiting for its answer chooses the first match although the person has gone to another row since
Path: Somebody wants Portland, Maine. On a slow connection they type "portland" and press Enter (or "Search" on the phone's keyboard). Only "Searching…" shows, but the earlier rows are there. (a) They press Down three times and Portland, Maine is marked. Before they press Enter the answer comes, and the app takes Portland, OREGON and closes the search. Their Enter then only opens the search again. (b) They put a finger on another row. The answer comes before it's lifted, and Portland, Oregon is chosen, not the row under the finger. (c) Without a connection, Enter seems to do nothing. They walk down the rows, the connection comes back, and the app goes to Portland, Oregon by itself. On main there were no rows to go to during the wait, and an Enter pressed offline after the pause never chose anything later.

Where: src/components/shell/place-results.tsx: enter() 221-227. After the await it only checks isTyped(typed), not whether an arrow key or a press came since. Because `answered` is false for kept rows, the offline Enter now also waits in fetchQuery.

Sure: Certain that it happens: all three reproduced in Chromium. How often is less sure, as the answer has to come between going to the row and choosing it. That is likely only with slow or broken reception, which is what a storm brings.

Cure: Forget the waiting Enter as soon as something else is done. Add `const enters = useRef(0)`. In enter(): `const n = ++enters.current` before the await, and `&& enters.current === n` after it. Add `enters.current++` in move() and in the list's onPointerDown. On a copy with this, the pressed row was the one chosen.

### hurts: 300 ms is too short: a tap a little later, or a double tap, still picks the town that has just slid under the finger
Path: On a phone with slow data: "springfield" is listed, they type " m", see Massachusetts still in the third row and move the finger there. The answer replaces the rows while the finger is on its way. If it lands 330, 450 or 600 ms after the change, the app takes Springfield, Michigan. Noticing that a line of text has changed and stopping a finger already moving takes many people longer than 300 ms, older people above all, and the finger covers the row. A double tap also gets through: the first tap (150 ms after the change) is ignored, the second one 170 ms later chose Michigan. On main the list was empty during the wait, so there was nothing to aim at.

Where: src/components/shell/place-results.tsx: SEEN_MS = 300 at line 72, justChanged 118-121, onPointerDown 278-282

Sure: Certain about what the code does (measured in Chromium at 150, 330, 450 and 600 ms). Not sure how often people land in that window. I'd guess rarely on a good connection, and now and then when every answer takes a second or more.

Cure: SEEN_MS = 600 to 700, and let an ignored press start the time again (set that row's `since` to now), so that the second tap of a double tap is ignored too. The price is that a very quick tap on a new row sometimes has to be repeated.

Not looked at:
- No real phone, on-screen keyboard, voice input, TalkBack, VoiceOver or NVDA. I used Chromium with touch events sent to it and read the page's attributes. Safari and iOS were not tried at all.
- Found harmless when tried: a slow press (0.45 s and 1.3 s, finger and mouse) takes the row that was pressed; pasting all words at once, then Down and Enter, is right; saved places that match keep their mark only while the words fit; the second tap of a double tap on a chosen row doesn't hit the closing search; an Enter pressed offline is dropped when the search is closed with Esc; Spanish and 200 % text move no row far enough to matter.
- A long press on a real Android phone, where a menu or text selection opens. The test browser sent no contextmenu event, so I only read that path in the code.
- Answers slower than 2.5 s: our own place list is then given up and Open-Meteo is asked instead (src/lib/place-search/client.ts and open-meteo.ts, not part of this change). I couldn't check whether it understands "springfield il". If not, somebody on such a connection is told "No places match".
- The question "Where are you?" itself: I only read its one changed line (the country goes along with a saved place) and the store that takes the place. I didn't run it on screen.
- The other parts of the change: notifications, Android's Java, web push, one spot for two places, and the two earlier findings about My location and Home. They aren't this part.
- The full test suite and a build. I ran only place-results.test.ts, and its 8 tests pass. The worktree is unchanged; my trial copy is in /tmp/claude-0/s/321482972071/scratchpad/readers-click/box2 (u1.mjs to u5.mjs, cure-place-results.tsx).