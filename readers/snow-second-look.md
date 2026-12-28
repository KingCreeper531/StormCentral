# The snow fix, second look by two

# Reader: READY

Checked: 272b4c45b against main e1892ae7d. Data: aviationweather.gov's file of 22:04 UTC on December 28 (2,213 usable US airports), its API for the 3 hours before, and IEM's reports from 278 airports (New England to West Virginia, and southern Minnesota with its neighbors) for 06 to 22 UTC. IEM refused once and I repeated it.

VERDICT: in no case I ran does the branch say anything worse than main. In nearly all the differing cases the new word is better.

78 PLACES, run through the app's own `parseAirportsNow`, `wordNear`, heading, rain line and Radar sentence. Forecasts were made up: light rain at 34, 36, 38, 41 and 46 °F, and one dry at 38 °F. I ran each with reports 5 to 14 minutes old and again 28 minutes later.
- Main says "Light rain now" at all of the following except Evans Mills and Carthage at 34 °F, where it already says "Freezing rain".
- Now "Light snow", airport has -SN at -2 to 0.7 °C, better: Saranac Lake, Lake Placid, Massena, Potsdam, Watertown, Oneonta, Olean, Wellsville, Somerset, Rangeley, Albert Lea, Mount Shasta, Kodiak, Adak, Cornwall ON, Stanstead QC. Tupper Lake (28 km away), Oakland MD ("Snow", from +SN) and Brockville change only at 34 and 36 °F.
- Now "Rain or snow", better or at least more honest: Mount Pocono (-SN at 1.7 °C), Ogdensburg, Norwich, Hamilton, Binghamton, Ithaca, Bradford, DuBois, Johnstown, Newport VT, Northfield, Bangor (-RASN). All the "Light snow" places turn into this once their report is over 20 minutes old.
- Now "Freezing rain" at 36 to 46 °F too: Evans Mills and Carthage (Fort Drum really had -FZRA at 0.3 °C). Better, and it is the more dangerous word.
- Same as main: Bedford and Pottsville (the airport's snow is over 3 °C at the town's height), Gouverneur, and all 22 cold-rain places such as Burlington, Plattsburgh, Stowe, Albany, Scranton and Cortland. Harvey ND has no usable report and Montreal had no station in my data. The 16 ordinary places are also the same.
- Dry forecast: 13 places now name the snow, and Evans Mills and Carthage the freezing rain, where main says "Little chance of rain".
- Radar follows Daily. At Watertown it still names the freezing rain first.

