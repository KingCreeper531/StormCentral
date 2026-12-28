# Quieter storm notifications (storm-word-2), read and tried again

# Reader: NOT YET

Read: the whole difference bd28fe578 to main 2723bc43c, and what it touches (storm-word, storm-eta route and lib, only-rain, storms-near, glm, freezing-level, use-opening, use-overhead, opening and opening-tracks, alerting/extras, AlertsWorker.java and StormRules.java, notes, brief-lead, radar-phone, storm-detail, settings and Spanish words).

TESTS RUN
- Tests of the touched areas: 31 files, 458 passed.
- scripts/test-android-java.sh: 140 passed, StormRulesTest among them.
- My own tests in a worktree, now removed. No branch changed, nothing pushed.

HELD UP
By reading and the repo's own tests, unless marked as run by me:
- "No flash" means "seen and none". It needs 38 of the 45 files, the newest at most 3 minutes old. Files 5, 15 or 40 minutes old, a satellite missing, or right after a start: unknown, so told as before.
- Run by me: Anchorage, Honolulu, San Juan, Guam, Edmonton and St John's have no temperature, so everything is told as before.
- Liquid missing, or one of two joined entries at 10 or more: told.
- Just under 50 °F (283.14 K, 49.98 °F) is not quiet; 283.15 K comes out as exactly 50 and is. Temperature missing or NaN: told.
- A quiet storm is never noted as told, neither by the web and desktop engine nor by the Android check. It is told later, once lightning, liquid 10, rotation, hail or a warning comes, also under a new name.
- Up to 9 quiet storms in front of a real one: the real one is told (run by me).
- Official warnings, a TVS, mesocyclone rank 5 and up, and known hail keep their words and notifications.
- Old apps ignore the new marks and get up to 10 storms instead of 5. New apps with an old answer work as before.
- The settings sentence is right in English and Spanish, and every new string has its Spanish.

LIVE, Dec 28, 21:48 UTC
249 cells, 20 of them at 50 dBZ or more and moving. I asked the real GET for the place 35 minutes ahead of each. No flash was seen within 20 miles of any.
- Quiet: near Sacramento and Oroville, CA (50.3 to 51.4 °F, liquid 2 to 4) and San Jose, CA (52.8 °F, liquid 2).
- "Rain or snow", still notified: New York state, Vermont, New England, and near Redding, CA (49.0 °F, liquid 2).
- Still "storm with rain" and notified: Red Bluff, CA (48.4 °F, liquid 10), Binghamton, NY and northern Pennsylvania (33 to 34 °F, liquid 7 to 8), near Boston (44.4 °F, liquid 12), and south of Puerto Rico (no temperature, liquid 11).
- Nothing on its way: the Hawaii place.
- At most 2 storms were on their way to one place. Answers took 1 to 6 ms once the data was loaded.

LOAD
- The three HRRR fields were 2.4 + 2.2 + 1.2 MB in the 20Z run. Decoding took 0.41 to 0.46 s in one go, once an hour, during which the server answers nobody.
- The two kept arrays are about 15 MB. The process grew from 95 to 217 MB with everything loaded.

NOT CHECKED
- tsc, eslint, the full test suite, a build, any look in a browser or on a phone.
- A real load test with many people at once.
- Real lightning: there was none near these storms, so "lightning keeps the word" is only tested with made-up data.
- How many flashes the satellites' quality mark removes. The code drops them and still counts the file as seen; the research did the same.
- The research numbers themselves, beyond comparing its rules with the code.

## (loses a storm) Hail that nobody could look for counts as "no hail", so the storm goes silent

src/lib/storm-word.ts, plain(): (c.maxHailIn ?? 0) < 0.5 && (c.severeHailProb ?? 0) < 30. Null means unknown. Run through the real GET with 60 °F and no flash: a cell 300 km from its radar with all hail numbers null, 57 dBZ and liquid 9 came back "quiet", with hailUnseen in the same answer. The same with missing hail numbers 60 km from the radar: also quiet. The app itself says "too far from the radar to tell hail" of such a cell. This breaks the rule that nothing unknown may silence anything. Far from a radar the liquid is also read too low, because the beam passes over the lower part of the storm.

**Proposed:** In lowLiquid return null when hailUnseen(c), or when maxHailIn or severeHailProb is null, for any of the joined entries. Add a test for both cases. mayBeNone uses the same plain() and has the same gap for a storm overhead.

## (loses a storm) Ten quiet storms in front of a real one: nothing at all is told

