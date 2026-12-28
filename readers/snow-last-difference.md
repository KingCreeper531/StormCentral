# The snow fix: only its last difference, 272b4c45b to aa8fdd0a6

# Reader: Snow fix: only the difference 272b4c45b to aa8fdd0a6

Names: a = 272b4c45b, b = aa8fdd0a6, live = origin/main e1892ae7d. I read the whole difference and ran the app's real functions of all three side by side, in English and Spanish. Every number below is a count of made-up grid cases unless it says real reports.

WHAT RAN
- Daily grid (wordNear, headline, until sentence, rain total): 2,342,592 cases per version. It has all the reports, airs, forecasts, distances and ages from the task, the airport level and 400 m higher or lower, and forecast source normal and eccc with six states of a Canadian station.
- Mixed hours (gaps, peaks, ice, storm or snow later, showers, no 15-minute amounts): 60,000 random cases per version.
- Radar grid (reportsNear, readingWords with kindAt): 2,540,160 cases per version. It has here = 4, strongIn, strongMay, storms arriving, passing or leaving, an arrival line and a rain alert.
- Real airport reports of Dec 28 (3,200 reports, 793 airports) at six times, around every airport and five towns by Fort Drum NY: 40,518 cases per version. The forecasts were made up (2.8, 3.6 and 5 C).
- Test files of the touched parts in b: 27 files, 394 tests, all passed.

THE HARD QUESTIONS
- Does "Freezing rain" disappear? Against live: no. 0 cases on the Daily grid, 0 in Radar, 0 with real reports. Two mixed-hours cases lost the word "Below freezing" from the headline, not freezing rain, and a does the same. Against a: yes, see finding 1.
- Does an amount in inches stand under a word of snow? No, 0 cases in English and Spanish (live: 40,608 on the Daily grid). Titles like "Light rain or snow until 9 PM" over an amount are as on live, when it rains now and snows later.
- Flood line: the same as live in every case.
- Strong storm, danger, thunder and freezing rain in Radar: never lost. "Hail likely" is lost only for storms that aren't coming, see finding 3.
- Thunder on Daily: only thunder with freezing rain (TSFZRA) now says "Freezing rain", the same as in a.
- Heavy rain in the US: title or force line always keeps "Heavy" where live has it in a title. Only the headline word gets weaker ("Rain or snow now" instead of "Heavy rain now"). a already does that within 20 km; b now does it at 20 to 40 km too, with a forecast of 3 to 4 C.
- "Dry" where live and a don't say it: 0 on the Daily grid.
- Spanish: the same results, and the sentences I read are right.

KINDS OF DIFFERENCE FROM a TO b
- Better: "Rain or snow until" is "Heavy rain or snow until" again, with "Heavy at times.", under a heavy forecast.
- Better: titles fit the headline ("Rain and snow until", "Snow grains until", "Light rain or snow until").
- Better: in Radar a strongest storm on its way keeps "Heavy rain, hail likely", and ice pellets or small hail alone read as on live.
- Equal or better: with snow at an airport 20 to 40 km away and a forecast of 3 to 4 C, the page says "Rain or snow now" without inches, instead of "Light rain now".
- Equal to live, less careful than a: freezing rain beside a place that is slightly warmer (finding 1).
- Slightly worse, rare: Canada while Environment Canada's own forecast stands in (finding 2), and hail in a passing storm (finding 3).
- No difference at all beside -RA, RA, +RA, UP, GS, GR, PL, TSSN, TSRA or no report in the US.

NOT CHECKED
- A browser or phone screen, a production build, the whole test suite, the Android widget.
- A real forecast (Open-Meteo refused today: daily limit reached) and a real Canadian station's answer.
- The use-radar-reading hook itself in Canada: only read, and its tests ran.
- In Radar: airports 400 m higher or lower, reports 19 and 61 minutes old, and a flash flood warning in force other than as the rain alert.
- Heights of the five towns by Fort Drum were typed in from memory.

My worktrees and files are removed. Nothing was changed in a branch and nothing was pushed.

## (misleads a little) Freezing rain at the airport next door is dropped again when the place lies a little lower

b counts an airport's freezing rain only if its air, corrected to the place's height, is at most 0.56 C (iceHere in src/lib/aviation/now.ts). a allowed 2 C. Real case, Dec 28, 21:58 UTC: Fort Drum NY (206 m) reports -FZRA at 0.3 C. For Evans Mills, 5 miles away and about 75 m lower, a says 'Freezing rain now'. b says 'Light rain now, over by 10 PM EST', or 'Dry for the rest of the day.' under a dry forecast. Live says exactly the same as b, so this doesn't block, and Radar names the airport's freezing rain in all three. It also flips: at 21:35 (0 C) b still said 'Freezing rain now' there. On the Daily grid 105,185 cases lose the word against a, 0 against live. Real reports of two winters speak against the tighter limit. In 82 looks at airport pairs within 10 miles, one had freezing rain and its air at the other's height was 0.56 to 2 C. Something fell at the other airport 66 times: 54 times ice, ice pellets, unknown precipitation, snow or rain at 0.56 C or colder, and only 12 times warmer rain. These looks are not sorted by what the forecast said.

**Proposed:** In iceHere take the colder of the airport's own air and the corrected one: Math.min(airport.tempC ?? Infinity, airAt(airport, elevM) ?? Infinity) <= FREEZES_C. Tried in my copy: Evans Mills says 'Freezing rain now' again, and no freezing rain is lost against b or live. One test then fails and would have to change, because it asks for the opposite on purpose: now-word.test.ts line 84, 'Not where it's warmer at the place's height'.

## (small) Canada, only while Environment Canada's own forecast stands in: heavy rain at a nearer US airport loses to 'Light rain' from a station further away

src/hooks/word-near.ts sets closer = 0 for source 'eccc', so the Canadian station's word beats every US airport's word that isn't dangerous, also a nearer one. Example: US airport 1 km away with +RA 5 minutes ago, station 12 km away with -RA. Live and a say 'Heavy rain', b says 'Light rain', while the sentence beside it still says 'Heavy rain at Town0 airport, 1 mi away, 5 min ago.' Without any snow report in play, 5,976 grid cases lose the word 'heavy' against live. It needs a place at the border and the stand-in forecast at the same time, and the heavy rain is still named on the page.

**Proposed:** Keep closer = 0 for the airports' air only, and compare the word by distance: theirKm = the station's km if its report is under an hour old, else Infinity; the station's word wins if theirs && !danger(ours.code) && (danger(theirs.code) || (ours.km ?? 0) > theirKm). Tried in my copy: the example says 'Heavy rain' again, no freezing rain is lost, and no further test fails.

## (small) Radar: 'hail likely' becomes 'Heavy rain or snow' for a strongest storm that passes by or moves away

readingWords in src/lib/radar/reading-words.ts counts an echo of strength 4 nearby or beside the place as a storm only if it is coming here (going === 'here'). If it moves past, moves away or its motion isn't known, and an airport reports snow, the text says 'Heavy rain or snow' or 'Heavy snow' where live says hail is likely: 39,204 grid cases. a already does this within 20 km; new in b are 6,336 cases with an airport 20 to 40 km away and a forecast of 3 to 4 C. Storms on their way keep their hail in b, which a had lost.

**Proposed:** Drop the going condition: [r.nearest, r.beside].some((e) => e?.strength === 4). Tried in my copy: 0 cases lose hail against live, all 40,104 changed cases read exactly as on live, and the Radar tests pass.