ALL US AIRPORTS at 22:04 (a town 9 km away, forecast 5 °C above the airport's own air): 29 words change, all beside snow or freezing rain, none beside rain.

WAS THE NEW WORD TRUE ALL DAY?
- I took the page's word at ten to each hour, with a 38 °F forecast, and compared it with the same airport's next report. "Snow" was right 116 times of 120 (4 were rain). "Rain or snow" 69 times: 57 snow, 11 rain, 1 mixed. Main said "Light rain" in all of them.
- I also left each airport out and judged it by its neighbors 20 to 40 km away, forecast 34 or 36 °F: "snow" was right 49 times of 60. At 38 °F and more, nothing changes there.

ON A PHONE-SIZED PAGE (390 x 844, development mode, real airport answers and real NWS alerts, forecast made up at 38 °F, English and Spanish):
- Potsdam: Winter Weather Advisory on top, "Light snow now, over by 11 PM", snow icon, then "Light rain or snow until at least 8 PM", no total amount.
- Mount Pocono: "Rain or snow now", and the Flood Watch line stays.
- Albany: unchanged "Light rain now", "Rain until 11 PM", "About 0.4 in more".
- Evans Mills, English only: "Freezing rain now".
- Spanish is correct, and nothing overlaps or is cut off.

NOT CHECKED: a real Open-Meteo forecast; the Radar page on a screen (only its sentence, with a made-up picture); a real Canadian station's answer; a thunderstorm or strong echo beside snow (none tonight); the phone app and the widget; the whole test suite and a build. The towns' heights are from memory, to within some tens of meters. Under 20 km almost no pairs of airports could be tested against each other.

My server is stopped, both of my worktrees and the data are removed, and nothing was changed or pushed.

## (misleads a little) The bars under "Light snow" still show melted water as plain inches

Seen on the page for Potsdam (forecast 38 °F, airport -SN at 0 °C). Under "Light rain or snow until at least 8 PM" stand bars of 0.02 with "Inches every 15 min" (Spanish: "Pulgadas cada 15 min"). Further down stands "Rain still to come 0.38 in". As snow that is roughly ten times as deep. The branch takes away the sentence with the amount, but not these two. The app has the right words for it, "Inches of water every 15 min", but `snowIn` looks only at the forecast's own snowfall, which is 0 here. The figures are the same on the live version, where the page says rain. The old pattern is also there at 33 °F and below. So it doesn't hold the branch up, but it is what was left of the first finding of the last reading.

**Proposed:** TRIED, works; TypeScript is clean. In src/components/charts/rain-chart.tsx: `const { falls, code } = f.current;` and `snowIn(...) || (falls && code != null && code >= 68 && code <= 77)`. Potsdam then says "Inches of water every 15 min" and "Pulgadas de agua cada 15 min", and Albany's rain page keeps "Inches every 15 min". Not tried: the same condition for `snowy` in conditions-panel.tsx, so that it says "0.38 in as water".

## (small) The hour list still shows rain under "Light snow now" and "Freezing rain now"

Seen on all four places in English and on the three I opened in Spanish. The hour called "Now" has the rain icon and "% is the chance of rain", while the big icon and the headline above say snow, rain or snow, or freezing rain. At Evans Mills "Freezing rain now" also stands beside a large 38°. It is known from the last reading, and the live version has the same pattern near freezing. The headline and the alert above it are right.

**Proposed:** Nothing for tonight. Later, give the hour called "Now" the word's own code, as `withReported` already does for a cloud.

## (small) With a dry forecast, snow at an airport over 1 °C is still left out

Mount Pocono with a dry forecast at 38 °F: "Little chance of rain for the rest of the day", while the airport 1 mile away reports -SN at 1.7 °C. With rain in the forecast the same page now says "Rain or snow now". The same happens at Ogdensburg, Norwich, Hamilton, Ithaca and Newport VT. It is word for word what the live version says, so nothing gets worse. It follows the branch's counted rule (up to 1 °C beside a dry forecast).

**Proposed:** Nothing for tonight. Later, count whether something fell at the place when the airport within 10 km had 1 to 3 °C. If so, name the report there too ("Light snow at Mount Pocono airport, 1 mi away").

## (small) Two different ends for the same snow

The headline says "Rain or snow now, over by 11 PM", and the rain part under it "Rain or snow until at least 8 PM". A page with rain says 11 PM in both. Both sentences are true, and the live version already does this for freezing rain (Evans Mills at 34 °F). It comes from the hours after now being plain rain.

**Proposed:** Nothing for tonight.

# Reader: NOT YET

I ran main e1892ae7d and branch 272b4c45b side by side, each in a worktree of my own (now removed). I used the real functions: wordNear, nowWord, withAirport, withReported, quietHeading, rainHeading, rainTotal, nextRain and readingWords, in English and Spanish, with the kind of danger the screen reader gets. That was 516 written cases, 56 cases of snow turning to rain, and 4,800 random ones. All forecasts, airports and stations were made up. The real data was one request to aviationweather.gov (400 reports) and one to mesonet.agron.iastate.edu (20 northern airports, December 2025 to March 2026).

IN SHORT: the fault itself is cured. Burlington at 38 °F with -SN at 33 °F two miles away now says snow in every sentence. One thing must be cured first: heavy rain that comes after the snow is no longer said anywhere in these sentences, and live says it.

WHAT CHANGED (live ==> branch) AND MY JUDGMENT

1. Burlington 38 °F, -SN 33 °F, 2 mi. GOOD.
- First line: "Light rain now." ==> "Light snow now."
- Title: "Rain until at least midnight" ==> "Light rain or snow until at least 6:45 PM"
- Amount line: "About 0.4 in more..." ==> gone
- Radar: "Light rain here now." ==> "Snow here now."
- Spanish: "Lluvia ligera ahora." ==> "Nieve ligera ahora."
- Screen reader's kind: rain ==> snow

2. Age of the report.
- 5, 19 and 20 minutes: snow. 21 to 60 minutes: "Rain or snow now". 61 minutes and more: as live. GOOD.
- Dry forecast: named up to 15 minutes. After that "Dry for the rest of the day" stands, as on live.

3. Distance.
- 19.9 km with a forecast of 2.9 and 3.1 °C: snow.
- 20.1 km: snow at 2.9 °C, as live at 3.1 °C. 30 km at 4.5 °C and 38 km at 85 °F: as live. GOOD.
- Under 20 km there is no upper limit (3 mi with an 85 °F forecast says snow), as the rules say.

4. Air at the airport.
- Up to 1.0 °C: snow. 1.1 to 3.0 °C near, and 1.1 to 2.0 °C far: "Rain or snow". Above that, or temperature missing: as live. GOOD.

5. Height.
- +499 m at -2.5 °C and -499 m at 4 °C count. +-501 m: as live. Height unknown: counts. GOOD.

6. Freezing rain within 10 mi.
- Dry forecast: "Dry for the rest of the day." ==> "Freezing rain at Plattsburgh airport, 6 mi away, 9 min ago."
- Rain forecast: "Freezing rain now."
- -FZRA beside -SN: the ice wins.
- 17 km, no temperature, or +3 °C at the airport: as live. GOOD.

7. Canada, Daily.
- Windsor's station with rain 5 mi away beats US snow 21 mi away.
- A nearer US airport beats the station, and a silent station lets the airport count.
- Freezing rain and thunder keep their place. Niagara Falls, Ontario is right too. GOOD.

8. Radar storms.
- Strong storm over the place, "may be here about", our own track, and Daily's thunder: word for word as live. GOOD.
- Hail in a storm that is on its way: see the finding.

9. Kinds of report at 3.3 °C.
- -SNRA, -RASN, -SNPL: "Rain and snow now", Radar "Rain or snow". GOOD.
- UP and GR: as live. TSSN: Daily as live, and Radar only adds "Snow here now." and keeps its thunder sentence.
- PL and GS on Radar: see the finding.

10. Heavy rain forecast now, airport -SN: "Heavy rain now." ==> "Light snow now.", "Heavy rain until" ==> "Rain or snow until". The contradiction is gone, but so is "Heavy at times.".

11. Rain airports only: nothing changed in 80 cases (8 kinds, 5 temperatures, 2 distances). In 1,200 random cases without reported snow, 26 changed. All of those I read had snow or mixed snow in the forecast itself.

12. Forecast up to 0 °C, plain snow: the written cases are the same. From 0.1 to 1 °C only the amount of melted water goes. GOOD. Mixed reports DO change: see the finding.

13. No airports: dry, drizzle, rain, showers, freezing rain and thunder are the same at five temperatures. A snow code loses the melted inches. GOOD. "Rain and snow" gets the title "Rain or snow until at least midnight" instead of "Rain and snow until at least 6:45 PM". Fine.

14. No temperature in the forecast: -SN loses the amount and gets "Light rain or snow until". -RASN says "Rain and snow". Fine.

15. Anchorage: rain with PANC -SN says snow, 1.7 °C says "Rain or snow", -5 °C snow is as live, and freezing rain is now named beside a dry forecast. GOOD.

REAL REPORTS: the temperature read from all 400 fits the site's own to about 0.5 °C. The Okinawa example from the readers' file gives 13 °C, as it should.

TESTS: with my fixes, 377 of 378 tests in 24 test files pass and TypeScript is clean. The one that fails expects no result at all, where the fix now gives an empty one.

NOT CHECKED: the untouched branch's own test suite, a build, eslint, a browser or phone, the rendered page, the widget, the moving sky, the hour list, the drive page, real forecasts, a real Canadian station's answer, real radar pictures, and how often a forecast has heavy rain right after an airport's snow.

## (blocks) Heavy rain that comes after the snow is no longer said: "Heavy rain from 5 PM" becomes "Snow until at least 6:45 PM"

NEW, and worse than live. In each case light rain is forecast now, 12 mm an hour from 5 PM, and the airport 2 mi away has -SN at 0.6 °C.

1) Forecast 1 °C now and 46 °F from 5 PM. Live already says "Light snow now" here.
- Live: "Heavy rain from 5 PM EST" and "Heavy at times. About 4 in more by midnight EST, usually no more than 6 in."
- Branch: "Snow until at least 6:45 PM EST" and no second line.
- Spanish: "Lluvia fuerte desde las 5 p.m." becomes "Nieve al menos hasta las 6:45 p.m."