route.ts looks at only 2 * TOLD = 10 storms. Real GET plus the real alert engine, with quiet storms in front of one with liquid 40: with 4, 5 or 9 the real one is told; with 10, 11 or 14 the answer has five storms, none loud, and the engine sends nothing. On main the first storm would have been told, so the place would have had a notification. Rare: live today at most 2 storms were on their way to one place. A long line or a wide rain area with many cells is where it could happen.

**Proposed:** Go through all incoming storms. The liquid is already in the list and costs nothing, so every storm that isn't low counts as loud at once; fill up to TOLD loud ones from the whole list. Ask for lightning and temperature only for the low ones that would be shown.

## (misleads) Radar keeps saying "Rain or snow" when its own newer list shows a strong storm

Hook test on the Radar page: the server's answer of 2 minutes ago says echo, while the page's own cell list has the same storm at liquid 40, 63 dBZ, top 38,000 ft. The title stays "Rain or snow near you within the hour, maybe soon", and the storms tab "Rain or snow is coming toward you, by the radar". The same when a second radar's entry with liquid 45 and 64 dBZ joins it. Cause: use-opening.ts line 272 and storms-near.ts line 53 use some() over the storm's names and never look at the page's own liquid. It lasts until the next answer, or until this one is 3 minutes old. The more dangerous word gives way here.

**Proposed:** Call it an echo only when every joined entry's id is in the server's echo (its id and also), and, where the page has its own cells, lowLiquid(own entries) is still "least". Do it in both places, with a test for a grown and for a joined storm.

## (misleads) "A storm was due here" is lost for a storm that was first called rain or snow

use-overhead.ts, lookAtStorms: an arrival time goes into `wet` and is never taken out when the same storm is a storm again; useCame skips every time in `wet`. Run: the storm is an echo at first, a minute later an airport nearby reports thunder and the title becomes "Storm with rain near you about 2:10 PM". Then the time passes without a new answer (weak signal). At 12 and 20 minutes there is no note and the calm sky is back. The same storm without the first echo gives "A storm was due here about 2:10 PM CST. It may be over you now. If you hear thunder, stay indoors." It also happens without thunder: 9 minutes after the last answer the title turned back to "Storm with rain", and at 12 minutes nothing was left of it.

**Proposed:** In lookAtStorms take out of `wet` every time that this look lists without echo, and add only those listed with it. Test: echo, then storm with the same time, then the time passes.

## (misleads) With large text, Radar's phone sheet still says "Storm in 14 min" for rain or snow

components/radar/radar-phone.tsx, firstStorm (line 216), is unchanged and doesn't look at echo. Drawn with two echo storms and large text: the slab says "Rain or snow near you about 9:09 PM CST" and the sheet below it "Storm in 14 min". By reading, "Storm within the hour" and "Storm here now" have the same fault. components/opening/brief-lead.tsx line 103: with very large text the section's name for a screen reader is "Storm on its way" while its text says "Rain or snow". notes.tsx was changed for this, these two weren't.

**Proposed:** Use the echo word in firstStorm ("Rain or snow in {n} min", "Rain or snow within the hour" and so on, English and Spanish) and in PhoneLead's label. Extend radar-phone.test.ts and brief-lead.test.ts with an echo.

## (misleads) The place's own forecast of thunderstorms for this hour doesn't bring the word back

use-opening.ts: `silent` looks only at forecast.data.current (weather code 95 and up, or thunder at an airport nearby). In a hook test with current code 61 and hourly codes 95, 95, 96 the title stayed "Rain or snow near you about 2:10 PM CST". So the page can say thunderstorm in the hours and rain or snow in the title for the same time. My made-up hourly data may not have the exact real shape, but the code reads only `current`.

**Proposed:** Let a thunderstorm code in the hour of arrival or the hours around it keep the word "storm".

## (small) When NOAA is slow, one answer can take 11 seconds, and every answer waits again

Real GET with the warnings after 2.9 s, lightning hanging and the temperature hanging: 11.4 s. The client's limit is 15 s. The steps run one after another: warnings, lightning, temperature, then onlyEchoes with its own two waits. The words stayed safe (told, not quiet). In freezing-level.ts, while the previous HRRR run is still there and the newest hangs, every answer waits the full time: six in a row took 2.5 s each. When the newest answered 404, 20 answers made 20 requests to NOAA. That gap was there before, but until now it needed a low echo overhead; now any ordinary storm on its way triggers it. By vps/setup.sh, storm-eta shares 48 connections with storm-cells, so slow answers could hold up the storm list on a storm day.

