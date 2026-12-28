# Quieter storm notifications (storm-word-2), read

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
