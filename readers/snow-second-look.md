# The snow fix, second look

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
