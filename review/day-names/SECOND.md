# Second look at day-names e7648ced, Dec 25, 08:29 UTC

# Reader 1: READY

## Earlier findings
- **yes**: 1. A day at 61 °F was still called "Snow" once each hour left was under 20%: Reran the reader's program on e7648ced. Same hours now give "Today: Rain", "39% chance of rain", icon 61, briefing "Light rain", next day "Rain 27%".
- **yes**: 2. Weather Service stand-in: notification, widget and Android said "Snow" while the page said rain: Reran it: page code 63, notification "Rain ... 95% chance of rain", widget 63, stored forecast 63. Canada and Google now go through withDayChances too; that part I only read.
- **yes**: 3. With four changes and ice, nine hours of snow disappeared from the words: Same hours now read "Rain and snow, freezing rain from 2 PM" on the page and in the briefing. The chance line says "rain, snow or freezing rain".
- **yes**: 4. "99% chance of freezing rain" when the 99% belonged to rain: The title's chance line and the briefing now say "99% chance of rain or freezing rain" or "snow or freezing rain". The heading above the page can still say it too early; see my third finding.
- **yes**: 5. Android's briefing told what was already over: 3,007 stored days read up to 6 hours later by the real Java classes: 0 differences from the TypeScript words, 0 errors, 0 widget differences.
- **no**: 6. Heading "Rain now, over by 7 PM" although it turns to snow at 4 PM: The program prints the same heading; nothing in the heading code changed. The day's words below are now right ("Rain, then snow from 4 PM"). The live version does the same. See my first finding.
- **yes**: 7. Android's own forecast went back to "Snow" once the snow was over: Run with the Java classes on their own hours: the day becomes "Overcast" (code 3) once nothing is left. Only after 11 PM, when the request has no hour left, does the day's own code come back.
- **no**: 8. On clock-change days the page and the briefing name different hours: Reran on Nov 1, 2026 and Mar 14, 2027: loaded before the change, the briefing is still one hour off. Loaded after the change, both are right. See my findings.
- **yes**: 9. The Blend's thunder was missing from tomorrow's title: Same hours now give "Rain, then snow from 2 PM, thunderstorms possible".

## New
### [hurts] The heading says "Rain now, over by 7 PM" and leaves out the freezing rain from 4 PM (not new; earlier finding 6)
Dec 25, 6:12 AM: rain (63, 90%) until 4 PM, freezing rain (66, 90%) until 7 PM, then dry. Heading: "Rain now, over by 7 PM. Down to 29° by 5 PM." True: the rain turns to ice at 4 PM. With heavy snow from 4 PM to 11 PM it says "Rain now, over by 11 PM". The day's icon and tapped words are right: "Today: Rain, then freezing rain from 4 PM".

Where: quietHeading / dryAgain in src/lib/weather/sentences.ts

Sure: Sure: ran it on both versions, and the heading is the same word for word. So this change doesn't make it worse, and I don't hold it back for this.

Cure: If a danger or another kind follows before it gets dry, name that instead of the end: "Rain now, freezing rain from 4 PM". dayCourse already knows the runs.

### [annoys] In a closed notification the ice can fall off the end of the line
Rain until noon, snow until 4 PM, then freezing rain. The live briefing began "Freezing rain. High ...". The new one is "Rain, then snow from 12 PM, then freezing rain from 4 PM." In about 250 px that shows only "Rain, then snow from 12 PM, then fre". In Spanish: "Lluvia, luego nieve desde las 12 p. m.," with no word of ice. On 2,400 made-up days (far more ice than in real life), the ice began after the 42nd character on 27 of 537 ice days in English and 91 of 537 in Spanish. On nearly all of those the live version named it first. Opened, the notification says everything.

Where: briefingText in src/lib/alerting/extras.ts, BriefingText.java; shown by Notifier.java (setContentText plus BigTextStyle)

Sure: Sure of the words and counts. The width is an estimate (Inter 14 px, 250 px), not seen on a phone.

Cure: In the notification only: with three or more parts, put the danger first, for example "Freezing rain from 4 PM. Rain, then snow from 12 PM."

### [annoys] Heading and next-rain line give the danger the time of the first rain (not new, but the words below now contradict it)
Dec 25, 6:12 AM: dry, rain from 9 AM, freezing rain from 3 PM to 8 PM. Heading and next-rain line: "99% chance of freezing rain from about 9 AM". The tapped day: "Today: Rain, then freezing rain from 3 PM". The second is true. Thunder does the same: "99% chance of thunderstorms from about 9 AM" against "thunderstorms from 3 PM".