**Proposed:** Ask for lightning and temperature side by side, once per request, under one shared limit of about 3 s, together with onlyEchoes. In freezing-level.ts note a failed newest run also when an older one is there, wait for AGAIN_MS before asking again, and hand out the older one at once.

## (small) A temperature up to 4 hours old may still silence a storm

Test with NOAA down: airF still gives the old value 180, 235 and 239 minutes after the run began, and null at 241. The field is a 1-hour forecast, so it can be used up to 3 hours past the time it was made for. Around 50 °F an evening or a cold front changes the answer: 52 °F then and 46 °F now makes a storm quiet that should be told, in just the range where the research found 22 of 100 real ones lost.

**Proposed:** Give the temperature its own shorter limit, about 2 to 2.5 hours after the run began (runs come out about 55 minutes past the hour), and null after that. The freezing level may keep 4 hours.

## (small) Storms with weak rotation are called rain or snow too: say so or leave them out

isRotating starts at mesocyclone rank 5. Live today CXX-S4 and ENX-Z9 were called "echo"; both had rank 3 in the radar list I fetched a few minutes earlier. The storm list on Radar names such a storm "Hail or weak rotation". The research used the same limit of 5, so the counts hold, but the comments and the rule say "rotation always keeps both", and the page can show both words for one storm.

**Proposed:** Either treat any mesocyclone rank as not plain in lowLiquid (told twice is better than not told) and see what that costs in the counts, or keep the limit and write "rotation of rank 5 and more" in the comments and the research note.

# The doubter: each finding tried again

## 1. Hail that nobody could look for counts as "no hail", so the storm goes silent

real: True; alsoLiveNow: False

SERIOUS, fix before it goes live. Reproduced with the real GET, the app's own list reader and the real alert engine: a storm 300 km from its radar, 57 dBZ, liquid 9, 60 °F, no flash came back "quiet" with "hailUnseen" in the same answer, and no notification was sent. On the live version it would have been told. It breaks the rule that nothing unknown may silence anything.
How often: I ran eight 20-minute archive windows of 2026 through the app's code. Of 190 storms low enough to be held back, 4 were seen only by radars too far off for hail, and 6 had at least one such radar.
The second half of the finding (hail numbers missing close to the radar) behaves the same, but it is theory: none of the 249 storms in today's list lacked them. The research counted missing hail as none too, so its 5 of 100 lost already includes these storms.
A storm overhead (mayBeNone, live) has the same gap on paper, but it can't really happen: none of 1,366 strong storms past 230 km had a top under 15,000 feet.

**Smallest fix:** In lowLiquid (src/lib/storm-word.ts) add to the check of every entry: c.maxHailIn != null && c.severeHailProb != null. Tried: the far storm is told again ("Strong storm heading for Home"), and one with known hail 100 km off stays quiet. It costs about 3 of 100 of the held-back notifications. mayBeNone can stay as it is. Add a test for a far storm and for two joined entries, one of them far.

## 2. Ten quiet storms in front of a real one: nothing at all is told

real: True; alsoLiveNow: False

SMALL: real, but I found no case near it. Reproduced: with 9 quiet storms in front of one with liquid 40 it is told; with 10, 11 or 14 the answer has five quiet ones and the engine sends nothing. The one behind isn't lost if it has hail or rotation, because the more dangerous ones are kept first. It takes an ordinary one with a lot of liquid or lightning.
How often: in the eight archive windows (up to 1,819 storms at once, 2,078 places tried) at most 9 storms of any kind were on their way to one place, and at most 3 of them were low. It happened zero times. Since the fix is two lines, it is worth taking along.

**Smallest fix:** In src/app/api/storm-eta/route.ts call incomingStorms(cells, at, now, warned, Infinity) instead of 2 * TOLD, and add at most the first five loud ones: loud = new Set(more.filter(s => !s.quiet).slice(0, TOLD).map(s => s.id)); storms = more.filter(s => first.has(s.id) || (quiet && loud.has(s.id))). Tried: with 10, 11 and 14 quiet ones the real one is told, and the answer has six storms. Asking for lightning for a few more storms reads only what is already in memory.

## 3. Radar keeps saying "Rain or snow" when its own newer list shows a strong storm

real: True; alsoLiveNow: False

