# The snow fix, read on December 28

The reader looked at a4532c69c, the doubter ran every case on live 2723bc43c, a4532c69c and d97492eaf. The fixes are for d97492eaf.

## Under "Snow until 5:30 PM" stands the amount of melted water, which reads as the depth of snow, about ten times too little

Real: True. On the live version too: True.

FIRST, FOR ALL FINDINGS: the branch has moved. a4532c69c was replaced at 21:25 UTC by d97492eaf ("where it isn't clear, Rain or snow now"). I ran each case on live 2723bc43c, on a4532c69c and on d97492eaf. None of findings 1 to 8 is fully cured there. The fixes below are for d97492eaf.

REAL, and both old and new. Live already does it where the forecast has up to 1 °C (34 °F): "Light snow until at least 5:30 PM. Mostly light. About 0.3 in more by midnight EST, usually no more than 0.5 in." NEW with the branch: the same at any warmer forecast, so on nearly every page the fix changes. SN at 0 °C over a 38 °F forecast with 0.8 mm per 15 minutes: "Snow until at least 5:30 PM", "About 0.7 in more, usually no more than 1.5 in" (Spanish: "Alrededor de 20 mm más").

d97492eaf cures only the title: "Rain or snow until" above 2 °C. The first line still says "Snow now", the amount still stands under it, and at 1 to 2 °C the title still says "Snow until".

HOW BAD: this is the one to cure before going live. 0.7 in of water can be 5 to 7 inches of snow, and "Light to moderate" plays it down too.

NOT CHECKED: a browser or phone, and how often Open-Meteo gives a snowfall of 0 at these temperatures (it was made up).

**Smallest fix:** TRIED, works. In src/lib/weather/rain-total.ts add: const snows = !!here?.falls && describeCode(here.code).scene === "snow"; then add `|| snows` to `careful`, and `|| snows` to the condition that makes `amount` null. This is better than returning `nothing`, as the reader proposed: "Heavy at times." and the flood line stay, while "light" and the amount go. It also covers "Rain or snow" (68, 69) and cures the live case. Rain pages stay word for word the same. Add a test with an airport's snow over a rain forecast.

## From 20 km on and with a forecast above 3 °C (37 °F), the new word is wrong about as often as right, and above 39 °F wrong three times in four

Real: True. On the live version too: False.

REAL and NEW. I loaded all 10 months again, January 2025 included. The published 86 and 79 come out exactly, and so do the reader's numbers. January adds nothing to this corner.

Snow where something fell, airport up to 1 °C:
- Forecast above 3 °C, 20 to 40 km: 49 (23-78) and 42 (23-73), together 46 (26-69) of 212 looks on 30 days. The other 114 were all rain.
- Only 3 to 4 °C: 55 (33-76), a coin toss.
- Above 4 °C: 13 and 42, together 25 (9-53) of 64 looks on 13 days.
- Under 20 km, above 3 °C: 95 (89-99) of 151 looks. It holds there.
- 20 to 40 km with a forecast of 2 to 3 °C: 86 (77-93). It holds there too.

There is no limit on the gap: 85 °F with -SN at 0.6 °C 38 km away gives "Light snow" in both versions of the branch. d97492eaf cures it only for reports over 20 minutes old ("Rain or snow"). Newer ones say "snow", and those were right in 48 of 100.

HOW BAD: medium. A person reads snow while it rains. It is a small corner, 212 of 3,775 looks, half of them from three places.

NOT SURE: the split was made after looking at the numbers, and the ranges are wide.

**Smallest fix:** TRIED, works. In src/lib/aviation/now.ts give `snowHere` the forecast's temperature, and pass `temp` from word.ts and reading-words.ts. From 20 km on: forecast above 4 °C gives null (the forecast's word stays), above 3 °C gives "either" at most, else as now. Under 20 km nothing changes. One line in now-word.test.ts (15 miles, forecast 38 °F) then has to expect 69 instead of 71. Add these cells to RULE-2022.md before that winter is loaded, since it doesn't ask about the forecast's heat yet.

## In Canada, snow at a US airport 21 miles away replaces the rain that the place's own station reports 5 miles away

Real: True. On the live version too: True.