Where: nextRain / dayKind in src/lib/weather/sentences.ts

Sure: Sure: ran it on both versions. The live version says the same in the heading, but its day title gave no time, so nobody saw two different ones. It tells too much, not too little.

Cure: Take kind and time from the same run: "99% chance of rain from about 9 AM, freezing rain from 3 PM".

### [small] Google's "rain and snow" is now 68 in the web code but still 67 in Android's
Only people who use Google with their own key. For RAIN_AND_SNOW the page now says "Rain and snow" (68). The Android widget's own fetch still makes it 67, "Heavy freezing rain" in the app's names, so it draws the ice icon. The other way round, an installed app from before this change doesn't know 68: with a stored day of 68 its widget falls back to a plain cloud and its briefing says "Mixed conditions".

Where: WeatherWidgetData.java line 447 (googleCode) against src/lib/google-weather.ts line 23

Sure: Sure: ran both functions, and the briefing in the old and new Java. The old widget's cloud I only read.

Cure: Return 68 in googleCode too, and release the Android app with the web version or soon after.

### [small] On clock-change days the briefing is one hour off (earlier finding 8)
Nov 1, 2026, loaded 12:06 AM, freezing rain from 7 AM standard time: page "from 7 AM", briefing and Android "from 8 AM". Mar 14, 2027, loaded 12:06 AM: page "from 7 AM", briefing "from 6 AM". Loaded after the change, both are right.

Where: clock(cfg, ms, off) in src/lib/alerting/extras.ts; stored forecast and Java use the same single offset

Sure: Sure: ran it in English and Spanish, TypeScript and Java. It needs a forecast loaded before 2 AM on two nights a year.

Cure: Use the place's time zone for each hour, as the page does with atHour, or store each run's own offset.

### [small] After midnight Android can call a dry day "Freezing rain" (not new)
A stored forecast read after midnight, where the only ice falls in the hour ending at midnight. That hour belongs to the day before, but the new day keeps the code 56/66/67. Android says "Freezing rain", the page "Light rain". 34 of 2,400 made-up days, all after midnight. For everything before midnight the TypeScript and Java words were the same.