MEDIUM: misleads, but only on the Radar page and at most about 3 minutes. The notification still comes. Reproduced in a hook test: the server's answer is a minute old and says echo, while the page's own list has the storm at liquid 40, 63 dBZ, top 38,000 feet. The title stays "Rain or snow near you within the hour, maybe soon", and the sentence in the storms tab says the same. The same happens when a second radar's entry with liquid 45 and 64 dBZ joins it. The more dangerous word gives way, which the rules forbid.
The same gap is live today for a storm overhead: with overRain in the answer and a grown storm (liquid 45, 64 dBZ, top 40,000 feet) in the page's own list, Radar still says "Rain or snow may be over you now, by the radar." That line is the same on main.

**Smallest fix:** Better than "every name must be in the answer": that would switch the word whenever a radar renames a storm, or whenever a weak entry of another radar joins in the storms tab. Instead ask the page's own numbers. In useTracks (src/hooks/use-opening.ts), when Radar uses its own cells, keep an echo only if lowLiquid(own entries of that storm) is "least". In src/lib/storms-near.ts add && lowLiquid(group) === "least". Tried: the grown and the joined storm say "Storm with rain" in both places, the unchanged one still "Rain or snow". One existing test in storms-near.test.ts needs a liquid and hail numbers in its made-up storm. For the overhead line that is live, not tried: also ask that overCells(own cells) are all mayBeNone.

## 4. "A storm was due here" is lost for a storm that was first called rain or snow

real: True; alsoLiveNow: False

MEDIUM: misleads in a weak signal. Reproduced: echo at first, a minute later an airport nearby reports thunder and the title becomes "Storm with rain near you about 2:10 PM". No new answer comes. At 12 and 20 minutes there is no note and the calm sky is back. The same storm without the first echo says "A storm was due here about 2:10 PM CST. It may be over you now. If you hear thunder, stay indoors."
Without any thunder it goes the same way: at 9 minutes the title is back to "Storm with rain", because the answer is over 3 minutes old, and at 12 minutes nothing is left. It needs the page to go without a new answer from before the storm is due until after it. A new answer usually sets things right.

**Smallest fix:** One line in lookAtStorms (src/hooks/use-overhead.ts): wet: [...wet.filter((at) => !coming.some((s) => s.at === at && !s.storm?.echo)), ...the echoes of this look]. Tried: at 12 and 20 minutes the note about the storm is there in both cases. The branch's own test, that rain or snow alone is not remembered as a storm, still passes.

## 5. With large text, Radar's phone sheet still says "Storm in 14 min" for rain or snow

real: True; alsoLiveNow: False

SMALL: two words for one thing on one screen, and it errs on the safe side. Reproduced by drawing it with two echo storms and large text: the top says "Rain or snow near you about 9:09 PM CST", the sheet below "Storm in 14 min". I also got "Storm within the hour, maybe soon", "Storm within the hour" and "Storm here now". With very large text the section's name for a screen reader is "Storm on its way" while its text says "Rain or snow". The line in the sheet is about the second storm: the one that leads the page is left out there, so it takes two. The live version says "storm" in all these places, so the mismatch is new.

**Smallest fix:** In firstStorm (src/components/radar/radar-phone.tsx), for an arriving storm with echo, use words that already exist in English and Spanish: "Rain or snow near you within the hour, maybe soon", "Rain or snow near you within the hour", else "Rain or snow near you". For a storm up to 15 minutes off this drops the minutes. To keep them use "Rain or snow near you about {time}", which also exists. In src/components/opening/brief-lead.tsx the label becomes storm.storm?.echo ? storm.title : t("Storm on its way"). Tried with a first version of the sheet's words: sheet and label then match. The final words passed the existing tests and the type check but weren't drawn.

## 6. The place's own forecast of thunderstorms for this hour doesn't bring the word back

real: True; alsoLiveNow: False

SMALL, and more a choice than a fault. Reproduced with the forecast's real shape (hourly.time in seconds, hourly.code): current code 61 and hours 95, 95, 96 leave the title at "Rain or snow near you about 2:10 PM CST". So the page can show thunderstorms in the hours and rain or snow in the title.
But a forecast isn't something seen, while the echo needs three things that are known: no flash within 20 miles, liquid under 5 and under 50 °F. The research lost none of 100 real ones on the page without this (6 of 100 below 50 °F, of only 15). The notification comes either way. Since "the more dangerous word never gives way", taking it along is right, but it is no reason to hold the branch. I didn't count how often a forecast has thunder below 50 °F.

**Smallest fix:** In src/hooks/use-opening.ts give echo only if no hour of forecast.data.hourly around the arrival (that hour and the one before and after) has a code of 95 or more. About 3 lines. Tried: the title becomes "Storm with rain near you about 2:10 PM CST".

