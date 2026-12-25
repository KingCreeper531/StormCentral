# Two readers of kind-of-day-main b15e2dde, Dec 25, 07:27 UTC

# NOT YET

## [hurts] When the rest of the day's hours are each under 20%, the day still says "Snow" at 61 °F
- What happens: Willimantic day: rain from midnight to 8 AM, one hour of snow to 9 AM, then overcast at 57 °F with 12% in every hour. At 9:30 AM the page (forecast loaded after 9) says "Today: Snow. 39% chance of snow in the rest of the day", with the snow icon and a high of 59 to 61 °F. The briefing says "Snow. High 61°, low 29°. 39% chance of snow." The heading beside it says "39% chance of rain today". In truth the snow is over and none is left in any hour. The same happens a day ahead: ten hours of rain at 18%, one of snow at 18%, high 61 °F gives "Saturday: Snow. 27% chance of snow". This is the complaint of tonight, still there, and hours of 10 to 19% behind a front are common.
- Where: src/lib/day-code.ts withDayCodes (`own == null` keeps `was`), fed by src/lib/day-chance.ts skyWhereUnlikely, which has already turned hours under 20% into sky, so wetHours finds none. src/lib/us-mix.ts line 373 puts the Blend's highest-hour code in as `was`.
- How sure: Certain. Run through withDayChances and through mixUs (the path of the 48 states), then dayDetail, briefingText and nextRain. The version before (c9e4ad0c) gives the same words, so it isn't new, it just isn't cured.
- Cure: When no hour left has a wet code but the day's chance is worth a word, don't keep the highest-hour code. Take the name from the hours' codes as they were before the sky replaced them (only those still to come), and without any, name it by the temperature (rain above about 2 °C). Add both days above as tests.

## [hurts] When the Weather Service stands in for Open-Meteo, notification, widget and Android still say "Snow" while the page says "Rain"
- What happens: Rain from midnight to 8 AM at 95%, then one hour of snow at 45%, read at 1:30 AM. The page says "Today: Rain" with the rain icon. The notification says "Snow. High 57°, low 34°. 95% chance of snow." The widget's day has code 73, and what is stored for Android's briefing is code 73, what "snow".
- Where: src/lib/nws-forecast.ts fetchNwsForecast and src/lib/nws-grid.ts line 232 (`most(sky)`) never go through withDayChances. Only daily-mode.tsx line 64 corrects it, for the page. briefingText (extras.ts), widgetSnapshot (engine.ts) and storedForecast take f.daily.code as it came, also in src/native/runner/background.ts fetchSteady.
- How sure: Certain for these functions: run with the real fetchNwsForecast on a made-up grid. It matters only while Open-Meteo doesn't answer or refuses. Our own forecast is fine (forecast-server/place.ts calls withDayChances). Google and Environment Canada's daily codes also skip it; I read that but didn't run it.
- Cure: Return withDayChances(f, null, now) from fetchNwsForecast (and where Google's and Canada's forecasts are made), or let briefingText, widgetSnapshot and storedForecast use dayCourse(...).code where there is one.

## [hurts] With four changes and ice among them, hours of snow aren't mentioned at all
- What happens: Rain midnight to 3 AM, snow 3 AM to noon (9 hours), rain to 2 PM, freezing rain 2 to 4 PM. The page says "Today: Rain, freezing rain from 2 PM. 99% chance of freezing rain in the rest of the day." The briefing says "Rain, freezing rain from 2 PM. High 42°, low 28°. 99% chance of freezing rain, most likely around 3 AM." The heading is "Rain now." Nobody is told of nine hours of snow. The briefing also contradicts itself: freezing rain from 2 PM, likeliest at 3 AM. Same with rain 4 h, snow 8 h, ice 1 h, rain 3 h: "Rain, freezing rain from noon". That is an ordinary New England coastal storm.
- Where: src/lib/weather/day-rain.ts dayWords, the branch `runs.length > MOST_RUNS`: it names only the first run and the danger. The same in BriefingText.java course().
- How sure: Certain, run plain and through mixUs. Before the commit the mixed forecast said only "Freezing rain", so the snow was missing there too. Without the Blend it used to say "Snow", so there it's a step back. The new sentence reads like the whole story.
- Cure: Always name what falls longest: "Rain and snow, freezing rain from 2 PM" (every kind once, the danger with its time). Do it in both languages and in Java.

