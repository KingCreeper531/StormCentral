# snow-by-the-airport-2 (86e507efc): reader and doubter, December 28

# Reader: snow-by-the-airport-2 (86e507efc), second reader

I read the whole difference (21 files), its callers, and RESULT.md, the RULE files and fresh.txt on origin/airport-snow-count.

GRID: 480,096 made-up cases ran through the real wordNear, withAirport, quietHeading, rainHeading and readingWords, live version beside new. The word for now changed in 31,470.
- No freezing rain or thunder word was lost, in any case.
- Most changes go from "Rain or snow" to snow, or to rain and snow, with an airport at 1 °C or less and a report 21 to 60 minutes old. That is what was counted.
- "Snow" never stood where an American airport reports freezing rain nearer. It does stand where a newer freezing rain report is further off (tried at 18 and 30 km). There live said "Rain or snow", so neither version names the ice on Daily; Radar names it.
- An older, nearer snow report does beat a newer rain report further off (first finding).

REAL REPORTS: I loaded winter 2022/23 again and split off what RULE-2022 had not. Newer rain at another airport within 40 km did not make the older snow report worse: 82 of 100 against 85 overall. No limit was moved after its count.

WORDS: I opened the real Daily page with invented feeds at 320, 412 and 1280 px, in English and Spanish, some at 200% text.
- "Rain or wet snow" stands in the line under the temperature, the heading and the rain chart's title, and translates.
- By reading the code, the widgets, tray and notifications use the raw forecast and never show it.
- Radar's "Rain or snow here now" means the same, so it is no contradiction.

WINTER ROW: 40,000 random alert lists in both languages went through openingState, iceThere and OtherAlerts, with 0 faults.
- Nothing was lost or doubled, neither of the two rows was pushed out, there was never more than one extra row, and "N more" was right.
- What moves one line down inside the hidden part was hidden before too.
- Nothing was cut off or ran over the edge in the pictures I looked at (320 and 412 px, Spanish at 200%, desktop). The row opens its alert.

SIZES: measured 119.50, 418.37 and 158.21 KB, as named. ice-there.ts is 0.12 KB and lib/snow.ts 0.19 KB. Radar carries 0.03 KB for a row it never shows. Nothing large is there without need.

TESTS: scripts/first-load.test.ts and 78 files around the changed code (799 tests) pass.

NOT CHECKED: a production build; a real phone or screen reader; the live app with real feeds; Radar's sentence on the page itself (only through its function); Canada's page in a browser; how late airport reports really reach the app (I assumed 7 minutes, asked every 5); how often Canadian stations are right.

My worktrees, server and files are removed. No branch was changed and nothing was pushed.

## (misleads a little) Canada: a station's freezing rain is still not told where the forecast has more than 2 °C, though its snow now counts by the station's own air

Already so in live, not made worse here. Station 5 km away, "Freezing rain" 10 minutes ago, own air -0.5 °C, forecast 2.5 °C with rain: Daily says "Light rain now." and Radar "Light rain here now.", with no word of ice. The same report from an American airport gives "Freezing rain now" (iceHere). stationWord in src/lib/aviation/word.ts adds only `snow: "either"`, and stationNear drops freezing rain through fits(true, temp). Now that the station's air is known, the milder kind counts by it and the more dangerous one doesn't.

**Proposed:** Next, not before this goes live: in stationWord and stationNear let freezing rain count by the station's own air as iceHere does (within 16.1 km, up to 0.56 °C), and add a test with a forecast of 3 °C.

## (misleads a little) For some minutes each hour the page falls back to "Light rain now", and the winter row leaves with it

The word ends 60 minutes after the report, and the next hourly one arrives a little later. Simulated minute by minute (report known after 7 minutes, asked every 5): "Light snow now" with the row until +60, "Light rain now" without it from +61 to +69, then both back, every hour. The same happens with "Freezing rain now". The word does this in live too; new is that the advisory's row goes and comes and moves the page by about 44 px. Before this branch the snow word already changed after 20 minutes, so the word itself is steadier now.

