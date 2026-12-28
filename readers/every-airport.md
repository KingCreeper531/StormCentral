# Readers' findings: every-airport

Verdict: NOT YET

## 1. (must) A station on a mountain top now speaks for the town in the valley: "heavy snow" where the valley has light rain

The new list brings in mountain stations the old way did not have: Sunlight Peak K5SM (3229 m), Berthoud Pass, Wolf Creek Pass, Monarch Pass, Copper Mtn, Dakota Hill, Bald Mountain, Sexton Summit. They are now the nearest for real towns below.

Replayed with the real reports of March 6, 2025, 19 UTC, through parseAirportsNow, reportsNear and readingWords, with today's old and new station lists and an empty radar picture. Glenwood Springs CO (1757 m):
- old: "the airport at Rifle, 22 mi west, reports light rain"
- new: "Radar shows nothing here, but the airport at Sunlight Peak, 9 mi south, reports heavy snow."
That station is 1472 m higher. Rifle in the valley had -RA, Eagle was dry. The same happened on Feb 17, 2026 (Rifle and Eagle both -RA).

Dec 27, 2024, 19 UTC: Glenwood Springs, Carbondale, Fraser, Winter Park and Georgetown went from "Radar shows nothing within 60 mi" to "the airport at Sunlight Peak / Berthoud Pass reports light snow", while every lower station around was dry.

Counted over 7 western hours, each station left out once and judged by its neighbour: the nearest was more than 600 m higher in 2 cases before (1 told something falling at a dry place) and in 45 now (10 did). There is no airport at these places either.

**What to change:** Leave out a station that stands far above or below the place. The file has elevation_m as its last column and stations.cache.json has elev. The forecast should know the place's height. About 500 m would catch all of these. The simple way: on the server, drop the dozen or so pass and summit stations from the sentence's list and keep them on the map. The next nearest then speaks.

## 2. (must) Broken sensors under a clear sky are now told as ice pellets or precipitation, at an "airport" named Juliet

Seen on the phone page of a production build, with today's real file.

Peetz CO: "Radar shows nothing here, but the airport at Juliet, 4 mi west, reports light ice pellets." The report is "K1JW 281255Z AUTO 29008KT M -PL CLR M05/M10 ... P0000 RVRNO $": visibility missing, clear sky, nothing measured. It has said the same every hour since at least 06:55 UTC. The four stations around it are dry. The old way had Sidney, dry: "Radar shows nothing within 60 mi".

Columbia MS: "the airport at Columbia, 4 mi northeast, reports precipitation". K0R0 has sent UP or -RA with CLR and no wind for five hours on a clear, freezing night. The old way had no station there.

Counted over 12 past winter hours: of 628 reports of something falling at the stations the old way has, none were under a clear sky. Of 844 at the ones that are new, 15 were. Of the 11 of those with a neighbour within 40 km, 5 stood alone among dry neighbours.

The names: 37 of the new stations are missile sites called Alpha, Bravo, Echo, Golf, Hotel, India, Juliet, Kilo, Mike and so on (K1xM, K1xN, K1xW). None were in the old list. K1MM "Mike" is now the nearest station to Lewistown MT, so snow there would read "The airport at Mike, 10 mi ...".

**What to change:** In parseAirportsNow, skip a report that has something falling together with CLR or SKC, or with its visibility missing ("M"). Skip it rather than count it as dry, so the next nearest speaks. Give the K1[A-Z][MNW] sites no town, or leave them out. A test with the K1JW and K0R0 lines above would hold it.

## 3. (should) When the file can't be had, every place asks the API by itself: past its limit of 100 a minute within seconds, which gets us blocked

Production build, the file answering 503 and the API working: 300 visitors at 90 places in 6.6 seconds made 90 API requests and 16 more for the file.

In a simulation with 800 visitors in 8 seconds, each at another place, the new code asked the API 800 times and the file 80 times. The old code asked 20 times, once per tile, and then shared them for 5 minutes.

The service's own page says: "maximum 100 requests per minute. Exceeding request limits will result in access being blocked." It is the same host as the file, so a short fault of the file, for example right after a restart when no older copy is there, can cost us both.

With a 403 and no older copy there is no pause at all: the file was asked for about 16 times a second, and the names file as often. While an older copy is there (18 minutes) it is well behaved, one try every 15 seconds.

**What to change:** After a failure remember it for a minute or so (no copy, no new try). Cap the way without the file: by tile as before, or at most some 30 places a minute, and nothing after a 403 or 429.

## 4. (should) While the file or the names file hangs, people wait longer than the page does, and get no airport at all

The page gives up after 8 seconds (use-airports-now.ts), the server waits 20 for each file.

Simulated, file hanging and no copy yet: median wait 11.6 s, 596 of 900 visitors over 8 s, although the API answered in 0.15 s. The answer from the API only comes after the 20 seconds, and the next round starts with the file again.