Where: withDayCodes in src/lib/day-code.ts (keeps a later day's danger code)

Sure: Sure it happens with my made-up days; I don't know how often Open-Meteo sends such a day code. The live version keeps it too, and it tells too much.

Cure: Drop a danger code when the day has hours of its own and none of them carries it.

### [small] Preparing Android's stored forecast takes about 20 times longer
storedForecast on ten days of made-up hours: 8.5 ms instead of 0.46 ms here, and 28 ms instead of 1.4 ms without the compiler (node --jitless). It runs in the Android app whenever a forecast, climate table, discussion or list of local warnings arrives, and in the background check. A slow phone could drop a few frames then.

Where: storedForecast / nameAt in src/lib/stored-forecast.ts (withDayChances for every hour)

Sure: Sure of the numbers on this computer; not measured on a phone.

Cure: Compute only the one day each hour needs, or keep the result while the forecast is the same.

## Not looked at
- Nothing was seen in a browser, on a phone or as a widget picture. By font width, the longest day title (120 characters, Spanish) should wrap to about 3 lines at 360 px; widgets show only the short word or icon for the code.
- AlertsWorker and WeatherWidgetData only read, not run (they need Android). The new Open-Meteo addresses use valid field names and the default units (mm, cm) the code expects, but I did not call the service. By reading, missing amounts or snowfall count as zero, and a refused request fails as before.
- Old and new stored forecasts were read by the old and new Java classes, 1,800 days each way: no crash, no empty text, no missing code or widget day. With the new web version and an old installed app, Spanish briefings can say only "probabilidad de lluvia" for a snow or ice day (116 of 900) until the app is updated; I did not count that as a finding.
- The builder's counts for light snow left unsaid (18 of 458 days, 2 worse than before) not recounted. In my 1,800 days, snow left the title only when its hours were over, few or unlikely.
- The builder's second point (much snow with light freezing drizzle) checked only by reading the rule, and by my runs, where the title and chance line always agreed on ice.
- Google's new chance for today (largest hour still to come) and the Canada path only read, not run with real answers.
- No real forecasts: all days were made up and have far more ice and thunder than real ones, so my shares don't say how often people will meet something.
- Whole test suite, type check and build not run. I ran the Android Java tests (74 passed) and the day-course, stored-forecast and background-runner tests (50 passed).
- The danger reader's findings, the air-quality text, the desktop tray and the community parts not checked.
# Reader 2: READY

## Earlier findings
- **yes**: [hurts] Today's thunder disappears when it comes in the next three hours (US mix): I reran the same case at 1:18 PM. The hours are now 63, 95, 95, 63, the icon is Thunderstorm, and page and notification say 'Rain, then thunderstorms from 2 PM'. In 3,000 more mixed days with rain by the quarter hour, no thunder, ice or heavy snow that stands in the hours was missing from the words.
- **yes**: [hurts] Freezing rain gives way to thunder (US mix): All three cases rerun. Icon and row are 'Freezing rain'. The title reads 'Rain, then freezing rain from 6 AM, then thunderstorms from 4 PM', the chance reads 'rain or freezing rain', and the next-rain line names freezing rain.
- **yes**: [hurts] Android's own forecast calls drizzle and then heavy snow 'Drizzle': I compiled the real StoredForecast and BriefingText and ran them. 9 h of drizzle then 6 h of heavy snow gives code 75, 'Rain, then heavy snow from 9 AM'. 11 h of light rain then 8 h of heavy snow gives 'Rain, then heavy snow from 11 AM'. AlertsWorker and WeatherWidgetData I only read; they now ask for amounts and pass them on.
- **yes**: [hurts] More than three changes: only the first danger is named: All cases rerun: 'Freezing rain and rain, heavy snow from 11 AM', 'Rain, freezing rain from 7 AM, heavy snow from 11 AM', 'Snow and rain, thunderstorms from 7 AM, freezing rain from 8 AM'. In about 11,100 made-up days whose hours were all known, no freezing rain, thunder or heavy snow was missing from the words. A second spell of the same danger isn't told with its own time until the first is over.
- **yes**: [hurts] Six inches of snow or a blizzard in the evening: icon and widgets show rain: The Weather Service blizzard and the three days of the US mix now have the icon 'Heavy snow' and say 'Rain, then heavy snow from 4 PM'. With one or two hours of heavy snow and under 5 cm the icon stays rain, but the words name it.
- **partly**: [annoys] One hour of light freezing drizzle renames a day of heavy snow: Cured for days with much snow: 'Heavy snow, then freezing rain from 9 PM'. An ordinary day of rain is still renamed by one hour of freezing drizzle at 3% outside the US mix (see findings).
- **partly**: [annoys] Google: its day is overruled by another model's hours, and 'rain and snow' becomes freezing rain: Google's HEAVY_SNOW for day 4 stays, and no freezing rain is invented any more. New: one hour of RAIN_AND_SNOW at 15% names a whole day of rain 'Rain and snow'. And thunder that Google has only in today's own forecast, not in its hours, is dropped (see findings).
- **yes**: [annoys] Canada: a day with rain and snow mixed is called a dash with a cloud: Rerun with the repository's Toronto page: 'Today: Rain and snow', with an icon of its own and '90% chance of rain or snow'.
- **yes**: [annoys] Android's briefing tells what is over as if it were to come: Rerun through the real Java classes: at 5 AM and 7 AM it says 'Overcast'. On 3,904 stored briefings read at once and three hours later, Android and the page named the same dangers but for two. In both the page still said freezing rain after it was over, and Android was right.
- **yes**: [small] Thunder is given the hour at which the rain begins: 'Snow, then rain from 8 AM, then thunderstorms from 8 PM'. None of the 471 times told for thunder and 366 for ice in 2,400 days was wrong. Heavy snow now has this same fault (see findings).
- **no**: [small] After the ice the day no longer says there was any, though it is still at freezing: Unchanged: ice until 7 AM, then drizzle at 30 to 32 F, and at 7:24 AM it's 'Today: Drizzle'. That was put to you as a decision, not a fault. I'd still like one line such as 'Roads may still be icy'.
- **yes**: [small] A day whose hours end at noon is named from the morning alone: Rerun: day 7 keeps its own 'Heavy snow'. But the cure drops all hours as soon as one is unknown, and in the US mix that can lose ice (see findings).

## New
### [annoys] Heavy snow is given the hour at which the light snow begins, up to 16 hours too early
US mix, read at 6:12 AM: rain 4 to 9 AM, light snow (0.2 cm an hour) 9 AM to 6 PM, heavy snow (3 cm an hour) 6 to 11 PM. Page and notification say 'Rain, then heavy snow from 9 AM'. True: heavy snow from 6 PM. From 9 AM on it says 'Heavy snow' without a time. Somebody who sees only flurries all day takes it as harmless and drives at six. The time was more than an hour too early on 191 of 998 made-up days where one was told, never too late. The old version said 'Snow' with the heavy snow icon and no time.

Where: src/lib/day-course.ts, last line: `heavy` is set when any hour of the run is heavy, but `at` stays the run's first hour. dayWords in src/lib/weather/day-rain.ts puts the two together. The same in Android's StoredForecast.course and BriefingText.

Sure: Proven with the real functions on the page and in the briefing, with and without the Blend, Weather Service, Canada and Google. Light snow before heavy snow is how most storms go, so people will meet it. It errs on the early side, so I don't hold the release for it, but I'd cure it first.

Cure: Keep the first heavy hour in the run and say that: 'Rain, then snow from 9 AM, heavy from 6 PM'. Or begin a new run at the first heavy hour. Add this day as a test, and do the same in Java.

### [annoys] Builder's point 1: fine for one hour of light snow, not when many single hours add up to 2 inches
Tomorrow 3 AM to 6 PM, just above freezing: rain and snow in turn hour by hour, seven hours of snow at 30 to 46%, 0.7 cm each, together 4.9 cm. New: icon 'Rain', 'Saturday: Rain. 93% chance of rain.' Old: 'Snow. 93% chance of snow.' Snow is only in the hours and in 'Next rain or snow tomorrow'. In the US mix the row for tomorrow should also have its line with the inches; I didn't run that line.

Where: src/lib/day-course.ts, the filter behind `real`: each run is judged by itself (`hours.length > 1 || chance >= LIKELY`), so seven single hours are dropped one by one. The same in StoredForecast.course.

Sure: Proven in the US mix, without it, and elsewhere in the world. How often: on 5,336 of my made-up days with snow left, 240 left it out, only 14 of them two hours or more. On days made to be marginal (every hour rain or snow by chance, all under 50%) 291 of 1,989 left out three hours or more. My opinion: a single hour under 50% may go unsaid. Its worst case is 1.5 cm at 48% around 8 AM on a rainy day, which reads 'Rain'. Several hours may not.

Cure: Count all hours of that kind in the day together: name snow when there are two or more of them, or their amounts reach about 1 cm. The one unlikely hour stays out.

### [annoys] US mix: if one hour left has no weather code, freezing rain is gone from the day's icon and words
6:12 AM: rain 5 to 10 AM, freezing rain 10 AM to 4 PM at 90%, and the hour from 10 to 11 PM has no code. Old: 'Today: Freezing rain. 99% chance of freezing rain.' New: icon 'Rain', 'Today: Rain. 99% chance of rain', and the notification 'Rain'. With every hour known, the new version says 'Rain, then freezing rain from 10 AM'. Only the hours still show the ice (and the next-rain line where it's shown).

Where: src/lib/day-code.ts wetHours gives back nothing when `left.some((i) => code[i] == null)`. The day then keeps the Blend's own code, put there by src/lib/us-mix.ts (`daily.code[k] = nbm.daily.code...`), and the Blend has no freezing rain. The old end of mixUs looked for ice in the known hours.

Sure: Proven for these functions: 32 of my days with unknown hours lost the ice, all in the US mix, none without unknown hours. It needs an hour without a code in both the best match and the Blend. In 24 real saved Open-Meteo answers (6,336 hours) there wasn't one, so I think it's very rare and don't hold the release for it. But a danger is lost completely, and the cure is small.

Cure: An unknown hour may only stop the ordinary name: ice or thunder in the known hours leads all the same, and the words name it with its time. The mix with one unknown hour belongs in day-danger.test.ts.

### [annoys] Outside the US mix, one hour of freezing drizzle at 3% names a whole day of rain
Elsewhere in the world, tomorrow: one hour of code 56 at 3% at 6 AM, then 14 hours of rain at 92%, high 45 F. New: icon and row 'Freezing drizzle', 'Freezing rain, then rain from 7 AM', 'Next freezing rain tomorrow'. Old: 'Rain'. That's the kind of wrong word this change was made against.

Where: src/lib/day-code.ts mainOf: the least chance of 10% for ice only counts when there is much snow.

Sure: Proven. On about 11,000 made-up days, 80 were newly called after ice under 20% while something else had 50% or more: 42 Canada, 22 US without the Blend, 16 elsewhere, none in the US mix or from the Weather Service. Told too much, not too little. Otherwise I found no invented danger: in 12,000 days no ice or thunder that the hours don't have, and heavy snow only on days whose own hours had it, each under 20%.

Cure: Ask for at least 10% (better 20%, as in the mix) before ice names the day, in every source. The words may keep it.

### [annoys] Google as source: thunder for today that only the day's forecast has is dropped
7:24 AM: Google's today says THUNDERSTORM at 60%, its hours from 3 to 6 PM only RAIN_SHOWERS at 60%. Old: 'Today: Thunderstorm', thunderstorm icon, notification 'Thunderstorm'. New: 'Today: Showers', and thunder is said nowhere. The same day seen the evening before still says 'Thunderstorm', so it vanishes at midnight.

Where: src/lib/day-code.ts withDayCodes: `danger(was) && f.daily.time[k]! * 1000 > now` keeps it for later days only.

Sure: Proven with the real applyGoogle. Only people with a Google key of their own. I don't know how often Google's day and hours disagree like this. For Open-Meteo and the Weather Service a day's code comes from its hours, so it can't happen there.

Cure: For today too, keep the day's thunder or ice when none of the day's hours has it, the past ones included, and say 'thunderstorms possible' as for later days.

### [small] Google and Canada: one hour of rain mixed with snow names the whole day 'Rain and snow'
Google, today: 12 hours of rain at 90%, high 61 F, one hour RAIN_AND_SNOW at 15%. New: 'Today: Rain and snow. 90% chance of rain or snow.' Old: 'Rain'. Canada: 10 hours of heavy rain at 95% and one mixed hour at 30% is 'Rain and snow'; the heavy rain isn't said.

Where: src/lib/day-code.ts codeOf takes the highest code of its kind, and 68 counts as rain above 61 to 65.

Sure: Proven with applyGoogle and the repository's Toronto page.

Cure: Let 68 name the day only when it's the most of the rain hours; otherwise the highest real rain code.

### [small] Builder's point 2: acceptable, but not when the freezing drizzle is far longer and likelier than the snow
US mix, tomorrow: 14 hours of light freezing drizzle at 95%, then 3 hours of heavy snow at 22%. Icon, row and widget: 'Heavy snow'. Old: 'Freezing drizzle'. The words are right: 'Freezing rain, then heavy snow from 6 PM'. Whoever sees only the widget prepares for snow that probably won't come and hears nothing of ice that nearly surely will.

Where: src/lib/day-code.ts mainOf: `much` doesn't look at the snow's chance, and code 56 never leads beside it.

Sure: Proven. On about 11,000 made-up days it was so on 7, one of them in the US mix; on the other six the old icon was heavy snow as well. In ordinary cases (12 hours of heavy snow, one of freezing drizzle) I find his choice right: both are severe winter icons and the words have both with their times.

Cure: Let 56 lead when its hours times their chances outweigh the snow's, or count for `much` only snow hours at 50% or more.

### [small] With a forecast some hours old, freezing drizzle comes back once everything is over
Elsewhere in the world, loaded at 4:30 AM: freezing drizzle 5 to 6 AM, rain to noon, then dry at 46 F. At 9 AM it's rightly 'Rain'. At 2 PM the page says 'Today: Freezing drizzle. No freezing rain expected.' Old: 'Overcast. No rain expected.'

Where: src/lib/day-code.ts withDayCodes: with nothing left it gives back `was`, which is now the name the morning's hours gave (56), and ice is never turned into sky.

Sure: Proven. Only outside the 48 states or with another source, and only when the page couldn't load a newer forecast in between; a fresh one says 'Overcast'.

Cure: For today, when all hours left are known and none is wet, take the sky's code.

## Not looked at
- The pages in a browser and the widgets on a phone: I read the functions' words, codes and icon names, no pictures.
- AlertsWorker and WeatherWidgetData as running code: only read. StoredForecast and BriefingText I compiled and ran, in English only.
- Spanish wording, the 24-hour clock and days with a clock change.
- Whether the snow line under tomorrow's row (US mix, in inches) is there on the days above: I only read that it exists.
- Real days with ice. I compared old and new on 24 saved real Open-Meteo answers of December 23 and 24 (440 days, 28 different names, nothing dangerous lost), but none had freezing rain in it. For the Weather Service, Canada and Google all hours were made up. No weather service was asked.
- Our own forecast (forecast-server) as a source: read only.
- The builder's point 3 (Google's chance for today) as a question of its own, the moved air quality texts, and the other reader's findings.
- The repository's tests: not run, so as not to write into the folder. My programs are in /tmp/claude-0/s/321482972071/scratchpad/kind-readers/danger2 (gen.mjs and big.mjs make the days with fixed seeds, c1.mjs to c4.mjs are the single cases).