REAL, and both old and new. I ran the real `wordNear` for Windsor: its own station 8 km away "Light rain", a Michigan airport 33 km away -SN at 0.6 °C. Live already swaps the word where the forecast has up to 1 °C. NEW with the branch: also at 1.5, 3.3 and 8 °C, where live says "Light rain" and both versions of the branch say "Light snow". The same happens with Environment Canada's own forecast (`source: "eccc"`). There the page then holds two things at once, "Light snow" and a report of "Light rain" from Windsor.

HOW BAD: medium for whoever it hits. The nearer measurement loses to the farther one. It is rare: only Canadian places within 40 km of a US airport, and only while that airport has snow in up to 1 °C ("snow") or 2 °C ("rain or snow").

NOT CHECKED: a real answer from a Canadian station (made up). Radar's sentence has no Canadian station in it at all, so it says "Snow here now" there too.

**Smallest fix:** TRIED for Daily, works. In src/hooks/word-near.ts: const theirs = nowWord(...); const own = theirs?.snow && (source === "eccc" || (station && station.km < (reportsNear(airports, here, now).nearest?.km ?? 0))); const word = own ? stationWord(station) : (theirs ?? stationWord(station)). Windsor then says "Light rain", or "Rain and snow" when its station has that. A US airport nearer than the station still counts, and so does one where no station answered. The live case up to 1 °C stays and can wait. For Radar (not tried): in use-radar-reading.ts leave out `tempC` where `warnedByCanada` is true.

## Radar drops "A strong storm may be here about ..." and "hail likely" when an airport within 40 km has snow

Real: True. On the live version too: True.

REAL, and both old and new. Live already drops the storm where the forecast has up to 2 °C (35 °F) and an airport has snow: "Rain or snow here now." NEW with the branch: also at 38, 45 and 59 °F with an airport 30 km away at 0.6 °C. Before: "Light rain here now. A strong storm may be here about 3:11 PM (our estimate).", counted as a storm. Now: "Snow here now. Heavier snow in about 5 minutes", with no danger given, so a screen reader isn't told again either. Overhead, "Heavy rain, hail likely here now." becomes "Heavy snow here now.", even when Daily has a thunderstorm. d97492eaf does the same. With an older report it says "Rain or snow", also without the storm.

The storm line from our own tracking stays, with its hail.

HOW BAD: small in practice. Near 38 °F such an echo is often only melting snow. But it breaks the app's own rule that the more dangerous word never gives way, and the cure is two lines.

NOT CHECKED: how often real pictures show such echoes beside an airport with snow.

**Smallest fix:** TRIED, works. In src/lib/radar/reading-words.ts give `kindAt` a second argument `strong` and use the airport's air only when it's false. `strong` is true when r.strongIn !== null, r.strongMay, or `here`, `coming` or a `nearest` on its way has strength 4. Then all these cases read as on the live version again, and ordinary snow still says snow. Not tried: also `strong` when Daily's code is 95 or more.

## Freezing rain at an airport 6 miles away is still judged by the forecast's temperature: Daily tells the snow and leaves out the ice (the ice part is not new)

Real: True. On the live version too: True.

REAL and OLD. Dry forecast at 38 °F, -SN 3 km away, -FZRA at -0.6 °C 10 km away. Live is worse than the branch: "Dry and cloudy for the rest of the day." Branch, both versions: "Light snow at Burlington airport, 2 mi away, 9 min ago.", and no freezing rain. With freezing rain at the nearest airport alone, 2 miles away, all three still say "Dry and cloudy for the rest of the day". With a rain forecast all say "Light rain now". Radar names the freezing rain in every case.

COUNTED on all 10 months: freezing rain within 10 miles at up to 33 °F, forecast above 2 °C, something fell in 28 looks. It was ice in 19, rain in 9, snow never. But this is only 3 places and about 5 days, in hours chosen for snow nearby. Beside a dry forecast 12 of 13 were ice, beside a rain forecast 7 of 15.

HOW BAD: the most dangerous case in this list, because "dry" stands beside ice two miles away. But the branch doesn't cause it and makes it a little better, so it need not hold the branch up. It should follow at once.