Names file hanging right after a start: the reports were there after 0.1 s, but everybody waited up to 20 s for the names. After that, 12 seconds of waiting come back at every refresh, about every 3 minutes: 80 of 1300 visitors were over 8 s in 260 s. The comment says "Without the names a report still counts", and that holds for a refusal (tested: fine) but not for a hang.

**What to change:** Don't wait for the names: give out the reports with whatever names are there and let the names load behind. Give the file about 5 seconds, not 20, and keep a failed try of either for a while.

## 5. (should) "Snow here now" from a report 53 minutes old, when it had been raining for 43 minutes: Mount Pocono itself

Mount Pocono at 12:46 UTC today, radar 29 dBZ, 1.7 C (the station's own temperature).
- old: "Rain or snow here now."
- new: "Snow here now.", from KMPO's 11:53 report (-SN)
The 12:53 report says "RA ... RAB1159SNE03": rain began 11:59, snow ended 12:03. The old, open sentence was right and the new one wrong.

These stations report once an hour and send no special report when snow turns to rain. The same in Philadelphia: KPNE's 11:54 report was dry, rain began at 12:01, and at 12:46 withNowWord took the rain away from Daily (if the forecast has a rain code and 0 mm) while Radar said "Heavy rain here now".

**What to change:** Between freezing and 2 C let a report older than about 30 minutes not decide between rain and snow: keep "Rain or snow". And don't let a dry report that old take away the rain when a fresher one within 40 km has some.

## 6. (small) A file that has stopped being renewed counts as good

By reading, not seen in the wild: readReports only counts rows. A file two hours old has over 5,000 rows, so the API is never asked. The sentence then drops every airport as too old and says nothing of freezing rain, and after three hours the map near by is empty without an error. A header in another order: if the report's text is not first, no row matches and the code falls back, which is right. If only latitude and longitude changed places, the rows would still be taken and no US airport would be found.

**What to change:** Throw when the newest report in the file is more than about 20 minutes old (today's newest was 2 minutes old), and check that the first line begins with raw_text,station_id,observation_time,latitude,longitude.

## Checked

**The idea is right and mostly better.** I replayed five ice storm hours (2024 to 2025), leaving each station out once.
- Freezing rain was told at 16 of 68 places that had some, against 7 before. One place lost it, ten won it. False ones went from 50 to 66 of about 3,970.
- The nearest station said rightly wet or dry in 88.8 of 100 cases, against 86.4, and twice as many places have a station at all.

**40 places on today's file, before and after.** 13 sentences changed.
- Right by the reports around them or the next report: Manhattan, Queens, Sanford ME, Clearfield PA. Jonesville VA and Washington NC fit their own stations' low cloud and drizzle.
- Worse: Mount Pocono, Philadelphia (Daily's word), Peetz, Columbia MS. Danbury CT turned surer about rain that had ended at 12:12.
- Lebanon PA only lost a sentence. Denison IA stands on one lone "-UP" and can't be judged.
- Open-Meteo refused me (daily limit reached), so temperatures came from the nearest station, and Daily's word was tried with a rain or snow code and 0 mm.

**The file:** 5,258 reports, one per station, no doubles, corrected and special reports already in place, newest 2 minutes old. PWINO is left out rightly (53 stations). Only US-type stations (AO2) can speak, so foreign and Canadian ones change nothing. KXIF, at -99.99, is never near anybody.

**When it goes wrong:** a file cut off, or a web page in its place, is refused and the API is asked. Names refused with 403: the reports still come, without towns.

**Cost for the server:** reading everything takes under 0.1 s for each refresh, on this machine, and one copy keeps about 4 MB. In the production build both routes share one copy, so the file is asked for once.

**Map:** in a phone's densest view there are at most 119 dots at zoom 6, 42 at zoom 7 and 18 at zoom 8, hardly any touching. Seen around New York on a phone: readable. Four tiles are 1,050 airports, 32 kB (9 kB packed).

**Android app without a server:** by reading, it asks for the same small box as before; new is only that it keeps the answer for 5 minutes.

The two test files pass (24 tests).

## Not checked

- The real host refusing or hanging: only imitated, never provoked.
- How the map moves on a real slow phone: only one still picture from a computer's browser.
- The Android and desktop apps were not run. By reading, the desktop app's own small server also loads the whole file (276 kB) every few minutes while it is open.
- Stations with the freezing rain sensor off (FZRANO, 185 today): they can report plain rain when it freezes. That was so before, and I did not count whether it got worse.
- Stations without any visibility reading and without PWINO (25 today, 14 of them new, such as Half Moon Bay and Clearwater) count as "nothing falling" though their weather sensor may be out. I found no wrong sentence from it today.
- The mountain replays use past reports with today's station lists and an empty radar picture. What the radar showed at those hours was not looked at.
- Caddy and Cloudflare in front of the server, which keep one place's answer for up to 5 minutes. They don't help when the places differ.
