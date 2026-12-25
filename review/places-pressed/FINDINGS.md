# Warnings of places-pressed 41718e5b, read by somebody fresh: NOT YET

## The earlier findings
- **yes**: Home never sounds when a warning is extended to it, because My location was told up to 1.2 km away
  Played with 1.1 km, 370 m and 330 m between them, on the page and in the Java: Home sounds when the warning is extended to it, and its notification takes the other one's place. Only the rounding rest is left (see the last finding).
- **partly**: The notification freezes after the place is saved during a warning
  Page: cured. Saved 200 m off, extended, cancelled: the notification becomes Home's, gets the new end without a sound and goes away 2 minutes after the cancellation. Android does the same as long as no other saved place is within 1.2 km. With one there, the notification now vanishes at the save (second finding below).
- **yes**: A cancelled warning's notification stays after the update or after a move of 100 m
  Told, 150 m on, cancelled: gone 2 minutes later on the page and in the Java. I also switched from the live to the new version in the middle of 2396 random runs with the old two-decimal notes on the page: no warning lost its notification through the update alone.
- **yes**: Tapping Home in the list leaves My location's notification behind
  500 m from Home, Home tapped: My location's notification goes at once, Home's follows the extension and goes after the cancellation, page and Java alike. But this cure is what causes the first finding below.
- **yes**: Two places share one notification id when a warning gets worse
  Saved, 4 km on, then a tornado emergency: both places sound and both notifications show, page and Java alike. No clash of ids in 3000 random runs.

## New
### A notification is taken down, but the note that the place was told stays: watched again, the place gets no sound and no notification while the warning is still on (hurts)
src/lib/alerting/watch.ts

Where: leftBehind() in watch.ts, and the loop over it at the end of tellWarnings() in src/lib/alerting/engine.ts. The same in Java: WarningRules.leftBehind and AlertsWorker.update (about lines 484 to 491).

How sure: Run with the real functions, page and Java. Everyday case: Home and School are 1 km apart and both told of a tornado warning. Home is deleted by mistake and saved again a minute later: no sound, only School shows. The warning is then trimmed off School: the screen is EMPTY although Home is still in the warning. The live version rings for Home again and keeps it. Page only, same result: Norman saved 500 m from My location, tapped in the list, My location tapped again, Norman deleted: empty screen, live rings and shows it. Also My location switched off and on again, or back at the spot next morning, after a warning was extended past its first end: nothing at all, live still has it. In 3000 random runs on the page, 88 had a moment with nothing on the screen for a warning at a watched place; live has 17.

Cure: When leftBehind takes a notification down, also forget that this place was told (event@place and that place's notes by message id, in ends, levels and spots). Tried on the page: 88 runs become 24, and the cases above ring once more and stay. Price: one more sound each time a place is watched again during a warning, 189 more in 3000 runs (9012 instead of 8823). In the Java together with the next cure: 120 runs become 23, sounds 9976 instead of 9760. The changes are in cure-page.diff and cure-java.diff (the second one is against my test copy, so AlertsWorker needs the same lines by hand). I also tried showing it again without a sound: that fails 2 of the 166 existing tests, so I don't suggest it.

### Android: saving the spot you are at during a warning makes its notification vanish without a sound, when another saved place within 1.2 km was told of the same warning (hurts)
android/app/src/main/java/io/github/kingcreeper531/stormcentral/AlertsWorker.java

Where: runChecks goes place by place: update() of the first place runs leftBehind before announce() of the newly saved place has taken the note over (takeOver at about line 420).

How sure: Run with AlertsWorker's own announce/update text, the real WarningRules.java and a made-up Notifier. Norman is saved, the phone is 700 m away, both told of a tornado warning. Home is saved where the phone is: no sound, only Norman shows. If the warning has been trimmed off Norman before, the screen is completely EMPTY from then on, although Home is in it. The page shows Home on the same events, and the live page rings for it.

Cure: In announce, take over for every watched place before anything is taken down, as the page does: for (Place q : watched(cfg)) WarningRules.takeOver(told, levels, spots, q.id, q.lat, q.lon, watched). Tried: both cases then show Home, and page and Java agree in 2870 of 3000 random runs instead of 2721. No additional sound.

### A place that a warning leaves and covers again gets neither a sound nor a notification (the live version has this too) (annoys)
src/lib/alerting/engine.ts

Where: tellWarnings: a notification taken down because the warning left the place keeps its note, so the warning is no news when it comes back.

How sure: Seen in the random runs on both versions: a warning is trimmed off a place and later extended back, or My location drives out and in again. Related, also in both: told at My location, saved as Home, driven 6 km on, then trimmed off Home: nothing shows for My location, which is still in the warning.

Cure: Forget the note when the notification is taken down because the warning left. I didn't try that one. For the Home case I tried forgetting it for a watched place whose notification belongs to another place: it works, all 166 alert and push tests pass, and it costs one more sound per warning after driving off. This one needn't hold up tonight, since it isn't new.

### Android: with no place watched any more, an old notification stays past its end (small)
android/app/src/main/java/io/github/kingcreeper531/stormcentral/AlertsWorker.java

Where: update() with leftBehind only runs inside the loop over watched places.

How sure: Run: told at My location, My location switched off, nothing saved. 5 minutes past the end the page has taken it down, the Java hasn't. The text names its end, and the live page doesn't take it down either.

Cure: Run the leftBehind part once per check, also when no place is watched.

### "Within 0.3 km" can really be up to about 0.38 km (small)
src/lib/alerting/watch.ts

Where: spotOf rounds to three decimals before the distance is measured; the same in WarningRules.java.

How sure: In random runs, places 0.324 and 0.320 km apart counted as told. It only matters when a warning's edge runs between the two, so it is very rare.

Cure: Nothing needed tonight. If wanted, use 0.25 km as the limit.

## Not looked at
- The search box (commit 41718e5b) and the three findings of second.md about it: not my part.
- A wrong clock: not tried.
- Tornado Watch to Tornado Warning, and a warning replaced by one with a new id: not played on their own. Only a worse level and new messages within the same warning were in my runs.
- A phone that slept for hours: only on the page, with gaps of 3 and 14 hours in 1500 random runs. 21 had nothing on the screen for a warning that is on, live 5, with the first cure 5. Not in the Java, and not with Android's real background limits.
- The update in the middle of a warning: only on the page. At the first check after it, 131 of 2396 runs rang once to three times although nothing else had changed. The new 0.3 km rule would explain that, but I didn't look at those runs one by one. The Java with old two-decimal notes: only through the author's tests.
- Page and web push together: 800 random runs with the real notesFor, shareTold and checkWarnings, one after the other in changing order, not truly at the same moment. The first finding shows there too (19 runs with nothing on the screen, live 4). In 8 runs My location didn't sound under its own name after driving on, because a place at its earlier spot had already sounded on the same phone; I count that as harmless. Page, push and the Android worker all three together: not tried.
- A real phone, a real browser, the real Notifier, PushReceiver and the night alarm: only read. By reading, the night alarm doesn't ring for a place that took a warning over.
- 127 of 3000 random runs still differ between page and Java after the order cure. I looked at some of them, not all. In one (seed 1461) the page sounds at a save and the Java doesn't, and I don't know why.
- The cures: the page cure from cure-page.diff wasn't run against the tests by itself, only a version that contains it and does more (166 of 166 pass). The Java cure ran only in my simulation, not against the Java tests.
- Tests of the change as it stands: 61 in four of its alert and push test files and the 70 Java tests pass. No whole test suite, no build. The worktree is unchanged, still at 41718e5b.