2) Forecast 3.3 °C: "Heavy rain from 5 PM EST" becomes "Rain or snow until at least 6:45 PM EST", and the second line is gone.

The first line of the page doesn't name heavy rain either. With a Flood Watch only the general flood sentence stays, and "It may be heavy at times." is gone.

In 1,200 random cases with a forecast up to 1 °C and snow at an airport, "heavy" disappeared completely in 334, and in 297 of 1,200 with a warmer one. My random forecasts had far more heavy rain than real ones.

CAUSE: in rainHeading (sentences.ts) `heavy` is switched off for all three hours, not only for the hour in which the airport's word counts. And rainTotal returns nothing at all under snow. The readers' file had warned about exactly this: 'Leave "heavy" in the title'.

HOW OFTEN: rare. At 20 northern airports from December 2025 to March 2026, heavy rain followed within 3 hours after 1 of 4,356 snow reports near freezing. It still breaks both rules: the more dangerous word gives way, and live said it.

**Proposed:** TRIED, works: every one of these cases says "Heavy rain from 5 PM EST" and "Heavy at times." again, without inches.

src/lib/weather/sentences.ts, rainHeading:
- const heavy = (x: { from: number; mm: number }) => intensityOf(x.mm) === "heavy" && !(theirs && x.from < now0[0]!.to);
- const firstHeavy = q.findIndex(heavy); let peak = wettest(theirs && firstHeavy > 0 ? firstHeavy : 0, q.length); const isHeavy = heavy(q[peak]!);
- call heavy(q[k]!) and heavy(q[peak]!) in `same` and `own`
- const force = theirs && !isHeavy && !(...)