**Proposed:** Hold the row until 75 minutes after the report (REPORT_MS) or until a newer report without snow or ice. For freezing rain, consider holding the word as long, since taking it back for want of a report talks it down.

## (small) A snow report 21 to 60 minutes old beats a newer one of rain from an airport further off

Airport 5 km away with -SN at 0.5 °C, 25 minutes old; another 8 km away with -RA, 3 minutes old; forecast 1.5 °C and rain. Live: "Rain or snow now.", Radar "Rain or snow here now." New: "Light snow now.", Radar "Snow here now." The same up to 59 minutes. In the real reports of winter 2022/23 this was no worse than usual: snow at the place in 82 of 100 (53 to 93; 67 looks, 11 days, 9 places) against 85 (78 to 90; 453 looks) for all reports that old. Where the airport with the newer rain was 20 to 40 km away it was 69 (45 to 89; 32 looks).

**Proposed:** None needed by the count. For more caution, keep "Rain or wet snow" where a report over 20 minutes old stands against a newer one of rain without snow. Write that rule down before counting it.

## (small) The hour list's "Now" says "Rain" beside "Rain or wet snow now" or "Light snow now"

Seen on the real page at 412 and 1280 px: heading "Rain or wet snow now, over by midnight.", and right below "Now 36°" with a rain drop, read aloud as "Rain", "Lluvia" in Spanish. withNowWord changes only f.current, not the hour called "Now". Already so in live, but it now stands beside plain "snow" for up to an hour instead of 20 minutes.

**Proposed:** Give the hour called "Now" the page's word, as withReported already does for a report beside a dry forecast.

## (small) Two names for the same thing on one page: "Rain or wet snow now" and "Heavy rain or snow until"; "Light snow now" and "Light rain or snow until"

rainHeading takes the new name only when it uses the code's own label. With heavy rain or a changing strength it uses FORCE.mix: "Rain or wet snow now." stood over "Heavy rain or snow until at least …" in 2,835 grid cases. With snow the chart's title says "Light rain or snow until at least 9:30 PM" under "Light snow now, over by midnight.", as in live. The meaning doesn't clash.

**Proposed:** Use "wet snow" in the FORCE.mix words for code 69 too, or leave it.

## (small) The tile reads "Rain still to come: 0.16 in as water", also "0.00 in as water"

Seen with an airport's snow and a forecast of 2.4 °C: "Rain still to come / 0.16 in as water / 99% chance, 0.25 in all day". `snowy` is now true by the page's word, but the label goes by `frozen` (an hour at 2 °C or less), so rain is said to be "as water". With almost nothing to come it reads "0.00 in as water".

**Proposed:** In src/components/daily/conditions-panel.tsx take the label "Rain or snow still to come" also when snowsNow(f), and leave out "as water" when the amount shows as 0.

## (small) Canada: Daily can say "Rain or wet snow now" while Radar says "Light rain here now"

2,012 grid cases, for example a station 5 km away with light snow at -0.5 °C and a forecast of 1.5 °C with rain. Radar takes the airports' temperature away in Canada and asks the station only where no radar is near (src/hooks/use-radar-reading.ts). Before this branch both said rain. Daily's new word is the truer one.

**Proposed:** Let Radar's sentence take the station's word too, or say in ARCHITECTURE.md that it doesn't: "Radar's sentence follows it" isn't true there.

## (small) From 20 km on, with 2 to 3 °C at the airport and 3 to 4 °C in the forecast, "Rain or wet snow" is weaker than its count suggests

RULE-2022 counted 2 to 3 °C from 20 km on as one group: 42 of 100 (28 to 55). Split by the forecast, in the same winter: 52 (35 to 65) where it had 1 to 3 °C, and 23 (10 to 46; 219 looks, 27 days) where it had 3 to 4 °C, so rain in 77 there. The "or" stays true. This split was made after looking, so it proves nothing by itself.

**Proposed:** Leave the limit as it is. If anybody wants it narrower, write the rule first and count it on a winter nobody has looked at.

## (small) The list of what the winter row may not push down leaves out dangers without "Warning" in their name

