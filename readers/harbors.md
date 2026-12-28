# Readers' findings: harbors

Verdict: NOT YET

## 1. (must) Harbor line goes silent when the sea's warning becomes a Tropical Storm or Hurricane Warning, and "Good" comes back

src/lib/feeds/water-alerts.ts: AT_SEA() lets through only events of the category "marine" plus Special Marine Warning. Tropical Storm Warning/Watch, Hurricane Warning/Watch and Typhoon Warning have other categories in lib/alerts, so they are thrown away at sea too.
Run through waterAlertsNear and the Angler page, zone 1 km off, warning in effect now:
- Small Craft Advisory -> "On the water off ..., Small Craft Advisory until 9:00 PM: it can be dangerous..."
- the same zone upgraded to Tropical Storm Warning -> [] -> page "Good", green, no line at all. Hurricane Warning: the same.
- Tropical Storm Warning in the near zone and a Small Craft Advisory in a zone 6 km off -> the page names only the Small Craft Advisory, the milder one from farther out.
This happens for real, for the water zones without any land zone (Iowa State warning archive): Philadelphia office Tropical Storm Warning 1005, Aug 20-22, 2025, coastal waters Manasquan to Fenwick Island (Hurricane Erin; Atlantic City, Cape May); Melbourne 1009, Sep 27-29, 2025, Flagler Beach to Jupiter Inlet 0-20 nm (Cocoa Beach); Miami 1009, the same days, Jupiter Inlet to Deerfield Beach; Charleston 1003, Jul 5-6, 2025, Savannah to South Santee.
Not checked: which other alerts (rip currents, high surf) those towns had on land at the time.

**What to change:** Let these names through at sea as well. The land's own list already has the town's copy under the same id and is said once, so the only new cases are the ones where the sea has it and the land doesn't. If a land zone's outline must not count as "on the water", tell the two apart by the zone code (AM, AN, GM, PZ, PK, PH, LM ...) or keep them only when the place's own list lacks the id. Test: Tropical Storm Warning at 1 km must hide the index; an upgrade from Small Craft Advisory must never remove the line.

## 2. (should) When the sea's list can't be had, the Angler page says "Excellent" in green under a real Gale Warning, without a word

src/hooks/later-queries.ts useWaterAlerts returns data?.alerts ?? NO_ALERTS: an error and "nothing out" look the same.
Browser, today, Port Townsend WA (Gale Warning until 4 PM):
- normal: "On the water off Port Townsend, Gale Warning until 4:00 PM: stay off the water.", index hidden, hours striped.
- /api/water-alerts and the weather service's map blocked: "80 / 100 Excellent", all bars green, no word that the sea's warnings couldn't be checked.
Our own server's first answer after its start was a 502 as well ("The map of warnings can't be had at the moment"); the next one, some 8 seconds later, was right. For the land's own list the page does say it ("Checking warnings. Last checked ..."), and takes the green away.

**What to change:** Give the hook a third answer, "not known" (error without data, or data older than about 15 minutes), and treat it like the land's unknown list: gray, and a line such as "We can't check the warnings for the water right now." To keep it off inland pages, show it only where the place has a sea or lake zone near (remember the last answer, or a list of coastal places).

## 3. (should) The notification "Bite index 59 now" is still sent while the page says "stay off the water"