src/lib/weather/rain-total.ts:
- if (end == null) return nothing; const snows = !!falls && code != null && (isSnow(code) || code === 68 || code === 69);
- add `|| snows` to `careful` and `snows ||` to the condition that makes `amount` null

The test "has no melted inches that read as its depth" then has to expect force and total null instead of null.

## (misleads a little) "Snow until at least 6:45 PM" while the forecast has rain at 46 °F from 5 PM

NEW between 1.1 and 2 °C, and on live already up to 1 °C. Forecast 1.5 °C now, 8 °C with moderate rain from 5 PM, airport -SN at 0.6 °C 2 mi away.
- Live: "Rain until at least midnight EST"
- Branch: "Snow until at least 6:45 PM EST", right beside "46° by 5 PM EST."

The same happens with 4 °C later. With 2.5 or 3.3 °C now it correctly says "Rain or snow until".

CAUSE: in rainHeading, `turns` looks only at the temperature of the first hour (spell[0]). The comment above it says that an airport's snow isn't taken into hours too warm for it.

**Proposed:** TRIED, works. In `turns`, look at every hour: (first === "snow" && spell.some((h, k) => kinds[k] === "rain" && precipKind(f.hourly.temp[h.i]) === "rain")). The title is then "Rain or snow until at least 6:45 PM EST". Nothing else changed in my 516 cases.