KEEPS in src/components/daily/ice-there.ts goes by /Warning$/ and three watches. In 26 of 40,000 random lists the row was shown while a "Local Area Emergency" was hidden, and also beside a hidden Hurricane, Storm Surge or Tsunami Watch. They were hidden before as well and still count in "N more"; with snow they are very rare.

**Proposed:** Use alertCategory(event) === "warning" or isOrder(event) in place of /Warning$/. Along the way, EITHER_C in src/lib/aviation/now.ts needn't be exported.

# The doubter: each finding tried again

## Canada: a station's freezing rain is still not told where the forecast has more than 2 °C, though its snow now counts by the station's own air

real: True; newInBranch: False; blocks: True

Reproduced through wordNear on both trees, with identical results. Station 5 km away, "Freezing rain" 10 min old, own air -0.5 °C, Open-Meteo forecast with rain: at 1.9 and 2.0 °C Daily says "Freezing rain now"; at 2.1, 2.5 and 3 °C it says "Light rain now". The same report from an American airport gives "Freezing rain now". It is worse than the reader wrote in two cases. (a) With a dry American airport 20 km away the page says "Light rain possible now. Nothing was falling at ... airport", while Canada's own station 5 km away has freezing rain. (b) Beside a dry forecast of 2.5 °C the page doesn't mention the ice at all, where the American case names it. When Environment Canada's own forecast stands in (source eccc), it is right. I say it blocks because by your measure somebody is misled about ice, for as long as it lasts. But live does exactly the same, so holding the branch back protects nobody: it is a reason to take the small fix along, not to keep the old version.

**Smallest fix:** In src/lib/aviation/word.ts add: const iceAt = (s: StationNow) => s.code != null && isIceCode(s.code) && s.km <= HEARD_KM && (s.tempC ?? Infinity) <= FREEZES_C. In stationNear skip the fits() refusal when iceAt(s). In stationWord add ...(iceAt(s) && { ice: true }). No other file is needed: wordNear then puts it first and drops the dry airport by itself. Tried: 2.1, 2.5 and 3 °C, the dry-airport case and the dry forecast all name the freezing rain; without the station's own temperature nothing changes. 807 tests around it and tsc pass. Add tests at a 3 °C forecast, with a dry American airport nearby, and beside a dry forecast. This cures Daily only; for Radar see the Canada finding on Daily and Radar.

## For some minutes each hour the page falls back to "Light rain now", and the winter row leaves with it

real: True; newInBranch: True; blocks: False

Reproduced minute by minute (report known after 7 min, asked every 5): word and row until +60, "Light rain now" without the row from +61 to +69, both back at +70, every hour. It is 14 minutes when the server's 5-minute copy adds up. Freezing rain does the same, also with a forecast of 0.5 °C. The word's gap is in live too, minute for minute; only the row coming and going is new. Two corrections. (1) "Every hour" is the worst case. In the real reports of winter 2022/23 (144 airports) the newest known report was older than 60 min in 2 to 4 of 100 minutes with snow and 2 to 4 with freezing rain, because extra reports come in between. (2) The page doesn't jump with exactly one hidden alert, as at Mount Pocono: the row takes the place of the "1 more" button, both at least 44 px high. It moves only with two or more hidden. Nothing about the row hides more than live does, so it doesn't block. The ice word that goes for want of a report does talk ice down for those minutes, and is worth curing.

**Smallest fix:** For ice only, let the word live as long as the page already tells of a report (REPORT_MS, 75 min). In nowWord use near.ice.minutes <= REPORT_MS / 60_000 instead of 60; in withAirport use REPORT_MS instead of OLDEST_MS when isIceCode(word.code). Tried: no gap left for freezing rain, all tests pass. The 60 minutes were counted for reports in general, so write the rule down before counting it. A first look, not a proof: after a report of freezing rain or drizzle the next one 55 to 75 min later had it again in 87 of 100 (118 cases). For snow leave the word at 60 minutes; if the row's coming and going bothers anybody, hold only the row for 15 minutes in stage.tsx (not tried).

## A snow report 21 to 60 minutes old beats a newer one of rain from an airport further off

real: True; newInBranch: True; blocks: False