**Smallest fix:** TRIED, works. In src/lib/aviation/word.ts: const iceHere = (r, elevM) => isIce(r.falls) && r.km <= HEARD_KM && (airAt(r.airport, elevM) ?? Infinity) <= FREEZES_C. Use it in `reportedNear` beside `cold` and for the thunder test, and let `nowWord` hand on `ice: true`, which `withAirport` counts. The dry page then says "Freezing rain at Plattsburgh airport, 6 mi away, 9 min ago." That half is well backed. Beside a rain forecast it says "Freezing rain now", which was right only 7 of 15 times: count that first, or name it with its airport there too. Best as a change of its own.

## Reports of snow mixed with rain or ice pellets: Daily says "Light snow", Radar says "Light rain here now"

Real: True. On the live version too: False.

REAL and NEW in a4532c69c: -SNRA, -SNPL and -PLSN gave "Light snow" on Daily and "Light rain here now." on Radar. Live says light rain on both.

MOSTLY CURED in d97492eaf: Radar says "Rain or snow here now.", and -RASN is "Rain and snow" on Daily. What is left there:
- -SNRA is still "Light snow" on Daily, because the code looks at the order of the letters.
- GS (snow pellets) is "Light rain" on Daily and "Snow here now" on Radar.
- NEW in d97492eaf, for ice pellets alone (PL): Radar lost the sentence "The airport at Burlington, 3 mi east, reports ice pellets." and says only "Rain or snow here now."

HOW BAD: small. 1,107 of 140,277 snow reports in the ten months were mixed (0.8 of 100), only 169 of them with the snow written before rain or drizzle. GS was in 61 reports. Ice pellets matter a little more, as they make roads slick.

**Smallest fix:** TRIED for -SNRA, works: in `nowWord` make `mixed` true whenever the report has SN and also RA or DZ, in any order, unless it's freezing. Then -SNRA and -RASN are both "Rain and snow" (68). NOT TRIED: for PL alone, keep the airport's own sentence in `readingWords` when the report has ice pellets. GS can wait.

## "Heavy rain now" becomes "Light snow now", with "Heavy snow until 5:30 PM" right under it

Real: True. On the live version too: False.

REAL and NEW in a4532c69c: "Light snow now", "Heavy snow until at least 5:30 PM EST", "Heavy at times. About 2.25 in more by midnight EST". Live says "Heavy rain" in all three. The pattern itself is old: on live an airport's -RA gives "Light rain now" over "Heavy rain until at least 5:30 PM".

PARTLY CURED in d97492eaf: "Heavy rain or snow until at least 5:30 PM", which is honest when the forecast has heavy rain and the airport light snow. The amount of water still stands under it.

HOW BAD: small. The words differ in strength, but the heavier one still stands on the page.

**Smallest fix:** Nothing of its own. With d97492eaf and the cure of finding 1 the page reads "Light snow now", "Heavy rain or snow until at least 5:30 PM", "Heavy at times." (tried). Leave "heavy" in the title: taking the strength from the airport's light snow would hide the forecast's heavy rain.

## The parts of the page that don't ask the airport still show rain

Real: True. On the live version too: True.

REAL and OLD as a pattern. The hour list keeps rain (61, 61, 61) while the word for now is "Light snow" (71), seen in the results. The moving sky in app-shell.tsx takes `f.current.code` of the plain forecast, and `widgetSnapshot` does the same for the widget; both I only read in the code. Neither has ever asked the airport. The branch makes it easier to notice, since the difference is now rain against snow at any temperature and not only near freezing.

HOW BAD: small. The picture lags behind the words, but no danger is hidden. On the phone's home screen the widget still says "Light rain", so a person who never opens the app gets the old word.

NOT CHECKED: a real screen, or the Android widget running.

**Smallest fix:** Nothing for this branch. Later: give the hour called "Now" the word's code, as `withReported` already does for a cloud, and hand the sky the forecast that Daily uses. Not tried.

## Two small things in the reading of the temperature and the notes

Real: True. On the live version too: False.

REAL and NEW, very small.

1) `heatIn` reads 9.0 °C for RODN, whose report says 13/08. Its reports of the last five hours are 3 to 4 °C off the same way. It is in Okinawa, so no snow. In the ten winter months the remarks and the report were more than 1 °C apart in 171 of 1,209,086 reports, 156 of them from one airport (MGN in Michigan), and 15 had snow.

2) The comment that names research/now-word/snow is GONE in d97492eaf. That part is cured.

