# "None of the storms on the list is coming toward you": how often did one come after all? Rules, written before the count (2026-12-25)

**The code.** The app's own (branch none-coming-in-rain, `stormsNear` and `parseNexradAttr`), run as it is. Nothing is tuned here, so all days are only looked at.
**The list at a time T.** For each radar its newest scan listed at least 7 minutes before T (the list was measured to be that late), none older than 45 minutes: what the phone had, never what came later.
**Days.** A: Florida (24.5 to 31 N, 88 to 79.5 W) and the Northwest (north of 40 N, west of 116 W), 23 and 24 December 2026, 12 to 12 UTC. B: the 67 archived days of 2022 to 2026, whole US, reported apart. They were picked for their storms, so B is no ordinary day.
**Places.** Made up: evenly spread over the circle of 120 km around a random strong storm listed at the start of a stretch of 3 hours; the start is random, 1 hour after the day's first entry to 4 hours before its last. The sentence is asked every 5 minutes, 37 times. 1500 stretches for each day and region of A (the Northwest as many as it has), 300 a day for B.
**Strong** is what the sentence counts by itself: notable, or level 1 and up, or danger 2 and up.
**Came.** A strong entry of any radar listed within 10 km of the place, after T and up to 60 minutes after it (10 km is what the sentence itself calls coming). Beside it 5 km (over the place) and 16 km (10 miles).
**Which one came.** In this order: (1) listed at T as strong, the same radar and name; (2) listed at T, but weak; (3) a new name, first seen within 10 km of where a strong listed storm should have been by then: probably the same storm renamed; (4) new.
**Told apart.** Every kind of sentence (over, comes, unsure, later, close, near, none), so that "none" has something to be compared with; and "none" by how far the nearest strong storm was.
**Ranges.** B: whole days drawn again, 2000 times, 95%. A: the starting hours drawn again within the day; one region on two days says little about others, and that is said.
**What would follow.** If "none" is wrong at 10 km by a storm of kind (1) in more than 2 of 100, the rule for "none" is too bold and needs work. If it's wrong at all in more than 10 of 100 the words need to say more than "new ones form". Below both the sentence stays.
**Not seen by this.** Official warnings (under one the sentence isn't said at all), the radar picture, rain weaker than the radars' storm list, what the storms did to people. The truth is the same radars' list, not a gauge.

# Second question: may a brand-new storm farther than 50 miles leave "none" standing? Rules, written before the proof (2026-12-25)

**The change, fixed.** In `stormsNear` a storm whose motion isn't known yet makes the answer "it isn't known where it goes" only within 80 km (50 miles) of the place, not 160. One last seen too long ago ("old") and a slow one count as before. Nothing else changes. 80 km was chosen on the 12 find days and Florida's 23 and 24 December 2026; it isn't moved after this count.
**Proof days.** The other 55 archived days, not looked at with this change (with the old rule they were in the count above). Same list, places, "came" (a strong entry within 10 km, in 60 minutes) and seeds as above; the changed app code itself is run.
**1. The US:** 300 stretches a day. "None" must be wrong at most 2 times in 100, and the upper end of the 95% range (whole days drawn again) must be at most 2 as well.
**2. Florida's worst hours:** places around strong storms in Florida (the same box) on the same 55 days, 300 stretches on each day that has any. All answers are put in eight blocks of three hours by the UTC time they were asked at. In each block with at least 500 "none" from at least 5 days, "none" must be wrong at most 5 times in 100. Blocks with fewer are listed, and not judged.
**If either fails** the app stays as it is, with no second try at another distance on these days.
**Also reported, not judged:** how often each sentence stands there before and after; how often a storm already listed was the one that came; the "none" that the change adds, alone.