Reproduced on both trees: -SN 5 km away at 0.5 °C and 25, 40 or 59 min old, -RA 8 km away and 3 min old, forecast 1.5 °C with rain. Live: "Rain or snow now" and "Rain or snow here now". Branch: "Light snow now" and "Snow here now". Up to 20 min both say snow, from 61 min both say rain. I fetched the 2022/23 reports again; the rule's own numbers came out exactly as in RESULT.md (84, 84, 70, 45, 42). All reports of 20 to 60 min that the page calls snow: right in 85 of 100 (77 to 90; 459 looks). With a rain report up to 20 min old further off: 74 (54 to 89; 34 looks, 10 days). My cut is narrower than the reader's (82 of 67 looks), and both are too small to decide. The rain airport was within 20 km in only 6 of those looks, on 2 days, so the reader's exact example is hardly counted at all. When the word is wrong it says snow where it rains, which is the careful side, so nobody is misled into thinking a road is safe.

**Smallest fix:** None needed before going live. For more caution: in snowHere or nowWord give "either" where the snow report is over 20 minutes old and a newer one of rain without snow stands within 40 km. Write that rule first and count it on a winter nobody has looked at (2025/26).

## The hour list's "Now" says "Rain" beside "Rain or wet snow now" or "Light snow now"

real: True; newInBranch: False; blocks: False

Reproduced by rendering HoursChart on both trees: heading "Rain or wet snow now" or "Light snow now", and in the list "Now, 36°, Rain" with the icon rainy-1.svg. The same stands under "Freezing rain now" ("Now, 37°, Rain"), in live too, which the reader didn't mention. New is only that it can stand beside plain "snow" for up to an hour instead of 20 minutes. The heading above it is right and much larger, so nobody is left without the word. It is still the first of these small ones I would cure, because of the ice.

**Smallest fix:** In src/components/charts/hours-chart.tsx: const code = k === 0 && f.current?.falls ? f.current.code : f.hourly.code[fallsIn(f, i)]. Tried: "Now" reads "Rain or wet snow" or "Snow" with its icon, all tests pass (the ?. is needed, three tests have a forecast without `current`). Don't put the word into hourly.code as the reader suggests: the chart's title is made from it, and doing that broke 4 tests in now-word.test.ts. What opens on a tap on "Now" (hourDetail in lib/weather/forecast-detail.ts) reads the same hourly code and needs the same line.

## Two names for the same thing on one page: "Rain or wet snow now" and "Heavy rain or snow until"; "Light snow now" and "Light rain or snow until"

real: True; newInBranch: True; blocks: False

Reproduced. "Rain or wet snow now" stands over "Heavy rain or snow until 1:30 AM" with heavy amounts, and over "Light rain or snow" or "Rain or snow" when the strength changes. The wet-snow half is new: in live the heading said "Rain or snow", the chart's own words. In a small grid of mine 18 more of 336 pages have two names than in live (246 against 228). "Light snow now" over "Light rain or snow until" is the same in live, and there it is right on purpose: the hours after are too warm for snow. I didn't repeat the reader's count of 2,835, only that it happens. Both names mean the same, no danger is lost, and "heavy" is still said.

**Smallest fix:** Leave it. If wanted: in rainHeading use "Light rain or wet snow", "Rain or wet snow" and "Heavy rain or wet snow" in place of FORCE.mix when the word for now is 69, with their Spanish words. Not tried.

## The tile reads "Rain still to come: 0.16 in as water", also "0.00 in as water"

real: True; newInBranch: True; blocks: False

Reproduced by rendering ConditionsPanel. With an airport's snow and a forecast of 2.4 °C the branch reads "Rain still to come / 0.16 in as water / 99% chance, 0.25 in all day", and with almost nothing to come "0.00 in as water". Live reads "Rain still to come / 0.16 in". The label is the same in live, only "as water" is new beside it. With a forecast of 1.8 °C the label is already "Rain or snow still to come". It is odd to read, but the figure is right, and "as water" keeps it from being taken for a depth of snow.