## (misleads a little) At 27 °F, "Heavy snow now" becomes "Rain and snow now" when an airport has mixed snow, even snow with ice pellets and no rain

NEW, against the rule that nothing may change with a forecast below 1 °C. Forecast -3 °C (27 °F), airport 2 mi away.
- Heavy snow forecast, -RASN: "Heavy snow now." becomes "Rain and snow now, heavy snow from 4 PM EST."
- Snow forecast, -RASN: "Snow now." becomes "Rain and snow now."
- -SNPL, +SNPL and -PLSN: "Light snow now." or "Snow now." becomes "Rain and snow now.", although no rain is reported.

By the code this counts for airports up to 40 km away.

CAUSE: `isMixed` counts ice pellets as rain, and in `nowWord` a mixed report always counts as soon as the forecast is cold (fitsSnow).

HOW OFTEN: rare. Of 20,983 snow reports at 20 northern airports last winter, 43 were snow with ice pellets (35 of them at 0 °C or colder), and 14 were snow with rain at 0 °C or colder.

**Proposed:** TRIED, works: up to 0 °C everything reads as on live again. In nowWord, src/lib/aviation/word.ts:
- fitsSnow(temp) ? (mixed && temp != null && temp > 0 ? "snow" : null) : snowHere(...)
- const rain = mixed && !snow && !fitsSnow(temp) ? ...

Not tried: leave PL out of `isMixed`, so that snow with ice pellets never says rain.

## (misleads a little) Radar still loses "hail likely" for a storm that is on its way

Finding 4 of the readers' file is cured for storms over the place, but not for those that come. Strongest echo (strength 4) 7 mi west, airport 9 mi away with -SN at 0.6 °C, forecast 3.3, 7.2 or 15 °C.
- Live: "Heavy rain, hail likely 7 mi west, moving toward you."
- Branch: "Heavy snow 7 mi west, moving toward you.", and the hail is gone from the danger too.

It is the same for one 19 mi away moving this way, and for one beside the place. It still counts as a storm.

CAUSE: in reading-words.ts the condition given to `kindAt` asks for `here`, `strongIn` and `strongMay`, but not for `coming`, `nearest` or `beside`.

HOW OFTEN: probably rare, since such an echo has to stand next to an airport with snow. I didn't count it on real pictures.

**Proposed:** TRIED, works: these cases read as on live again. In readingWords, add to the second argument of kindAt: || r.coming?.strength === 4 || (r.nearest?.going === "here" && r.nearest.strength === 4) || r.beside?.strength === 4

## (small) In Canada, Radar says snow while Daily says rain by the place's own station

Finding 3 is cured on Daily only.
- Niagara Falls, Ontario: own station light rain 10 km away, the US airport -SN at 0.6 °C 12 km away, forecast 3.3 °C. Daily says "Light rain now." Radar goes from "Light rain here now." on live to "Snow here now."
- Windsor at 1.5 °C with US snow 33 km away: "Rain or snow here now." becomes "Snow here now."

Radar's sentence doesn't know the Canadian station.

**Proposed:** NOT TRIED: in src/hooks/use-radar-reading.ts leave out the airports' tempC where warnedByCanada is true, so that Radar stays as on live there. It can follow later.

## (small) Radar no longer names ice pellets, and calls snow pellets snow while Daily says rain

Left over from finding 6. Forecast 3.3 °C, airport 2 mi away.
- PL: "Light rain here now. The airport at Burlington, 2 mi east, reports ice pellets." becomes "Rain or snow here now." The slick part is no longer said.
- GS and -SHGS: Radar goes from "Light rain here now." to "Snow here now.", while Daily keeps "Light rain now."

**Proposed:** NOT TRIED: in readingWords keep the airport's own sentence when its report has PL. Snow pellets can wait.