## 7. When NOAA is slow, one answer can take 11 seconds, and every answer waits again

real: True; alsoLiveNow: True

SMALL TO MEDIUM: nothing wrong is said, but it hits on storm days. Measured with the real GET: 10.8 s with warnings and lightning after 2.9 s each and the temperature hanging. With lightning hanging altogether it is 8.4 s, because the temperature isn't asked then. So the reviewer's 11.4 s is about right, but for slow lightning, not hanging lightning. It takes a low echo overhead and a low storm on its way at once. By reading, the live version's worst is about 8.5 s. Phones and pages give up at 15 s, so answers still arrive.
The second half is already live: while the hourly file hangs, every answer waits the full time although an older usable one is there (three in a row took 2.5 s each), and with a 404 twenty answers made twenty requests. The branch makes it matter more, since any low storm on its way now asks. Storm times and the storm list do share one group of 48 connections in vps/setup.sh. I did not test with many people at once.

**Smallest fix:** In route.ts ask temperature and lightning together in howSure (Promise.all), and start onlyEchoes beside the storms, not after them. In src/lib/server/freezing-level.ts wait only if there is no usable older run, and when the newest run fails while an older one is there, set failedAt so nobody asks again for 5 minutes. About 12 lines. Tried: 10.8 s becomes 5.8 s, waiting with an older run 0.0 s, and twenty answers make 1 request.

## 8. A temperature up to 4 hours old may still silence a storm

real: True; alsoLiveNow: False

MEDIUM in the evening, but only when NOAA's hourly files stop coming. Reproduced with a real file: the same value is given at 150, 180, 235 and 240 minutes after the run began, and nothing at 241. In normal running it is at most about 2 hours old.
How much that matters, by today's real files: of the places that had 50 to 56 °F at 0 UTC, 54 of 100 were under 50 °F four hours later. From 1 to 4 UTC it was 44 of 100. During the day it was only 5 to 7 of 100. Under 50 °F nothing may be held back, because there the research lost 22 of 100 real storms. So in an evening outage a stale value would silence storms that must be told. On the live version no temperature is used, so this is new.

**Smallest fix:** Give the temperature its own limit in valueAt (src/lib/server/freezing-level.ts): const most = of === "warm" ? 2.5 * HOUR : OLD_MS, and return null past it. Tried: a value at 150 minutes, null from 180 on (nothing between was tried), and null means the storm is told. The freezing height keeps its 4 hours. A normal hour never reaches 2.5 hours, so it costs nothing.

## 9. Storms with weak rotation are called rain or snow too: say so or leave them out

real: True; alsoLiveNow: True

SMALL: the comment promises more than the code does. Confirmed: rotation counts from rank 5 on, in the app and in the research (judge.py uses rank 5 as well), so the counts hold. CXX-S4 (rank 4) and ENX-Z9 (rank 3) were in the live list with liquid 2. The Radar list can call such a storm "Hail or weak rotation" while the title says "Rain or snow". The live version has the same limit and the same sentence in its comment for a storm overhead.
I would not leave them out. At 22:03 UTC today 10 of the 14 storms marked quiet or rain and snow had a weak rank, most of them close to their radar. In the archive windows it was 45 of 190 low storms, and 18 of the 52 lowest. Leaving them out would undo a quarter to two thirds of what the branch is for, without any count that says it helps.

**Smallest fix:** Keep the limit. In src/lib/storm-word.ts (both comments) and in the research note write "rotation of rank 5 and more, or a tornado signature" instead of "rotation". No code change. If somebody wants the weak ranks out, count it first on the research days. I didn't, because those days aren't on this machine.

FOR ALL NINE: the changes for 1 to 8 were tried together. 149 test files ran, 1,488 of 1,489 tests passed; the one that failed only needed a liquid and hail numbers in its made-up storm and passes with them. tsc and eslint had nothing to say about the changed files. The changes lie in /tmp/claude-0/s/321482972071/scratchpad/wordread/fixes-tried.diff (against bd28fe578); my worktree is removed, no branch changed, nothing pushed. My advice: 1, 3, 4 and 8 before it goes live, and 2, 5 and 7 with them, since they are small.

NOT CHECKED: the full test suite, a build, a browser or a phone, the Android check (its code was only read), many people at once, real lightning (there was none near these storms), Spanish on screen, and the research numbers themselves. The new tests for these cases still have to be written into the branch: mine were throwaway ones.