**Smallest fix:** In src/components/daily/conditions-panel.tsx: `frozen || snowsNow(f) ? t("Rain or snow still to come")`. Tried: every one of these pages then reads "Rain or snow still to come", tests pass, and the Spanish words exist already. "0.00 in as water" needs a second small condition: leave out "as water" when the shown amount is 0 (not tried).

## Canada: Daily can say "Rain or wet snow now" while Radar says "Light rain here now"

real: True; newInBranch: True; blocks: False

Reproduced through the real useRadarReading hook for Ottawa: station 5 km away with light snow at -0.5 °C, forecast 1.5 °C with rain. Daily says "Rain or wet snow now", Radar "Light rain here now." In live both say rain. Radar is unchanged and Daily has become truer, so the two disagree but nobody is worse off. The station is asked only where no radar is near (enabled: !near), so ARCHITECTURE.md's "Radar's sentence follows it" isn't true in Canada. The same gap holds something graver that the reader didn't name, already in live: Radar never tells of a Canadian station's freezing rain where a radar is near. With freezing rain 5 km away it said "Light rain here now." at forecasts of 2.5, 1.5 and even 0.4 °C, while Daily says "Freezing rain now" up to 2 °C. That is no fault of this branch, but it misleads about ice and should be the next piece of work after the first finding.

**Smallest fix:** For this branch one sentence in ARCHITECTURE.md: in Canada Radar's sentence doesn't take the station's word where a radar is near. Next, for the ice: ask the station in useRadarReading also when `near`, and where it has freezing rain that counts put its own sentence ("Freezing rain at Ottawa airport, 3 mi away, 10 min ago.") before the picture's, as withIce does. Not tried.

## From 20 km on, with 2 to 3 °C at the airport and 3 to 4 °C in the forecast, "Rain or wet snow" is weaker than its count suggests

real: True; newInBranch: True; blocks: False

Counted again on winter 2022/23 from freshly fetched reports; the rule's group came out exactly as written: 42 of 100 (28 to 55; 1,079 looks, 64 days). Split by the forecast: 50 (35 to 64; 741 looks, 48 days) at 1 to 3 °C, and 24 (11 to 45; 244 looks, 33 days) at 3 to 4 °C, with rain alone in 76. The reader's 52 and 23 are the same within the range. New: live gave the forecast's word there, since its limit from 20 km on was 2 °C. RULE-2022 asks for snow in 25 of 100 or more for "Rain or wet snow", so by itself this corner would just miss it. But the split was made after looking and the range goes up to 45, so it proves nothing. The sentence says "or" and stays true, and it errs towards snow.

**Smallest fix:** Leave the limit: moving it now would break the rule that a limit isn't moved after its count. At most add half a sentence to the comment on snowHere, that the 42 from 20 km on comes mostly from forecasts of 1 to 3 °C. Whoever wants it narrower writes the rule first and counts another winter.

## The list of what the winter row may not push down leaves out dangers without "Warning" in their name

real: True; newInBranch: True; blocks: False

Reproduced with 40,000 random lists that all hold a Winter Weather Advisory: the row was shown in 14,792. Beside it were hidden a Local Area Emergency in 71, a Child Abduction Emergency in 69, a Hurricane Watch in 155, a Storm Surge Watch in 378 and a Tsunami Watch in 222. The most frequent is one the reader didn't name: a Civil Emergency Message in 681. The app ranks it as a statement, so it always stands behind the advisory. All of them are hidden in live too and still count in "N more"; the row only stands above that button. With real snow such lists are very rare, and nothing that was visible is hidden now. EITHER_C is indeed used only inside src/lib/aviation/now.ts.

**Smallest fix:** In src/components/daily/ice-there.ts add to the test, don't replace it: isOrder(a.event) || KEEPS.test(a.event), with isOrder from @/lib/alerts. Tried: Local Area Emergency and Civil Emergency Message go to 0, tests pass. The reader's version, alertCategory(event) === "warning" in place of /Warning$/, would lose the marine warnings (Storm, Gale, Hurricane Force Wind, Heavy Freezing Spray), whose category is "marine". For the watches add Hurricane, Typhoon, Tropical Storm, Storm Surge and Tsunami to the names in KEEPS (not tried). Taking `export` off EITHER_C is cosmetic.