FOUND BESIDE IT: the example in aviation.test.ts for Plattsburgh (KPBG 281953Z, under "Burlington, December 28, 2026") isn't the real report. The test has T10111022 (-1.1 °C) next to 01/M01. The real one, asked today, has T00061006 (0.6 °C). Because of that, any check of the two against each other fails the branch's own test.

HOW BAD: nearly nothing for a person.

**Smallest fix:** TRIED, works: in `heatIn` read both, and take the whole degrees when the tenths are more than 1 °C away from them. RODN then gives 13, Burlington stays 0.6. Put the real Plattsburgh remark (T00061006, 0.6) into the test.

ALL FIXES TOGETHER on d97492eaf: TypeScript clean. In 75 test files, 809 of 811 tests pass. The two that fail are this example and the one line named under finding 2, both of which have to change. I did not run the whole test suite, a build or a browser. Nothing was changed or pushed; my worktree and the loaded data are removed.

# The reader's own report

In short: the core of the fix works. For a town like Burlington (forecast 38-39 °F, airport 3 miles away with -SN at 0.6 °C) the opening line, headline, "until" line and Radar all say snow, in English and Spanish. Findings 1 and 2 should be cured first, 3 and 4 are rarer but same kind, 5 was there before.

READ: the whole difference to origin/batch-twentyeight, plus now-word.ts, word-near.ts, sentences.ts, rain-total.ts, rain-section, reading-words.ts, every-airport.ts, canada-city/station, the drive reports, the widget snapshot and the sky background. Also RULE, RESULT and count.py of origin/airport-snow-count.

TESTS: 84 test files, 784 tests around the touched code pass. TypeScript and eslint are clean.

RUN with the real functions, made-up inputs, each before and after ("before" = the same airport without tempC):
- Airport -SN at 34 °F (1.1 °C) with forecast rain at 33 to 75 °F: same as before. At 33 °F (0.6 °C) every forecast from 35 to 85 °F becomes "Light snow".
- Airport temperature missing: same as before. That is also the old server's answer with the new page. An old page ignores the new field. "34" read as Celsius: ignored. -60 °C: believed.
- Height: 500 m higher with -2.2 °C no, with -3 °C yes. 460 m lower with 3 °C yes, with 5 °C no.
- Same as before: -FZRA, FZDZ, PL, RASN, UP, BLSN alone, VCSH, and snow at a 60 °F airport. SN with BR or FG counts as snow. TSSN stays "Thunderstorm" on Daily.
- Age: 5, 29, 31, 40 and 59 minutes count, 61 no longer does.
- Two airports: the nearest one's rain wins over the next one's snow.
- Forecast thunder and freezing rain, now or later, keep their place in the headline ("Freezing rain from 4 PM, light snow now").
- Anchorage, Spanish with Celsius, dry forecast at 5, 15 and 25 km: work as written.

"Light snow until at least 5:30 PM" beside a rain forecast is fair. With the forecast above 2 °C and snow at the place, it was still snow 1, 2 and 3 hours later in 87, 83 and 73 of 100 cases where something fell (about 105 to 120 looks each).

