# Fourth look at the warnings by place (16d18e57)

Verdict: NOT YET 

## Earlier: A notification is taken down, but the note that the place was told stays: watched again, no sound and no notification while the warning is on 

Cured: partly 

The cases found last time are cured on the page and in Java: Home deleted and saved again beside School, another town looked at and back, My location off and on. In 3,000 random runs, those with nothing on the screen for a warning at a watched place fell from 88 to 24 on the page (live 17) and from 120 to 24 on Android (live 17). One variant is left: when the spot has two notes, only one of them is forgotten. That is finding 1 below.

## Earlier: Android: saving the spot you are at during a warning makes its notification vanish without a sound, when another saved place within 1.2 km was told 

Cured: yes 

tidy() now takes over the notes for all places first and only then cleans up, once per check. Run with the real WarningRules.java and AlertsWorker's own announce/update/tidy text. Page and Java end up with the same sounds and notifications in 2,997 of 3,000 random runs (seeds 1 to 3000) and in 2,994 of another 3,000. I looked at four of those that differ: the distance falls exactly on the 0.3 or 1.2 km border, or the notes come in another order. Neither does harm.

## Earlier: A place that a warning leaves and covers again gets neither a sound nor a notification 

Cured: no 

Left open on purpose, and the live version does the same on the page and in Java. See finding 2: it is now the biggest reason for an empty screen, and the cure is small.

## Earlier: Android: with no place watched any more, an old notification stays past its end 

Cured: yes 

tidy() also runs with no place watched. In the test chain the notification is gone at the first check after its end. Random runs with a notification left past its end: 0 of 3,000 on the page and in Java (live: 581 and 580).

## Earlier: "Within 0.3 km" can really be up to about 0.38 km 

Cured: no 

Unchanged, and small. It comes from the rounded positions in the notes. In my runs it only means that no second sound comes for a spot 0.3 to 0.38 km away whose notification is on the screen.

## 1. (hurts) A spot with two notes: when the older note's first end passes, the living notification is taken down, and the place is never told again

Everyday steps, run on the page and in Java with the same result. (P5) 9:00 PM: a flash flood warning until 9:45, told for Home. 9:05: Home is deleted while My location is at the same spot; My location takes the notification over without a sound. 9:32: the warning is extended to 11 PM. 9:50: My location is switched off, a minute later on again. The person gets no sound and nothing on the screen until 11 PM, although the warning is on where they are. They should get it told again. The live version still shows "My location, until 11 PM". (P4) The same if they only look at another town for a minute and tap My location again. (P2) Told at My location, saved as Home, another town looked at, extended, and after the first end Home is deleted by mistake and saved again: silent and empty; live rings and shows Home. Why: the old, unwatched note keeps the first end. Once that has passed, leftBehind counts the spot's notification as over and takes it down, but untell forgets only the old note. The newer note, with the extended end, stays and says "told already". It needs a warning that gets extended (floods, wind, winter storms; a tornado warning normally gets a new number instead).

Where: src/lib/alerting/engine.ts lines 266-278 (leftBehind, then untell for one id only); android AlertsWorker.java tidy(), line 497 (WarningRules.untell for one key only)

Sure: Certain: run with the real functions of 16d18e57, page and Java, against live. Rare: in 15,000 random page runs it decided 4 (seeds 1382, 5478, 5963, 14368). I call it NOT YET because it is silence during a warning that the live version doesn't have, it is what is left of last round's finding, and the cure is one line on each side.

Cure: When a notification is taken down, forget every note with that event and that same spot, not only the one id. Page: `if (down) for (const k of Object.keys(spots)) if (spots[k] === spot && k.startsWith(`${event}@`)) untell(told, spots, event, k.slice(event.length + 1));` and the same loop in tidy(). Tried on both sides: all three chains ring once more and the notification stays. It cost 2 more sounds in 6,000 runs, and the 213 tests in src/lib/alerting and src/lib/push still pass.

## 2. (annoys) Not new: a warning that left a place and covers it again, or that you drive back into, stays silent and unseen