## [hurts] "99% chance of freezing rain" when it's the rain that is 99% and the ice one hour at 25%
- What happens: Rain from noon to 8 PM at 90%, one hour of freezing rain at 25% from 8 PM, read at 6:12 AM. Under "Today: Rain, then freezing rain from 8 PM" the page says "99% chance of freezing rain in the rest of the day", while its heading and next-rain line say "99% chance of rain from about noon". The notification says "Rain, then freezing rain from 8 PM. … 99% chance of freezing rain, most likely around 12 PM", when it's 41 °F and plain rain. The other way round: 15 hours of snow with one of ice says "99% chance of freezing rain, most likely around 12 AM".
- Where: src/lib/weather/day-rain.ts dayFalls: `both` leaves out freezing rain, so a day with any ice hour is "freezing rain" altogether. It feeds dayDetail, briefingText, storedForecast `what` and Android's briefing.
- How sure: Certain, run. The figure was wrong before too, but now the title in front of it contradicts it.
- Cure: Where the day has other kinds besides ice, say the chance for what it belongs to: "99% chance of rain or freezing rain" ("snow or freezing rain"), and the ice with its own hours' chance if anything. The "most likely around" hour then fits as well.

## [annoys] Android's briefing tells of rain and snow that are already over
- What happens: Stored at 2:10 AM: rain to 5 AM, snow to 7 AM. Read for the briefing at 7:05 AM, all over. The page says "Overcast. … No rain expected." Android says "Rain, then snow from 5 AM. High 61°, low 29°. Little chance of rain or snow." With 12% in each later hour the page says "Rain. … 43% chance of rain" and Android says "Rain, then snow from 5 AM. … 43% chance of rain or snow". The widget's icon for today also stays rain. It takes a forecast stored before both had passed, as on a phone that dozed through the night.
- Where: src/lib/stored-forecast.ts leftOfDay: `if (!course …) return {}` writes nothing once no wet hour is left, so StoredForecast.briefing falls back to the whole day's `runs` and `what`. BriefingText.of prints the runs even after t.code was changed to a dry one.
- How sure: Certain, run through the real Java classes. New with this commit: before, the first sentence was "Overcast". Out of 3,000 random days stored and read up to 6 hours later it was the only difference in the name (apart from "Thunderstorm" and "Thunderstorms").
- Cure: In StoredForecast.briefing drop `runs` whose hours are over, and in BriefingText use them only when t.code is 51 or more, as dayWords does. Or let leftOfDay store that nothing is left (dry code, no runs), which also puts the widget's icon right.

## [annoys] The heading says "Rain now, over by 7 PM" when it turns to snow at 4 PM
- What happens: Raining at 6:12 AM, rain until 4 PM, snow from 4 to 7 PM. The heading says "Rain now, over by 7 PM." Right below, the title says "Today: Rain, then snow from 4 PM". Who reads only the heading expects three more hours of rain and no snow.
- Where: src/lib/weather/sentences.ts quietHeading and dryAgain: the end is that of anything wet, the name is that of now.
- How sure: Certain, run. The heading isn't changed by this commit. Before, the title said only "Snow".
- Cure: When dayCourse has another kind before that end, say "Rain now, snow from 4 PM", or leave out "over by".