REAL AIRPORTS (aviationweather.gov, 21:16 UTC today, made-up rain at 38 °F):
- Now "Light snow": Plattsburgh (KPBG -SN 0.6 °C), Lake Placid (KLKP -SN 0), Saranac Lake (KSLK -SN 0.6), Massena (KMSS -SN 0.6), Watertown (KART -SN 1.1, place 42 m higher).
- Still "Light rain", airport has rain: Burlington (KBTV now -RA 1.1), Montpelier, Rutland, Albany, Syracuse, Utica, Bangor, Lebanon, Pittsfield, Monticello.
- "Rain", airport has rain: Boston, Portland, Concord, Worcester, Scranton, Binghamton.
- "Light rain possible", airport dry: Buffalo, Erie, Pittsburgh, Caribou.
- Still "Light rain" though the airport has snow: MOUNT POCONO (KMPO -SN 1.7 °C, 2 km away), Berlin NH (1.1), Bradford PA (1.9 at the town's height). That follows the rule (1 to 2 °C missed its mark), but the town that started this can still read "Light rain" under snow.

The new temperature reader agrees with the file's own column in all but 1 of 5,195 reports.

COUNTED AGAIN: 9 of the 10 winter months from IEM (10 requests, one refused and repeated; January 2025 not loaded). With the branch's own script I get 86 and 78 of 100, so the published 86 and 79 are right as a whole. The split by the forecast's temperature in finding 2 is new and was made after looking, not by a rule written before.

NOT CHECKED: the page in a browser or on a phone; Open-Meteo's real forecast; the Android widget itself (only its code); real summer reports with a broken sensor; Hawaii; a real Canadian station answer (made up for Windsor).

I changed and pushed nothing. My worktree and the loaded data are removed.

## (misleads) Under "Snow until 5:30 PM" stands the amount of melted water, which reads as the depth of snow, about ten times too little

Rendered with the real RainSection and RainTotalLine: forecast rain at 38 °F with 0.8 mm per 15 minutes, airport SN at 0 °C. Before: "Rain until 8 PM EST. Light to moderate, by the forecast. About 0.7 in more by midnight EST, usually no more than 1.5 in." Now: "Snow until at least 5:30 PM EST. Light to moderate, by the forecast. About 0.7 in more by midnight EST, usually no more than 1.5 in." As snow, 0.7 in of water is about 7 inches. In the plain Burlington case it is "Light snow until at least 5:30 PM ... About 0.3 in more by midnight EST, usually no more than 0.5 in." The page has no other snow amount then, because the forecast's own snowfall is 0. The file's own rule says "Null for snow", but it only looks at the forecast's snowfall, not at the word for now. It could happen before at 33 °F or less; now it comes with nearly every page this fix changes.

**Proposed:** In src/lib/weather/rain-total.ts, return `nothing` (which keeps the flood line) when `f.current.falls` and the word for now is snow (`isSnow(f.current.code)`). Add a test with an airport's snow over a rain forecast.

## (misleads) From 20 km on and with a forecast above 3 °C (37 °F), the new word is wrong about as often as right, and above 39 °F wrong three times in four

Counted with the branch's own count.py and nbm.json over 9 of its 10 months (wet forecast, airport snow up to 1 °C at the place's height, something fell). Forecast above 3 °C, airport 20 to 40 km away: snow in 49 (23-78) of 100 in 2023/24 and 42 (23-73) in 2024/25, together 46 (26-69) of 212 looks on 30 days. Above 4 °C: 13 and 42, together 25 (9-53) of 64 looks on 13 days. Under 20 km it stays right at any forecast: 97 (91-100) of 145 looks on 20 days. The branch's 86 and 79 come from forecasts of 1 to 3 °C (3,252 of 3,609 looks). So in that corner "Light rain" was the better word, and the rule's own condition (more than 50 of 100 in both winters) isn't met. Nothing limits how far the two temperatures may be apart either: forecast 60 or 85 °F with -SN at 0.6 °C gives "Light snow now". Forecasts above 6 °C had only 22 looks on 4 days.

**Proposed:** In `heatForSnow`, let the airport's own heat count at any forecast up to 20 km, and beyond that only where the forecast has up to 3 °C (the function needs `km`, which NearestReport has). Daily and Radar then follow together. Add the split to RESULT.md and the numbers in ARCHITECTURE.md. It was found after looking, so write the rule down first and count it again with January 2025.

## (misleads) In Canada, snow at a US airport 21 miles away replaces the rain that the place's own station reports 5 miles away

Real `wordNear` for Windsor, Ontario, with made-up reports: Windsor Airport 8 km away "Rain", a Michigan airport 33 km away -SN at 0.6 °C. Before: "Light rain". Now: "Light snow", at 3.3 °C and also at 8 °C. The same happens with Environment Canada's own forecast (`source: "eccc"`), whose current word and temperature are measured at that station; word.ts says that this word is never talked away. The cause is `nowWord(...) ?? stationWord(station)`: any US airport goes first, however far. The order isn't new, but until now the forecast's or station's temperature stopped such snow above 2 °C.

**Proposed:** In src/hooks/word-near.ts, take the nearer of the two for the word, as `nearer` does for the sentence, or don't use the airport's own heat when a Canadian station nearer than the airport has answered or the source is "eccc".

## (misleads) Radar drops "A strong storm may be here about ..." and "hail likely" when an airport within 40 km has snow

