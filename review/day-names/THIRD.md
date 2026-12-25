# Third look at the day's names (37b095a6, joined with main)

# Reader 1: the dangers 

Verdict: NOT YET 

- 1. Heavy snow is told at its own hour Cured: yes. Ran my own day: rain 3-8 AM, light snow 8 AM-3 PM, heavy snow 3-7 PM at 85-90%. New: 'Rain, then snow from 8 AM, heavy from 3 PM'. At 11:18 AM 'Snow, heavy from 3 PM', at 3:36 PM 'Heavy snow'. Same with and without the Blend, outside the US, in the briefing and in both Java paths (stored forecast, Android's own).
- 2. Several single hours of snow in a rain day Cured: yes. Ran: six single snow hours at 41% (0.6-0.7 cm each) in turn with rain give 'Snow and rain'. One single hour at 45% with 0.9 cm stays 'Rain'. All sources agree.
- 3. An unknown hour hid the ice Cured: yes. Ran: rain 5-10 AM, freezing rain 10 AM-4 PM at 90%, the 8 PM hour unknown; and the same with a hole in the middle of the ice. Page and Java: 'Rain, then freezing rain from 10 AM', ice icon. With an unknown hour, ice still counts only from 20% on and heavy snow isn't named; in the examples I read, live does the same.
- 4. A trace of freezing drizzle named a rain day Cured: yes. Ran: 1 hour of freezing drizzle at 3%, then 13 hours of rain at 92% is now 'Rain' in all three modes. But the border made for it causes the first two findings below.
- 5. Google's own thunder for today that none of its hours has Cured: yes. Ran through applyGoogle: hours RAIN_SHOWERS at 60%, day THUNDERSTORM, loaded 7:24 AM gives 'Thunderstorm'. Side effect in the evening: see the Google finding.
- 6. One hour of rain and snow (code 68) named a rain day Cured: yes. Ran through applyGoogle: 12 hours of rain at 90% and one hour RAIN_AND_SNOW at 15% is 'Rain'. 8 of 10 hours RAIN_AND_SNOW is 'Rain and snow', where live says 'Heavy freezing rain'. The Java side of 68 I only read.
- 7. Long freezing drizzle before a little heavy snow Cured: yes. Ran: 12 hours of freezing drizzle at 90%, then 3 hours of heavy snow at 25% has the ice icon and 'Freezing rain, then heavy snow from 7 PM'. 3 hours of drizzle at 60% and 8 hours of heavy snow at 90% has the heavy snow icon, both in the words.
- Also: freezing drizzle came back once everything was over Cured: yes. Ran: loaded at 3:30 AM, read at 1:24 PM after it was over: 'Overcast', page and Java.

## 1. (hurts) Canada: a single hour of freezing rain at 80% is told nowhere, or is called 'Light snow'

Environment Canada's forecast, read 10:24 AM. Dry hours at 0% until 3 PM, freezing rain 3-4 PM at 80%, dry again. Live: 'Freezing rain, 80% chance of freezing rain'. New: 'Light snow', 'Today: Snow', '80% chance of snow', and the briefing says the same. With rain 4-9 PM after it, live says 'Freezing rain' and new says 'Rain. 80% chance of rain' with the ice nowhere. Reason: Canada's hours carry their code at the hour's start but their chance at its end, so the first ice hour is read with the dry hour's 0% and now drops out for being under 10%. In 360 of 360 made-up days with one such hour after hours at 0% the ice was missing (live 107 of 360). With 2 or more hours of ice, or dry hours at 10% or more, it is said. Only shown when Open-Meteo doesn't answer and the place is in Canada.

Where: src/lib/canada-city.ts, parseCity: `code: each(...)` has no shift while `precipProb: each(..., 1)` has one. It meets ICE_SAID in src/lib/day-code.ts (wetHours) and slightIce in src/lib/day-chance.ts.

Sure: Ran: the repository's own Toronto page with my hours, through parseCity and withDayChances of live and new. The missing shift is on main too, but there it lost far less.

Cure: Put the codes at the hour's end, as nws-grid.ts does: `code: each((h) => codeOf(...), 1)`. Tried in my own copy: 0 of 360 missing, and 'Freezing rain, then rain from 4 PM' is right. The hour under way then has no code from the hourly list and needs a look. Add a test with one ice hour after hours at 0%.

## 2. (hurts) Only freezing rain under 10% left, but the day has a figure: it is called 'Snow', which no hour has

US without the Blend, tomorrow: freezing rain 8 AM-6 PM at 8% each hour, everything else dry at 3%. Live: 'Freezing rain. 25% chance of freezing rain'. New: 'Snow. 25% chance of snow', next line 'Next chance of rain or snow tomorrow'. Outside the US, today at 5:12 AM: freezing rain 7-11 AM at 9%, other hours dry at 12%. Live: 'Freezing rain, 12%'. New: 'Today: Snow. 12% chance of snow' while the next-rain line says '12% chance of freezing rain later today'. The icon, the briefing and Java's stored forecast say 'Light snow' too; Android's own forecast still says 'Freezing rain'. Above 0 °C it becomes 'Light rain'. Also with a trace: freezing drizzle at 2% and 3% on a day of 26% gives 'Light snow'. In the US mix it doesn't happen: ice under 20% is dropped there on live too. The Blend is missing when it's late, too old, fails, or another model is chosen.

Where: src/lib/day-code.ts, withDayCodes: `const rest = isIce(was!) || ... ? (coldest > 0 ? 61 : 71) : was`. It is meant for ice that's over, but also catches ice that is still to come under 10%.

Sure: Ran: single days, page and real Java classes, and my random fronts (5,194 looks in the US and world modes without the Blend): 101 times 'snow' and 10 times 'rain' where only ice was left and live was right. In 22 saved real answers no US day was like it, and 2 of 220 days counted by the world rule had all wet hours under 10% with a day's figure of 10% or more. None of them had ice.

Cure: Use 61/71 only when no hour left has ice: `(isIce(was!) && !left.some((i) => isIce(codes[i] ?? 0))) || ...`. Tried in my own copy: the 101 snow cases are gone and both days above say 'Freezing rain'. 10 are left where the day was first named by rain that's over; there the ice hours left should name it. Add tests at 5-9%; the builder's own is at 15%.

## 3. (annoys) Many hours of heavy snow, each under 20%, are said nowhere beside likelier rain

US, with or without the Blend, tomorrow: rain 9 AM-1 PM at 80%, heavy snow 2-10 PM at 19% each hour, 2.5 cm an hour. Live: 'Snow', heavy snow icon, 97%. New: 'Rain, 97% chance of rain', and no word of snow in name, words or briefing. Android's own forecast says 'Rain, then heavy snow from 2 PM'. Outside the US the same with heavy snow under 10%. In my 12,000 random days this was 374 days. Live over-told such days ('Heavy snow' only), so it's a rule more than a slip, but the more dangerous word gives way.

Where: src/lib/day-chance.ts, skyWhereUnlikely (hours under someChance get the sky's code) before withDayCodes; src/lib/day-code.ts, wetHours

Sure: Ran: single days in the mix and the US mode, page and Java, and random days.

Cure: Let heavy snow (75, 86) under the border stay in the words when it has 3 hours or 5 cm, as mainOf already counts it: 'Rain, then a chance of heavy snow from 2 PM'.

## 4. (annoys) A US forecast a few hours old keeps the name of rain that's over, though only snow is left

US, forecast stored at 2:12 AM: rain until 5 AM at 60%, then dry, then heavy snow 6 AM-8 PM at 18% each hour. Read at 7:12 AM. Live: 'Heavy snow, 60% chance of snow'. New: 'Rain, 60% chance of rain' while the next-rain line says '60% chance of snow later today'; the briefing and Java's stored forecast say 'Rain' too. Loaded fresh at 7:12 AM the new code says 'Heavy snow' itself. The page cures itself when it loads again; the widget and the briefing keep it until a new forecast is stored.

Where: src/lib/day-code.ts, withDayCodes: after the first pass the hours' own codes are already the sky's, so `codes` has nothing left and `was` stays. Same in StoredForecast.java.

Sure: Ran, page and Java, with and without the Blend. In my random fronts read later, 246 of 3,008 US looks were named rain with only snow left where live was right.

Cure: Keep the hours' own codes with the forecast and hand them in on the later passes. Or don't keep a rain name when no wet hour of rain is left and it's freezing.

## 5. (annoys) Google: thunder that's over comes back in the evening

Google forecast with the person's own key: thunderstorms 3-6 PM at 70%, loaded again at 8:12 PM, all hours left CLOUDY at 3%. Google's hours begin now, its day still says THUNDERSTORM. Live: 'Overcast. No rain expected.' New: 'Today: Thunderstorm. Little chance of rain.', the same at 11 PM. If the page stayed open since the morning it is right ('Overcast').

Where: src/lib/day-code.ts and day-chance.ts: `danger(was) && !hadDanger(f, k)`. The past hours are Open-Meteo's and have no thunder, so it counts as Google's own thunder still to come.

Sure: Ran through applyGoogle; also in the random Google days. That Google keeps today's daytime forecast in the evening I took as given, not checked.

Cure: For today, once Google's daytime part (until 7 PM) is over, go by the night's forecast, or drop the day's own thunder when every hour left is known and dry.

## 6. (annoys) The 10% border beside rain: long heavy freezing rain at 9% isn't said at all

US without the Blend: 5 hours of rain at 90%, then 6 hours of heavy freezing rain at 9%. Live: 'Heavy freezing rain'. New: 'Rain. 99% chance of rain', ice nowhere. At 15% the words have it ('Rain, then freezing rain from 8 AM') but the icon and the row say rain. Outside the US, freezing rain at 6-8% for 11 hours on an otherwise dry day (day's figure 8%) is now 'Overcast', live 'Freezing rain'. The other side of the border is good: 6 hours at 15% beside 2 hours of light snow at 30% is now 'Freezing rain, then snow', where live said only 'Snow'.

Where: src/lib/day-chance.ts ICE_SAID, src/lib/day-code.ts wetHours, StoredForecast.java lines 244 and 443

Sure: Ran. It follows the rule the earlier readers asked for, so it's a choice and not a slip.

Cure: Let the 10% rule drop only one or two hours of ice, as in the case it was made for; keep three hours or more in the words.

## 7. (small) US: unknown hours beside a little ice are told as 'Overcast'

US without the Blend, hours left: 3 2 3 3 1, five unknown hours, 0 2 2, then freezing rain at 1-5% in five hours; day's figure 19%. Live: 'Heavy freezing rain'. New: 'Overcast'. Two cases in 12,000 random days.

Where: src/lib/day-chance.ts, withDayChances (the day's highest code from the known hours only) and skyWhereUnlikely

Sure: Ran.

Cure: Don't take the sky's code for today while an hour left is unknown.

## 8. (small) Android's own forecast still says more than the page

World: rain 9 AM-1 PM at 60%, heavy snow 2-10 PM at 9%. Page 'Rain', Android's own 'Rain, then heavy snow from 2 PM'. In 505 of 2,034 random days the two differed; those I looked at were all hours under 10% that only Android names. It errs on the safe side and live did it too. From the stored forecast, page and Java differed in the first sentence in 2 of about 10,900, both with an hour whose chance is unknown.

Where: android StoredForecast.java, the forecast it reads itself

Sure: Ran with the real Java classes.

Cure: Nothing before going live. Later the same rule on both sides, once the heavy snow rule is settled.

Not looked at:

- What I ran: 12,000 random days (15,748 looks; page, briefing, 10,940 stored forecasts and 2,034 of Android's own through the real Java classes), about 10,000 more looks at fronts with small chances, 12,000 more days over all sources (mix, US, world, NWS, Canada, Google), all against origin/main 7e513f0f, and 22 saved real answers without any request. In these, thunder in the hours left never went missing from name and words; ice of 10% or more only beside an unknown hour (as on live) or in the Canada case.
- Only looked at a handful of examples from the NWS, Canada and Google random days; the counts per source I didn't go through one by one. Java was not run on Canada's, NWS's or Google's own answers.
- Not run: the repository's vitest, scripts/test-android-java.sh, types and build.
- Not seen: a browser, a phone, pictures of Daily or the widget.
- AlertsWorker and WeatherWidgetData: read only, not run.
- Spanish words, 24-hour clock, days when the clocks change, and places with half-hour time zones.
- Our own forecast as the source, and real days with ice: none of the 22 saved answers has any.
- The two cures (the ice line in day-code.ts and the hour shift in canada-city.ts) I tried only in my own copy, on the days named here, not against the repository's tests.
- Nothing was changed in wt/kind (still 6dd6a437, clean). My scripts and copies stay in /tmp/claude-0/s/321482972071/scratchpad/kind-readers/danger3.

# Reader 2: the words, and the lighter Radar 

Verdict: NOT YET 

- 1. Heavy snow was given the hour at which the light snow begins, up to 16 hours too early Cured: yes. Ran: light snow 3 to 9 AM, heavy 9 AM to 2 PM gives "Snow, heavy from 9 AM"; 8 h of rain, then light and later heavy snow gives "Rain, then snow from 9 AM, heavy from 3 PM". In 3,000 made-up days in two languages no time was past, out of order, or named for an hour without that kind (721 times compared on 600 of them).
- 2. Many single hours of heavy snow that add up weren't told as heavy Cured: yes. Ran: three single heavy hours (from 8 AM, 11 AM and 2 PM) between dry hours give "Snow, heavy from 8 AM". Read: `told()` in src/lib/day-course.ts counts them together.
- 3. If one hour had no weather code, freezing rain was gone from icon and words Cured: yes. Ran outside the US mix: rain 8 AM to noon, freezing rain at 25% for 2 hours, then one unknown hour: "Rain, then freezing rain from noon", icon Freezing rain. For the US mix I only read `wetHours` and ran the builder's day-danger and us-mix tests (23 pass).
- 4. One hour of ice at 3% named a whole day of rain Cured: yes. Ran: rain 8 AM to noon with one ice hour at 3% is "Rain, 75% chance of rain" (live says Freezing rain). At 25% the ice is still named.
- 5. Google: thunder for today that only the day's forecast has was dropped Cured: yes. Read only: `withDayCodes` keeps the day's own danger when none of its hours had one.
- 6. Google and Canada: one hour of rain mixed with snow named the whole day Cured: partly. Ran: rain 5 h with one mixed hour is now "Rain". But it went too far: 8 h of rain at 30% and then 6 h of rain and snow at 80% is also only "Rain, 80% chance of rain". See finding 3.
- 7. Freezing drizzle far longer than the snow, and drizzle that comes back once everything is over Cured: yes. Ran: 9 h of freezing drizzle at 40%, then 3 h of snow at 90%: "Freezing rain, then snow from noon", icon Freezing drizzle. Drizzle coming back in a forecast some hours old: read only (`skyWhereUnlikely`).

## 1. (hurts) Hail is gone from the words as soon as a shower or snow comes before or after the thunder

Today, read at 7:06 AM: dry until 10 AM, showers 10 AM to 1 PM, thunder 1 to 2 PM, thunderstorm with hail (code 96, 70%) 2 to 4 PM, showers until 6 PM. LIVE: "Today: Thunderstorm, hail", and the briefing begins "Thunderstorm, hail." NEW: "Today: Rain, then thunderstorms from 1 PM", and the briefing says the same. Android's own notification does too: "Rain, then thunderstorms from 1 PM. High 75°...". Spanish loses "con granizo". Tomorrow is the same. A dry day with one shower hour from 3 PM and hail from 4 PM gives "Rain, then thunderstorms from 4 PM". One hail hour at 8 AM and then snow gives "Thunderstorms, then snow from 9 AM". The word hail is then left only in the icon's hidden label, which only a screen reader reads; the icon itself is the usual severe thunderstorm.

Where: src/lib/weather/day-rain.ts: NAME, TITLE and `words()` only know "thunderstorms". DayRun in src/lib/day-course.ts doesn't carry hail. The same in `course()` and `name()` of BriefingText.java.

Sure: Certain, ran in both versions, and the real Java classes for the first day. Of 600 made-up hail days (showers 0 to 3 h, thunder 0 to 2 h, hail 1 to 2 h) live names the hail on all 600, the new version on 142. It needs a source that gives 96 or 99: Google in its mapping, and Open-Meteo in Central Europe (from my knowledge of its documents). I found neither code in the US mix, the Weather Service or Canada paths, so US readers aren't affected there. No earlier report mentions it.

Cure: Carry hail with a storm run, as `heavy` is for snow, and say "thunderstorms with hail" ("tormentas eléctricas con granizo"), at the hail's own hour if it comes later. Do the same in BriefingText.java, and add a hail day to the shared made-up days (day-names.json): the runs in the words have none now.

## 2. (annoys) The first kind has no start time, so an afternoon storm reads as if it rained from now on

Today, read at 7:06 AM: dry until 3 PM, one shower hour, thunderstorms 4 to 7 PM. NEW: "Today: Rain, then thunderstorms from 4 PM", and the same in the notification. LIVE: "Today: Thunderstorm". It is dry for eight more hours. The page's heading does say "from about 3 PM", but the notification has only "most likely around 4 PM". It is an ordinary summer day. Another: dry until 6 PM, rain 2 h, then snow: "Rain, then snow from 8 PM".

Where: `dayWords` in src/lib/weather/day-rain.ts and `course` in BriefingText.java: only the second and later parts get a time.

Sure: Certain, ran. In 176 of 2,323 made-up titles with several parts, the first kind began 3 hours or more after now (or after 7 AM on later days).

Cure: Give the first part its time when it begins more than about an hour from now: "Rain from 3 PM, thunderstorms from 4 PM". Or leave out a single hour of plain rain right before thunder.

## 3. (annoys) Canada's stand-in and Google: hours of rain and snow are told as rain alone

Tomorrow: rain midnight to 8 AM at 30%, then rain and snow mixed (code 68) 8 AM to 2 PM at 80%. NEW: "Rain", "80% chance of rain", rain icon, snow nowhere, although the 80% belongs to the mixed hours. LIVE: a dash for the name, but "80% chance of snow". Second day, read at 6:12 AM: mixed until 8 AM, then snow until 4 PM: the heading says "Rain and snow now", the title below it "Today: Rain, then snow from 8 AM".

Where: src/lib/day-code.ts: `codeOf` ranks 68 last unless it is more than half of the rain hours, and `kindOf(68)` is "rain", so src/lib/day-course.ts and `dayWords` never say it.

Sure: Certain, ran both days. Only with Canada's own forecast standing in, or with somebody's own Google key. The name is still better than the live dash, the chance line is worse.

Cure: One mixed hour may stay silent. From about two hours on, or when the mixed hours are the likeliest, say "rain and snow" and "rain or snow". In the words, give 68 a kind of its own, or count it as both rain and snow.

## 4. (small) "Heavy" is gone from freezing rain in the briefing when rain comes first

Today, read at 7:06 AM: dry until 8 AM, rain 8 to 11 AM, heavy freezing rain (code 67, 90%) 11 AM to 4 PM. LIVE briefing: "Heavy freezing rain." NEW: "Rain, then freezing rain from 11 AM." The ice and its time are told and the time is new, only its strength is lost. The page's title never said heavy, neither live nor new.

Where: `words()` in src/lib/weather/day-rain.ts and `name()` in BriefingText.java: heavy is known only for snow.

Sure: Certain, ran.

Cure: Can be cured together with hail: a storm or ice run says its worst hour in words.

Not looked at:

- What I ran, words: 136 made-up days printed in English and Spanish and read one by one; 3,000 more checked by program for doubled words, wrong or past times and mixed languages: none. Apart from the findings above the words read well.
- What I ran, lighter Radar: my own production build in Chromium (phone width, no network at all, made-up Open-Meteo answers). The code that works out the days is in none of the first page's 21 scripts.
- Browser cases run: Radar first then Daily, Daily first, that file hanging, that file failing, every file 3 s late, the file 12 s late, with and without the Blend. The forecast was in the app 0.8 to 1.4 s after opening, 1.9 to 2.0 s when the file hung; when all files were slow it came with them (6.5 and 9.4 s). All ten days always had their name at once, the first three were read and right, and there was no error. On the phone screen I saw no old name beside a new one.
- Browser, offline start from the service worker: after one opening of Daily, names are there offline, also when I took that file out of the store. After a visit to Radar alone, Daily says "Daily couldn't be loaded. Check your connection." with Try again. The files that decide this (public/sw.js, the shell) are the same as live, so I don't count it; I didn't run live for it.
- Briefing, widget and Android's stored forecast with the code late: compared in Node, not on a device. 3,000 made-up days and 1,000 US-mix days, late against on time: 0 differences in names, briefing, widget days or stored forecast.
- Tests run in my own copy: the day, forecast, briefing and runner tests (141), day-danger and us-mix (23), Android's Java tests (85): all pass. The Android background script builds as one file with nothing to load later. I didn't run the whole test suite.
- Not looked at: a real phone, the Android widget as a picture, iPhone and Safari, the Windows, Mac and Linux apps, notifications as really delivered, and the 24-hour clock.
- Not looked at: real forecasts. No weather service was asked. The wt/kind folder is unchanged, and nothing of mine is still running.