Told at My location. The warning is trimmed so that the place is outside, and two minutes later the notification goes, rightly. 3 km further on the warning is still on: no sound, nothing on the screen. They should be told again. The live version does the same on the page and on Android, so it is no reason to wait. It is now the main reason for an empty screen: in 15,000 page runs live has 101 with a moment without any notification for a warning at a watched place, this version 124. With this cure and the one above there are 22. The extra 23 come from the same gap: a notification of a deleted place is now taken down when a watched neighbour within 1.2 km has a note, even if that neighbour's own notification has already gone (seeds 1746 and 5524).

Where: src/lib/alerting/engine.ts, the loop over sinceTold (a gone warning's notification is removed, its note stays); AlertsWorker.java update()

Sure: Certain, run on both sides and against live.

Cure: When a notification is removed because the warning has gone from the place for good, forget its notes in the same way (untell for every note of that event and spot). Tried on both sides. Page: empty runs fall from 124 to 22 of 15,000, with 79 more sounds in 6,000 runs. Java: from 24 to 3 of 3,000. The same 213 tests pass.

## 3. (small) Looking at a saved place 0.3 to 1.2 km away and back rings again every time

A wind warning is on, My location is 0.5 km from the saved place Norman. Tap Norman, then My location, six times: 7 sounds; live: 1. At 0.25 km it is 1 sound in both, from 1.3 km on 2 in both. It follows from the new rule (notification taken down, note forgotten), and told twice is better than not told, so I would leave it.

Where: leftBehind with THERE_KM = 1.2 km, then untell

Sure: Certain, run on the page.

Cure: None needed now. If people complain, leave the notification up while the place is merely not being looked at and the warning is still on.

## 4. (small) Page only: a place told of only through "1 more warning" can lose the neighbour's notification that was its nearest one

Six saved places in one new tornado warning, My location off: five notifications and "1 more warning for your places", which stands for School, 0.8 km from Home. Home is deleted: Home's notification goes, because School counts as told, although School has none of its own. The other four and "1 more warning" stay on the screen. Live keeps Home's. It needs six or more sounds in one check, and there is still something on the screen.

Where: src/lib/alerting/engine.ts, MAX_PER_CHECK = 5 together with leftBehind

Sure: Certain, run on the page. Java has no such limit and is not affected.

Cure: Not needed before release. Later: only take a notification down for a neighbour that has one of its own.

## Not looked at

- What I did run for the points asked: six or more sounds in one check in Java, 3,000 runs with five more saved places and two extra warnings, 4,943 such checks: Java shows each one in its own notification and lost none. The 4 places without a sound of their own there (seeds 168, 1000535 twice, 1001137) had taken over the notification of a saved place close by earlier, on purpose. Page and Java can't be compared in these runs, because the page stops at five and says "N more".
- The update from the live version in the middle of a warning, also run: 3,804 runs each on the page and in Java (Java went on with the live version's stored notes and notifications). No notification was lost at the first check compared with live. 188 runs got 1 to 3 sounds more; in Java all of those had a saved place 0.3 to 1 km from My location, which now gets its own. Later in the runs 34 had an empty moment, against 22 with live (findings 1 and 2).
- Web push: 1,000 random runs with the page closed and 1,000 with page and push together, page code only. No loss against 41718e5b. With push alone fewer runs than live had something not shown (103 against 108); with both, 4 each. The push server itself and real delivery were not looked at.
- Page, push and Android's own checks all three at once on one phone
- A real phone or browser, the real Android Notifier and Android's own limit on how many notifications an app may show; Notifier and storage were replaced by simple stand-ins
- The night alarm (NightRules, NightAlarm): it was left out of the runs and only partly read; its change came in with the join from main
- The line about a warning beside a place (83caf8d7, dcafc539, 3cca36af): I only read the changes and ran its test file; the search box and the place list were not looked at
- A wrong clock, Canada's warnings, more than one browser tab, and a phone that slept for hours
- Finding 1's Java cure was tried in my copy of tidy(), not in the app itself; of the Java tests only WarningRulesTest was run (21 pass, on the unchanged code)