`readingWords` with the forecast at 38, 45 or 60 °F and an airport 30 km away with -SN at 0.6 °C. Strong echo on its way: before "Light rain here now. A strong storm may be here about 3:51 (our estimate)." and counted as a storm; now only "Snow here now." and no danger. Strongest echo overhead: before "Heavy rain, hail likely here now.", now "Heavy snow here now." The sentences for strong storms are only written when the kind is "rain". This should be rare: near 38 °F such an echo is often just melting snow. But it takes a more dangerous word away, which the app's rule forbids. The storm line from our own tracking is not affected.

**Proposed:** In `kindAt` (reading-words.ts), don't use the airport's heat when the picture itself has a strong storm (`strongIn`, `strongMay`, or `here` of 4) or Daily's code is a thunderstorm: then the forecast's temperature decides, as before. The 20 km limit from finding 2 makes it rarer still.

## (misleads) Freezing rain at an airport 6 miles away is still judged by the forecast's temperature: Daily tells the snow and leaves out the ice (the ice part is not new)

Dry forecast at 38 °F, one airport 3 km away with -SN at 0.6 °C, another 10 km away with -FZRA at -0.6 °C. Before: "Dry and cloudy for the rest of the day". Now: "Light snow at Burlington airport, 2 mi away, 12 min ago." and no word of the freezing rain. With a rain forecast Daily says "Light rain now", before and after. Radar does tell of the freezing rain. In the same winter data (airport within 10 miles with freezing rain and up to 33 °F, forecast above 2 °C) where something fell at the place it was ice in 19 of 25 looks, never snow, but on only 6 days. The branch now has the airport's own temperature and uses it for the milder of the two dangers only.

**Proposed:** It need not hold this branch up, but should follow soon: within 10 miles, judge freezing rain by the colder of the forecast's temperature and the airport's own at the place's height, in `withAirport`, `reportedNear` and `nowWord`. Until then, at least don't name a nearer airport's snow alone when one within 10 miles has freezing rain.

## (small) Reports of snow mixed with rain or ice pellets: Daily says "Light snow", Radar says "Light rain here now"

-SNRA, -SNPL and -PLSN at 0.6 °C with forecast rain at 38 °F: Daily changes to "Light snow now", Radar stays at "Light rain here now." Before, both said light rain. The other way round with GS (small hail or snow pellets): Radar "Snow here now", Daily "Light rain". Radar only takes the airport's heat when its own `kindOf` says "snow", and calls these "mix". About 300 of 112,000 snow reports in the loaded months were of this kind.

**Proposed:** In `kindAt`, use `heatForSnow` for "mix" as well when the report has snow; Radar then says "Rain or snow". Better still, let Daily use code 68 ("Rain and snow") for reports that have both.

## (small) "Heavy rain now" becomes "Light snow now", with "Heavy snow until 5:30 PM" right under it

Forecast code 65 with 2.5 mm per 15 minutes at 38 °F, airport -SN at 0.6 °C. Before: "Heavy rain now", "Heavy rain until at least 5:30 PM", "About 2.25 in more". Now: headline "Light snow now", rain title "Heavy snow until at least 5:30 PM", "Heavy at times. About 2.25 in more". It works the same way with an airport's -RA already ("Light rain now" over "Heavy rain until"), so the pattern isn't new, but "Heavy snow" here is made from the forecast's rain amount alone.

**Proposed:** Where the snow is only the airport's, take its strength from the airport for the title too, or say "Snow until ..." without "heavy". The fix of finding 1 removes the wrong amount.

## (small) The parts of the page that don't ask the airport still show rain

The hour list keeps rain for this hour and the next (codes 61, 61) under "Light snow now". The animated sky (app-shell.tsx) and the widget's text (`widgetSnapshot`) use the forecast's own code, so they show rain. Before, all of them said rain. I read this in the code and in the function results, not on a screen.

**Proposed:** Not needed for this branch. The simplest step later: give the hour called "Now" the word's symbol, and hand the sky the same forecast that Daily uses.

## (small) Two small things in the reading of the temperature and the notes

`heatIn` always believes the tenths in the remarks, also where they contradict the report itself: RODN today has "13/08" and "T00900071", so it reads 9.0 °C instead of 13 (the only one of 5,195). A wrong group could make snow count, or not count. And the comment in now.ts points to research/now-word/snow, which exists only on origin/airport-snow-count, not in this branch.

**Proposed:** Take the tenths only when they are within 1 °C of the whole degrees in the report. Join origin/airport-snow-count too, without its __pycache__ file, or drop the path from the comment.