src/lib/alerting/engine.ts checkRules asks knownList(place) (the land place's own list) and the national storm polygons; nothing in src/lib/alerting or src/native asks /api/water-alerts. The Gale Warning for the sea off a harbor town is never in the place's own list.
Run: bite rule "above 20", own list empty, as in Port Townsend for wind today -> sent: "Bite index 59 now. The water's temperature is estimated." In the same moment the Angler page hides the index because of the Gale Warning.

**What to change:** For rules on the bite index, ask the sea's list too (the same feed; on a phone the small question to the map service) and hold the notification back while something stands against the hour, or while the list can't be had, as is done with the land's list. The Android check while the app is closed needs the same.

## 4. (should) Only the nearest zone counts, so a Gale Warning a mile farther out is left out: "80 Excellent" today in Westport, WA

waterAlertsNear keeps what is within 0.5 km of the nearest zone that has anything out.
Browser, today 4:26 AM Pacific, Westport WA (46.89, -124.104): the page names only "On the water off Westport, Small Craft Advisory until Tue 7:00 AM" (Grays Harbor Bar, 0.8 km), with "80 Excellent" in green. The coastal waters Point Grenville to Cape Shoalwater, 1.9 km off, had a Gale Warning in effect until 7:00 AM. A boat from Westport crosses the bar into just that zone.
Pacific Grove CA: names the Small Craft Advisory of Monterey Bay (0.9 km), "96 Excellent"; the zone from Point Pinos, 2.1 km off, has a Gale Warning from 9 AM to 3 PM.
Of 63 other US coast and lake towns tried with today's map, these two were the only ones where something worse was left out.

**What to change:** Keep the nearest zone as the main one, but also let through a "stop" warning from any zone within the 5 miles when it's worse than what the nearest one has, with words that fit ("Farther out off Westport, Gale Warning until 7:00 AM: stay off the water.").

## 5. (should) Dense fog on the water is never said for a harbor town

The weather service's Dense Fog Advisory for sea and lake zones (code MF.Y) has the same event name as the one on land, and that name isn't "marine" in lib/alerts. Run: Dense Fog Advisory in a zone 1 km off -> server answers nothing -> page "Good", no line. On land the same name does get the line "it can be dangerous on the water".
How often, 2026, from the warning archive: marine fog advisories of the Houston office 34 (13 of them without any land fog advisory of that office at the time), Milwaukee 25 (15), Chicago 17 (13), Mobile 28 (13), Grand Rapids 16 (10), New Orleans 28 (7). Dense Smoke Advisory at sea falls out in the same way.

**What to change:** The map service gives the field `phenom` (MF for sea fog, FG for land fog). Ask for it and let MF and the marine smoke code through, or use the same cure as for the tropical storm names.

## 6. (should) UAV: "Good to fly (100)" and a flyability notification under a High Wind, Hurricane or Tropical Storm Watch, and under a statement about a strong thunderstorm overhead

Every event name run through the page with a calm forecast, alert in effect now.
High Wind Watch, Hurricane Watch, Hurricane Force Wind Watch, Tropical Storm Watch, Typhoon Watch, Gale Watch, Storm Watch (also Canada's hurricane and tropical storm watch): "12 PM: Good to fly (100)", no line naming the watch, and the notifications "Flyability score 100 now." and "Wind at flight altitude 7 mph now." are sent. The Angler page has words for all of these ("strong wind or high water is possible, so check again before you go out") and holds its notification back; the UAV page got none.
Special Weather Statement "A strong thunderstorm will impact portions of Cleveland County through 1230 PM ... wind gusts up to 50 mph and half inch hail", in effect: "Good to fly (100)", and on Angler "Good" without a line; both notifications are sent.
How it was before this branch wasn't compared; the task says the UAV page follows "likewise".

**What to change:** Name the wind watches on the UAV page as on Angler ("Fly with caution" or a line) and hold the go-ahead notifications back. For a Special Weather Statement, read its text for a thunderstorm, gusts or lightning and treat that as the thunder it is.

## 7. (should) Canada's coast: Environment Canada's marine warnings aren't in the app, and the page doesn't say so

Today, in the browser:
- Prince Rupert BC: "53 / 100 Good", no line. Environment Canada has a Gale warning in effect for Dixon Entrance East (api.weather.gc.ca, marineweather-realtime).
- Kingston ON: "55 / 100 Good", no line. Gale warning in effect for Eastern Lake Ontario and for Kingston to Cornwall.
A US town beside such water gets "stay off the water"; and White Rock BC and St. Andrews NB do get a line, from the US zone 2.6-2.8 km away. So in Canada silence reads as "nothing out". This isn't worse than before the branch, but the new line makes the silence more misleading.

**What to change:** Until those warnings are read: on the Angler page of a Canadian place near the sea or a Great Lake, one line "We don't have Environment Canada's warnings for the water. Look at weather.gc.ca/marine before you go out." Later read them from the same address.

## 8. (small) With two warnings in a row, only the first one's end is said

warnedBetween names the first in the list. Gale Warning until 2 PM, then Storm Warning from 2 PM until 8 AM -> "Gale Warning until 2:00 PM: stay off the water.", nothing about the Storm Warning in the sentence. Real today: off Rodanthe and Hatteras NC and off Newport OR a Gale Warning was followed without a gap by a Storm or Hazardous Seas Warning (ending 5 AM Eastern / 2 AM Pacific), and off Adak AK by the next Gale Warning. The hours in the chart are striped rightly.

**What to change:** If another "stop" begins within an hour of the end, say the end of the last one, or name the second: "..., then Storm Warning until Tue 8:00 AM".

## 9. (small) The UAV page doesn't get the sea's warnings

useWaterAlerts is used only by angler-mode.tsx; a test in the branch says on purpose that UAV isn't about the water. The task's description says "the UAV page likewise". No harmful case seen: in Port Townsend and Boston the wind forecast itself says "Grounded" today.

**What to change:** Either say in the description that it is only for Angler, or name gale, storm and Special Marine Warnings there too, since the wind off a beach is the wind a drone meets.

## 10. (small) Spanish: "hasta el mar a las 6:00 p.m." reads as "to the sea at 6 PM"

Browser in Spanish, San Juan PR, today: "Comunicado de corrientes marinas hasta el mar a las 6:00 p.m. AST: puede ser peligroso estar en el agua...". "mar" is short for martes (Tuesday), but on a page about the water it's the word for the sea.

**What to change:** Write the day in full in these sentences ("hasta el martes a las 6:00 p.m.").

## 11. (small) "Coastal Flooding Watch" and "Snow Squall Watch" (Canadian spelling) get no word on Angler (unproven that Canada issues them)

The watch pattern in src/lib/warned-hours.ts has "flood", not "flood(ing)". Input "Coastal Flooding Watch" -> "Good", no line, notification sent. "Coastal Flooding Warning" and "Coastal Flooding Advisory" are right. Whether Environment Canada issues the watch under this name I couldn't find out.

**What to change:** Allow "flood(ing)?" and "squall" in the watch pattern; it costs nothing.

## Checked

Branch at bf074a2e3 against b3c8f86a9, in my own worktree (removed again, server stopped).

The earlier report:
- Its MUST: cured as far as I can tell from the code (a wet warning now gives "unanswered" instead of "can't know", and "They could be severe" shows again) and from the branch's own tests, which pass.
- SHOULD tsunami, beach hazards and rip currents; dust and ash; watches on Angler and its rule: cured, shown by my table of names.
- The three others ("No rain in the next 4 days", the Android widget, the unknown list): cured by reading the code and by the branch's tests. I didn't run the Android code.

Event names: all 111 of api.weather.gov/alerts/types, 3 older ones and about 110 Canadian ones, each in effect now with a calm forecast, through the Angler page, the UAV page and the rules for bite index, flyability and wind.
- Angler: under every warning for wind, gale, storm, surf, surge, tsunami, coastal and lakeshore flood, ice, blizzard, squall, freezing spray, thunder, tornado and Special Marine the index is hidden with "stay off the water", and no bite notification goes out.
- Advisories and watches for these have their line and hold the notification back, but "Good" and green stay beside it; that is by design.
- Silent on purpose or older than this branch: river Flood Warning, Flash Flood Watch, Winter Weather Advisory, Winter Storm Watch, statements.

Harbor, with today's real map (724 alerts, about 4.5 ms per place), over 100 places:
- Right zone or rightly nothing for San Francisco (both bay zones), Boston, Cape Cod, Nantucket, Block Island, Chesapeake Bay, Washington DC (tidal river), Honolulu, Hilo, Maui, San Juan, Vieques, Juneau, Kodiak, Nome, Cleveland, Buffalo, Erie.
- Nothing for Chicago and Milwaukee; for Chicago I checked that its lake zone really had nothing out.
- Nothing for Denver, Memphis, St. Louis, Sacramento, Portland OR, Tahoe, Salt Lake City, Burlington.

Times: ended an hour ago -> no line; begins in 20 h -> "from Thu 8:00 AM until 6:00 PM", gray; begins in 25 h -> no line; unreadable end -> still said. Place's own time and day names right in English and Spanish (HST and AST shown when the phone's zone differs).

The land's own warning is never replaced or pushed away: its strip stays on top and its line comes first (High Wind, Tornado, Coastal Flood, Wind Advisory together with a sea warning; Boston and Rodanthe in the browser).

Browser, production build, phone size, today's real warnings: Angler at Boston, Monterey, Honolulu, Port Townsend, Westport, Pacific Grove, Rodanthe, Prince Rupert, Kingston, and San Juan in Spanish; UAV at Boston and Port Townsend; Daily at Boston, Port Townsend and Nome.

Ten single test files of the branch pass, among them under-warnings, wary, outside-when-needed, engine, no-dry, known-list, background and water-alerts.

## Not checked

- The Android widget and the Java rules: read only, not built or run on a phone.
- The whole test suite: only the ten files named, as asked.
- An old or partly loaded map on the server: read in the code (it answers 503 when the list is older than 10 minutes or over 5% is missing), not forced. I saw one real failure right after the start and forced the total failure in the browser.
- A real tropical storm in the browser: none is out today, so that finding rests on the run of the code and the archive.
- Which other alerts the towns on land had during those tropical storm warnings.
- Guam and Samoa beyond "nothing out today".
- French names of Canadian alerts, and whether Canada issues a "Coastal Flooding Watch".
- Daily's sky color under a warning that isn't storm-like (High Wind Warning, Hurricane Watch): the code marks it as calm there too, older than this branch; I didn't look into what it does on screen.
- USGS gauges and the satellite data were blocked on this machine, and Open-Meteo often refused, so many pages showed the weather service's forecast instead.