## [small] Android's own forecast goes from "Rain" back to "Snow" once all of it is over
- What happens: Without a stored forecast: rain 1 to 8 AM, one hour of snow, high 61 °F. Asked at midnight, today's code is 63 (rain). Asked at 10:30 AM, with only dry hours left, it is 73 again: snow icon on the widget, "snow" in the briefing's words.
- Where: StoredForecast.dayCode returns `own` (the day's highest hour) when no hour left is wet. Used by AlertsWorker.codeAhead and WeatherWidgetData.codeToday.
- How sure: Certain for dayCode, which I ran. The two callers use Android's classes, so I only read them. It needs a phone with nothing stored in the last 6 hours.
- Cure: If hours are known and none is wet, return the highest of their dry codes, and `own` only when no hour is known.

## [small] On the two days the clocks change, page and briefing name different hours
- What happens: Nov 1, forecast loaded at 12:30 AM, snow begins at 9 AM. The page says "Rain, then snow from 9 AM", the briefing "Rain, then snow from 10 AM". On Mar 14 the page says 9 AM and the briefing 8 AM. Loaded after the change, both say 9 AM.
- Where: src/lib/alerting/extras.ts briefingText (`clock(cfg, ms, off)` with one offset for the day). StoredForecast.briefing (clockHour) works out its hours the same way from utcOffsetSeconds.
- How sure: Certain for the page and for briefingText, run. Java I read. The "most likely around" hour had this before. Rare, because a 7 AM briefing normally has a forecast loaded after 2 AM.
- Cure: Store the clock hour of each run (worked out with the place's zone where there is one), or leave it as it is, knowingly.

## [small] Tomorrow with the Blend's thunder: thunderstorm icon, but the title says "Rain, then snow"
- What happens: Tomorrow the Blend's day code is 95, but no hour has thunder: rain 6 AM to 2 PM, then snow. The ten days show the thunderstorm icon and the next-rain line says "Next chance of thunderstorms tomorrow, 98%". The tapped day says "Saturday: Rain, then snow from 2 PM. 98% chance of rain or snow", without thunder.
- Where: src/lib/day-code.ts withDayCodes keeps `was` for a later day's thunder or ice. dayDetail passes dayCourse's runs, which don't know of it, to dayWords.
- How sure: Certain, run through mixUs. How often thunder and snow fall on one day like that: seldom.
- Cure: In dayWords, when the code is thunder or ice and none of the runs is, use the plain name of the code.

Checked:
- Words for one to four changes in English and Spanish, 12 and 24 hours, on the page and in the briefing: "Rain, then snow from 8 AM", "Lluvia, luego nieve desde las 8 a. m.", "desde la 1 p. m.", "from noon" (the briefing says 12 PM, as it always has), "from 13:00". The Spanish is right and never ends in two dots. Midnight can't come up as the time of a change, because the day ends there.
- The time is the beginning of the hour in which it starts, also with dry hours in between and in the day's last hour.
- Today's name changes on time: until 8 AM "Rain, then snow from 8 AM", after it "Snow", on the page and in Android from the same stored forecast. When all is over and the hours are truly dry it says "Overcast" (exceptions above).
- Clock changes on Nov 1, 2026 and Mar 14, 2027 in New York: the page is right.
- 3,007 made-up days stored by the TypeScript code and read up to 6 hours later by the real StoredForecast and BriefingText classes, both languages and clocks: same words but for the finding above, the older "Thunderstorm"/"Thunderstorms" and "No rain"/"Little chance".
- 2,000 forecasts stored by the version before and read by the new Java code, and 2,000 new ones read by the old Java code: no error, no empty text, no missing day. A stored forecast is about twice as large as before on very changeable days (5.5 against 2.7 KB).
- scripts/test-android-java.sh: all 72 tests pass.
- Air quality advice: at 0, 50, 51, 100, 101, 150, 151, 200, 201, 300, 301 and 999 the sentence is the same as before the move and has its Spanish. The Air page (air-mode.tsx) was the only place that used the old field; the other .advice in the repository belong to Broadcast mode and the night alarm.
- The commit before (c9e4ad0c), unpacked in my own folder, on the main cases, to tell what is new from what was there.

Not looked at:
- The pages in a browser, on a phone or as a widget: I read the functions' words and codes, no pictures.
- AlertsWorker.java and WeatherWidgetData.java running: they need Android, so I read them and ran only StoredForecast and BriefingText.
- A real forecast of tonight: no request to Open-Meteo or the Weather Service, all hours were made up.
- Forecasts from Google and Environment Canada, and other Open-Meteo models, only read.
- The snow amounts under the ten days, the 15-minute rain heading together with a change to snow, and how the longer titles fit on a narrow phone.
- The whole test suite, the build and the types.

# NOT YET

## [hurts] Today's thunder disappears when it comes in the next three hours (US mix)
- What happens: 1:18 PM. The National Blend has thunder (code 95, 70%) for 2 to 4 PM, with rain before and after. The best match has plain rain (63) with 0.8 mm in every quarter hour. True: thunderstorms within the hour. OLD: icon and day 'Thunderstorm', 'Today: Thunderstorm', briefing 'Thunderstorm. High 73°...'. NEW: 'Rain' in the icon, 'Today: Rain', 'Rain. High 73°. 96% chance of rain'. The word thunder is in none of them. With one more thunder hour at 7 PM the day is a thunderstorm again, so it is lost exactly when it is near.
- Where: src/lib/us-mix.ts, the hourly codes: `if (rainy[i] && isWet(h.code[i] ?? null)) return h.code[i]!` replaces the Blend's 95 with the best match's 63. That was so before, but the removed last lines then gave the day the Blend's own code. Now withDayCodes (src/lib/day-code.ts) takes today from the hours only: `danger(was) && f.daily.time[k]! * 1000 > now` protects later days, not today.
- How sure: Proven: ran old and new mixUs, withDayChances, dayDetail and briefingText on these hours. The hours themselves show 63 in both versions; only the day used to say thunder. I didn't measure how often the two sources disagree like this.
- Cure: In us-mix keep the Blend's thunder: `if (rainy[i] && isWet(h.code[i] ?? null) && !isStorm(code)) return h.code[i]!`. That also corrects the hour's icon. Add a test with minutely15 and thunder in the next two hours.

## [hurts] Freezing rain gives way to thunder: an ice storm with one hour of thunder is called 'Thunderstorm' (US mix)
- What happens: Tomorrow: rain midnight to 6 AM, freezing rain 6 AM to 4 PM (10 hours, 90%), one hour of thunder at 4 PM. OLD: icon and row 'Freezing rain', title 'Freezing rain', '98% chance of freezing rain', next-rain line 'Next freezing rain tomorrow'. NEW: icon and row 'Thunderstorm', title 'Thunderstorms and freezing rain', '98% chance of rain', 'Next thunderstorms tomorrow'. The ten days, the widgets and the next-rain line don't mention ice any more. The same with thunder at 2 AM and nine hours of ice from 5 AM. Worse: snow midnight to 5 AM, rain with thunder 5 to 8, freezing rain 8 AM to noon, snow after: 'Snow, thunderstorms from 5 AM', '98% chance of rain or snow'. Ice is said nowhere.
- Where: src/lib/day-code.ts mainOf: `["storm", "ice"]`, storm first. The old lines at the end of us-mix.ts tested ice first (`if (ice.length && chance >= SLIGHT)`). Also src/lib/weather/day-rain.ts dayFalls: kindAt(95) is 'rain', so the chance line loses the ice too.
- How sure: Proven with the real functions. In my 600 made-up days, freezing rain left the row on 18 of the 150 US mixed days, always because of thunder. In 5 of those it was in no words either. (A sixth had ice at too small a chance, dropped by both versions.)
- Cure: Ice before storm in mainOf, as the mix had it, and the same order in Android's StoredForecast.dayCode. In dayFalls say 'freezing rain' whenever a run is ice, whatever the day's code is.

## [hurts] Android's own forecast calls a day of drizzle and then heavy snow 'Drizzle', and never mentions snow
- What happens: Drizzle 2 to 11 AM (9 hours), heavy snow from 11 AM (6 hours), all at 90%. When the app has stored nothing for 6 hours, the briefing asks for a forecast of its own. OLD: 'Heavy snow. High 37°, low 27°. 95% chance of snow.' NEW: 'Drizzle. High 37°, low 27°. 95% chance of rain.' Also 11 hours of light rain, then 8 hours of heavy snow: 'Light rain ... 95% chance of rain'. The widget's own forecast uses the same count for today's icon. On the page the first case is snow, because the page weighs amounts.
- Where: android StoredForecast.dayCode counts hours by their chances only, without amounts. Used by AlertsWorker.codeAhead (fetchToday) and WeatherWidgetData.codeToday. Neither sets t.runs, so 'then snow from ...' is missing too.
- How sure: Proven: compiled the real StoredForecast and BriefingText, old and new, and ran them on these hours. I read AlertsWorker and WeatherWidgetData but didn't run them.
- Cure: Ask for hourly precipitation too and weigh it as mainOf does. At the least, let heavy snow (75, 86) win over any rain here, and say 'rain or snow' when both are in the hours left.

## [hurts] More than three changes: only the first danger is named, and heavy snow, ice or thunder is left out while the title sounds complete
- What happens: (a) Today: freezing rain 3 to 5 AM, drizzle to 8, freezing rain to 11, then 9 hours of heavy snow (27 cm). NEW: 'Today: Freezing rain and rain', '99% chance of freezing rain'. No word of snow. (b) Tomorrow: rain 2 to 7 AM, freezing rain to 9, rain to 11, 9 hours of heavy snow. NEW: 'Rain, freezing rain from 7 AM'. Outside the US mix OLD said 'Heavy snow', '90% chance of snow'. (c) Snow, freezing rain, thunder, snow: 'Snow, freezing rain from ...', and the thunder that old named is missing.
- Where: src/lib/weather/day-rain.ts dayWords, the branch `runs.length > MOST_RUNS || kinds.length < runs.length`: one danger plus one other kind, the first found. Copied in BriefingText.course on Android.
- How sure: Proven. Of 600 days, 22 lost snow in the words (most of them this way) and 4 lost thunder. In the US mix the old title for (a) and (b) was only 'Freezing rain', so there it isn't a step back, but the new words sound like the whole list.
- Cure: In that branch name every danger that is there (ice, storm) and snow when it is heavy or the most: 'Freezing rain, then snow from 11 AM'. Cheapest: drop the weakest runs until three are left, instead of naming two kinds.

## [hurts] Six inches of snow or a blizzard in the evening: the day's icon and the widgets show rain
- What happens: Weather Service forecast: rain 6 AM to 4 PM (15 mm), blizzard 4 to 11 PM (15 cm, 12 mm of water). OLD: 'Heavy snow' icon. NEW: 'Rain' icon; only a tap says 'Rain, then snow from 4 PM'. US mix, tomorrow: 14 hours of rain at 1.5 mm, then 5 hours of heavy snow (15 cm): icon 'Rain'. 12 hours of heavy rain, then 7 hours of heavy snow (21 cm): 'Heavy rain'. The widget's days have only the icon. The page's briefing says 'Rain, then snow from 8 AM' where old said 'Heavy snow' (9 hours, 27 cm).
- Where: src/lib/day-code.ts mainOf: hours and millimetres count the same for rain and snow. Heavy snow (75, 86) has no weight of its own in the day's code, though day-course.ts gives it one for the words.
- How sure: Proven. 8 hours of drizzle and then 5 of heavy snow does stay 'Heavy snow'. In the US mix the rows for tomorrow and the day after also have a line with the snow's inches. Today, later days, other sources and the widgets don't.
- Cure: Let snow name the day from some amount on, whatever the rain: 5 cm or more, or 3 hours of code 75 or 86, in the hours left. Tonight's case (2 hours, 0.4 cm) stays rain. In dayWords and Android's course say 'heavy snow' when the run has it.

## [annoys] Outside the US mix, one hour of light freezing drizzle renames a day of heavy snow
- What happens: Weather Service forecast: heavy snow 5 AM to 9 PM (35 cm), light freezing drizzle 9 to 10 PM. OLD: 'Heavy snow', '95% chance of snow'. NEW: row and icon 'Freezing drizzle', '95% chance of freezing rain' (the 95% is the snow's). Elsewhere in the world an hour at 3% is enough: 14 hours of heavy snow at 90% become 'Freezing drizzle', '90% chance of freezing rain'.
- Where: src/lib/day-code.ts mainOf and withDayCodes (danger at any chance), and dayFalls in day-rain.ts. The US mix keeps an hour's ice only from 20% on, and did the same to such days before.
- How sure: Proven. The tapped day and the briefing still say 'Snow, then freezing rain from 9 PM'. The row, the widgets and the chance line don't mention snow.
- Cure: When heavy snow or several inches are in the same day, keep snow as the day's code and leave the ice to the words. In the chance line say 'snow or freezing rain'. Ask for a least chance for ice (10 or 20%) in every source.

## [annoys] Google as source: its own day is overruled by another model's hours, and 'rain and snow' becomes freezing rain
- What happens: (a) Google says HEAVY_SNOW or SNOWSTORM at 80% for day 5. Google has no hours that far ahead, so the hours there are Open-Meteo's: 11 hours of light rain. OLD: 'Heavy snow', '80% chance of snow'. NEW: 'Light rain', '80% chance of rain'. (b) Google has rain until 8 AM and one hour of RAIN_AND_SNOW. OLD: 'Rain'. NEW: 'Heavy freezing rain', 'Rain, then freezing rain from 8 AM', '95% chance of freezing rain'. No freezing rain is forecast.
- Where: src/lib/google-weather.ts applyGoogle puts 48 hours and 10 days over an Open-Meteo forecast, and withDayCodes takes hours and days for one source. googleTypeToWmo: RAIN_AND_SNOW is 67, an old mapping that is now treated as danger for the whole day.
- How sure: Proven with the real applyGoogle. Only people with a Google key of their own.
- Cure: Don't correct days from hours past Google's 48 (mark how far the hours are its own). Map RAIN_AND_SNOW to a snow or rain code.

## [annoys] Canada's own forecast: a day with rain and snow mixed is called '—' with a cloud
- What happens: Toronto, 6:30 AM, Environment Canada standing in: 8 hours of rain, then 2 hours with its picture 15 (rain mixed with snow), 90%. OLD: 'Today: Rain', rain icon. NEW: 'Today: —', cloudy icon, briefing '—. High 55°, low 30°. 90% chance of rain'.
- Where: src/lib/canada-city.ts codeOf gives 68, which src/lib/weather/wmo.ts doesn't know. day-code.ts counts it as rain, and as the highest 'rain' code (68 > 63) it becomes the day's.
- How sure: Proven with the repository's Toronto page and changed hours. The hours showed '—' before too; that the whole day does is new. Only when Open-Meteo doesn't answer.
- Cure: Give 68 (and 69) a name and an icon in wmo.ts ('Rain and snow'), or turn it into 73 or 63 as it is read.

## [annoys] Android briefing tells rain, snow or ice that is over as if it were to come
- What happens: Stored at 1:30 AM: rain until 3, freezing rain 3 to 5, dry after. Briefing at 7 AM. OLD: 'Overcast. High 40°. Little chance of freezing rain.' NEW: 'Rain, then freezing rain from 3 AM. High 40°. Little chance of freezing rain.' The same with snow. The page at that time says 'Today: Overcast'.
- Where: src/lib/stored-forecast.ts leftOfDay returns nothing when nothing more falls. Android's StoredForecast.briefing then takes the whole day's runs, and BriefingText uses runs without looking at t.code, which has been set to the sky by then. The page's dayWords has `(code ?? 0) < 51` for this.
- How sure: Proven with the real Java classes on a JSON written by the real storedForecast.
- Cure: In BriefingText use course() only when t.code >= 51. Better too: drop runs whose hours are over.

## [small] Thunder is given the hour at which the rain begins
- What happens: Snow 4 to 8 AM, rain from 8 AM, one hour of thunder at 8 PM. NEW: 'Today: Snow, then thunderstorms from 8 AM' (page and briefing). True: rain from 8 AM, thunder about 8 PM. Somebody who hears none all morning may take it as over.
- Where: src/lib/day-code.ts wetHours: with one thunder hour every hour of rain that day counts as 'storm'.
- How sure: Proven. Old gave no hour at all, only 'Thunderstorm'.
- Cure: Merge only rain next to thunder (say within two hours), or give the first real thunder hour as the time.

## [small] After the ice the day no longer says there was any, though it is still at freezing
- What happens: Freezing rain 3 to 7 AM, then light drizzle at 30 to 32°F until 4 PM. At 9:24 AM outside the US mix: OLD 'Today: Freezing rain', NEW 'Today: Drizzle', '60% chance of rain'. In the US mix old kept it only until about an hour after the ice ended.
- Where: withDayCodes: today goes by the hours left. If nothing falls after the ice, the old name stays; if drizzle does, it's gone.
- How sure: Proven. It's what the change means to do. I found nothing in the files I read that says roads can still be icy.
- Cure: Your decision. One line while it's at or under 33°F and ice fell in the last 6 hours would do: 'Roads may still be icy.'

## [small] A day whose hours end at noon is named from the morning alone
- What happens: Day 7: the time list runs on, but the codes are empty from noon. Rain 4 AM to noon, the day's own code 75. OLD 'Heavy snow', NEW 'Rain'.
- Where: src/lib/day-code.ts wetHours: 'none when a part of its hours isn't known' looks only at the last time (`time.at(-1)`). Empty codes count as dry (`code[i] ?? 0`).
- How sure: Proven for these made-up hours. I don't know whether a source really sends a day's code together with such half-empty hours; possible with a regional model at the end of its range.
- Cure: Give no hours back when one still to come has no code.

Checked:
- 600 made-up days with a fixed seed (20261225), old c9e4ad0c against new b15e2dde, 150 each as US mix, US without the Blend, elsewhere in the world, and Weather Service as source; today at any hour and one to four days ahead. For each: the row's name and icon, the tapped day's title and chance line, and the briefing (today only). I went through every freezing rain and thunder loss and every loss of snow in the words one by one, the losses of the heavy-snow name in the row by kind, and the 126 rows that no longer say snow only as counts by what replaced it.
- Thunder in the row: never lost on those 600 days, also at small chances. They had no 15-minute rain; that case I built by hand, and there it is lost (first finding).
- Freezing rain or drizzle for one hour in a day of rain or snow: now leads everywhere. That is better than before outside the mix, where one hour of snow used to hide it.
- 8 hours of drizzle, then 5 hours of heavy snow: stays 'Heavy snow' on the page.
- Days with only the day's code: keep it, as said. Days with half-empty hours: see the findings.
- Order of functions: the day's code is corrected at loading, set to the Blend's in mixUs, corrected again there and once more on the page each hour. Reading it and running it at several hours of the same day, I found no case where that undoes itself, apart from the thunder case.
- lib/us-mix.ts last lines: the hours kept from the 15-minute rain still count in the day. What was lost with the lines is the Blend's own thunder for today and ice before thunder.
- Android: the real old and new StoredForecast and BriefingText compiled and run on stored forecasts at 1:36, 4:30, 5:30, 7:00 and 7:24 AM, and on hours of its own.
- Google (applyGoogle), Environment Canada (parseCity with the repository's Toronto page) and the Weather Service grid (parseNwsGrid) with the real reading code.
- Nothing was changed in the kind folder. Trials are in /tmp/claude-0/s/321482972071/scratchpad/kind-readers/danger.

Not looked at:
- How often any of these cases happens in real forecasts: all days were made up, and no weather service was asked.
- The page in a browser, the widgets on a phone, and AlertsWorker and WeatherWidgetData as running code (read only).
- Spanish wording, 24-hour clock, and days with a clock change.
- Our own forecast (forecast-server) as source: only that its answer goes through the same page code. Its reading and its hours weren't run.
- Alaska, Hawaii and Puerto Rico as places of their own: they take the path I tested as 'elsewhere in the world'.
- The moved air quality texts (aqi-advice.ts, air-mode.tsx), and the repository's own tests, which I didn't run so as not to write into the folder.
