# Honest satellite pictures (87323c111), and warnings kept through a dead zone (first reader)

# Reader: late-and-rest

Read: the whole diff and every caller of what changed (queries.ts, ask-sooner.ts, early-warnings, use-real-warnings, new-alerts, providers, follow-phone, kept-warnings, warnings-age, feeds/browser, upstream, cache, the Android path, TanStack Query 5.104.1's cancel and online code).

Ran:
- The branch's own tests for ask-sooner, queries and kept-warnings: 73 pass.
- 13 probes of what the device keeps, on update-29 and on the branch side by side: A-B-A, late answers, other digits, a place with no answer, cancelled in between, clock 5 hours off both ways.
- A simulated page with the app's real query settings, real browser feed and real ask-sooner: 18 kinds of hour-long outage (40 runs each, Daily and Severe), and how soon a new tornado warning reaches the screen in 21 cases (300 to 400 runs each), plus the Android path.

Fine:
- The fault commit 1 is about is cured. The same place written with other digits, a place without an answer, and a wrong clock all behave.
- No warning ever stayed off the open page in any run.
- After short dead spots new warnings show sooner: both services gone for 30 s, mean 19.5 s before, 12.5 s now.
- A readable 429 or 503 is treated as before, also with online events.
- After an hour asleep the warning shows at the same moment on both versions.

Questions per minute in an outage of an hour, 1,000 pages, update-29 then branch (failed ones are tried twice, both counted):
- Weather service unreachable, our server up: weather service 2,370 then 2,400; our server 980 both.
- Weather service hangs: 1,150 then 1,170; our server 1,000 both.
- Weather service fails half the time: 2,230 then 2,870.
- Both unreachable: weather service 12,070 then 12,110; our server 6,010 then 6,020.
- Our server is never asked noticeably more.

Not checked: a real browser, phone or outage; storage full and two tabs only by reading (that code is unchanged); type check, lint and the full test run. The fixes named "tried" passed the branch's ask-sooner and queries tests and my probes in a throwaway copy, and are in /tmp/claude-0/s/321482972071/scratchpad/satread/late-fix.diff. Probes: zz-late.test.ts and zz-outage.test.ts in the same folder. My trees are removed; nothing was changed in branches or pushed.

## (blocks) A tornado warning in force can be missing from what the device keeps, where update-29 kept it

putLocal (hooks/queries.ts) skips the note whenever the open place has any answer, however old, and nothing makes up for it when the person goes back. It takes a narrow chain: the weather service silent for over 4 seconds, a change of place in those seconds, then the app closed and opened again without a signal. I call it blocking because it breaks the condition set for this branch, not because it is common.

Tested on both versions:
(a) Home A, a look at B, back to A. A's late answer brings a Tornado Warning while B is open. Back home the page shows it, but the device keeps nothing of it for 17 s with ask-sooner running, up to 60 s without, and never if the signal goes in that time. Opened again offline: update-29 shows the Tornado Warning, the branch shows nothing. Cause: A's answer is now newer than the last note, so staleTime is 60 s and A isn't asked again at once.
(b) B was open 10 minutes ago and its new question hangs. A's late warning, whose outline also holds B, isn't kept: update-29 shows it offline, the branch nothing.
(c) The same with A's warning cancelled in the late answer: the branch keeps the cancelled Tornado Warning and shows it at B offline; update-29 shows nothing.
(d) On the road: the last spot's late warning that holds the new spot isn't kept when our server's older list for the new spot came first.

**Proposed:** Skip the note only when what is noted now belongs to the open place: compare the key of lastAnswers.get(client)?.asked with the open place's key, instead of asking whether the open place has data. And in localAlertsQuery's staleTime return 0 also when the last note is of another place, so going back asks and notes at once. Tried: cures (a), (b) and (c), keeps the commit's own cure, and the branch's queries and ask-sooner tests pass. (d) stays; it lasts until the new spot's next answer and is small. Please add (a) and (c) as tests.

## (misleads a little) After two unanswered quick questions, new warnings can come up to about half a minute later than on update-29

The second failure starts a full 5 minutes anew, so the rest ends about a minute later than on update-29, although the weather service may have been back for minutes. Weather service unreachable for 100 s, our server fine, warning issued 5.3 to 6.6 minutes after the silence began: time to the screen was 11.8 s on average (24.9 s at most) on update-29, and 23.7 s (58.3 s at most) on the branch. Over the whole 10 minutes it is 23.1 s against 25.0 s on average. With single or shorter failures the branch is clearly faster.

**Proposed:** Count the second rest from the first failure: remember when `unheard` became 1 and set rest to that moment plus REST_MS when it becomes 2; from the third on as now. Tried: 11.7 s on average and 24.7 s at most in that window, and the gain after short dead spots stays.

## (small) Each online event asks the weather service again at once, with no least gap

`online` lifts the rest and plan(true) finds the last answer long ago, so it asks immediately, every time. With only the weather service unreachable, one page asks it 12.5 times a minute with an online event every 10 s and 46.9 times with one every 2 s; update-29 asks 2.4 times in both cases. Our server isn't asked more. It takes a device whose connection really flaps, so 1,000 pages won't do it together. A readable 429 keeps its 5 minutes. But a refusal at the weather service's outer edge can't be read by a browser: two 403 answers I got from api.weather.gov's edge (AkamaiGHost) had no access-control-allow-origin, while its own 200 and 404 had it. Such a refusal arrives as a TypeError, counts as `no answer`, and the next online event ends its rest too.

**Proposed:** In `online`, don't drop the rest to 0 but to no sooner than SOON_MS after the last quick question was sent. Not tried.

## (small) In Severe mode the country's question lifts the rest, also when our server did answer

lineWas() runs for any failed question whose key starts with `alerts`, so also for the national list, asked every 45 s in Severe and Professional. The comment says that is when our server can't be reached either, but when the weather service hangs and our server answers 503 for the country, the error that comes through is the weather service's timeout, not our server's 503. Place questions to the weather service: 1.15 then 1.68 a minute in that case, and 2.33 then 3.31 when the country's question hangs at both while our server answers for the place. No warning is lost by it.

**Proposed:** Lift the rest only for the place's own question (scope === `local`). Not tried.

## (small) Already on update-29: after more than a minute at another place, home's warning isn't kept until home is answered again

Not from this branch. Home has a Tornado Warning, another place is open for 90 s, then home again without a signal: the page shows the warning, the device keeps nothing, and a page opened again offline shows none. The same on update-29 and on the branch. The fix for the first finding does not cure it, because by then the feed's own copy of a minute has run out.

**Proposed:** When a place that already has an answer is opened again, note that answer with its own time (keepLocal with the time it was known) before asking anew. Can be a change of its own.

# Reader: satellite-times (87323c111)

In short: the branch cures today's fault in normal Radar over the lower 48, Hawaii and Alaska. One thing blocks it: Guam and Saipan lose their clouds and are told something untrue. That is a one-number fix, which I tried in my own copy.

HOW: I read the whole diff. 35 test files (242 tests) around the change pass, and tsc is clean. I ran next dev on 3395, first the branch, then main, then the branch again, with Playwright and real GIBS data. Open-Meteo was blocked in the page and on the server. I looked at screenshots of Norman, Honolulu (infrared and visible), Anchorage, Berlin and Guam at phone size, a place at 52 N 179.4 E on the date line, Idaho near the East/West seam and the zoomed-out world on desktop, Spanish, and Pro. From 22:33 to 23:03 UTC I watched GIBS about every 20 s as new pictures arrived.

HOLDS UP:
- Cloudless sky: infrared is never see-through. Clear Oklahoma gave 7,600-byte tiles with no see-through pixels.
- Visible at night: tiles are near-black noise of 20 to 46 KB, so they don't count as empty.
- Pictures GIBS writes all black (GOES-West visible 21:10, tiles of 914 bytes) are refused by the stamp.
- Coverage: neither satellite has a hole inside 81 degrees. The tiles I took for San Juan, Toronto, Iqaluit, Resolute, Utqiagvik and Adak are whole.
- Berlin says the satellites don't see it, which is right.
- GIBS cut from the start, or cut and then panned: "couldn't be loaded. Trying again." It comes back by itself, 14 to 25 s after GIBS did.
- With two thirds of the newest picture's tiles emptied at random (as GIBS really answered), the older ones stood in with their own times.
- Infrared, Visible and Off switched quickly while loading: no wrong label, no page error.
- Lightning cut: the sentence appears. The Spanish sentences fit and read well.
- Security: GIBS sends access-control-allow-origin *, it is in connect-src in next.config, and there is no canvas reading. The desktop app's filter lets https through, and CapacitorHttp isn't switched on.

REQUESTS, branch against main (same number of tiles, no more pictures held at once):
- Norman, phone: 63 tiles, 617 to 650 KB, plus 13 stamps of 29 KB. Main: 63 tiles, 524 KB, 9 of them empty.
- Idaho, desktop: 140 tiles, 4,329 KB, plus 29 KB. Main: 140 tiles, 3,729 KB, 20 of them empty.

NOT CHECKED: a production build and the real first-load size (I only estimated with esbuild). The Android and Windows apps themselves (config read only). Safari and iPhone. Memory (not measured, only the number of pictures). A change of theme or base map (by reading only: the map is rebuilt and the layer starts anew). Dragging the time bar (only the loop and the arrow key). The archive. A screen reader. San Juan and Canada in the browser (tiles only). Visible at night on screen (tiles only).

## (blocks) Guam and Saipan lose their satellite clouds and are told "The GOES satellites don't see this part of the map", which isn't true

satellite-there.ts has SEES_DEG = 77, with the comment that GIBS's picture ends there. I measured it on whole-world pictures of both satellites and both bands: every pixel up to 81 degrees has data, and the first empty one is at 81.2. Guam is at 78.4 degrees from GOES-West and Saipan at 77.5. The real zoom 7 infrared tile over Guam is 9,499 bytes with no see-through pixel. In the browser on the same evening, main showed the clouds over Guam ("GOES-West infrared, 8:00 AM ChST"). The branch showed a bare map with the sentence, no stamp was even asked for, and the panel below said "Heavy rain 30 mi north". These are US territories in typhoon country, and what they have today is taken away. The same happens between 77 and 81 degrees elsewhere, for example Dublin.

**Proposed:** Set SEES_DEG to 81. I tried it in my own copy: Guam shows its clouds with the right times. Add Guam (144.8, 13.4) and Saipan to the test "knows where neither satellite sees" as places that are seen.

## (misleads a little) Professional mode can still show an empty sky with a time on it, and that picture is never asked for again

Pro checks only the stamp, and the stamp often comes before the tiles. In 30 minutes of watching, 8 pictures had a good stamp while tiles were still empty, for up to 98 s. GOES-West infrared 22:20 had a good stamp with 0 of 6 tiles there. Pro asks every 3 minutes, so a page left open over the West, Hawaii or Alaska will meet this regularly. I replayed it in Pro over Norman: stamps real, the newest picture's 9 tiles empty for the first 40 s. Well after that the panel still read "IR Clean IR (ABI band 13) 2220Z" over a bare map, and no tile had been asked for again. Main is worse here (it always shows the newest ones empty), so this is a cure left half done, not a step back.

**Proposed:** Send Pro's GIBS tiles through throughGoes() too. Its layer manager already knows failed pictures and asks for them again. Or count a picture as there only about 2 minutes after its first good stamp, which would also cure most of the next point.

## (misleads a little) A tile that is only partly there passes as whole and stays cut for as long as the picture is in the loop

goesTile only looks at the size (under 400 bytes). GIBS also sends half-made tiles: at 23:00:27 one GOES-East infrared 22:30 tile was 40% see-through while both stamps were good, and at 22:41:19 one GOES-West visible tile was 4.5% see-through. That was 2 of the 21 pictures watched, each for some 20 s. I replayed a tile cut by 40% over Norman: a white rectangle from Enid to Lawton in the middle of the clouds, labelled "GOES-East infrared, 4:30 PM CST". The tile was asked for once in 60 s, never again.

**Proposed:** Wait about 2 minutes after the first good stamp before a picture goes on the map (the longest gap I saw was 98 s). Or decode the tile and treat see-through pixels as a failure where the whole tile lies in sight.

## (misleads a little) With a weak signal, moving the map shows a bare map with the picture's time on it

SatellitePool.tell() keeps the time once a picture was in, until a tile fails, and goesTile has no time limit. With every GIBS answer delayed by 25 s I paused and moved from Norman to New Mexico: the map was completely bare and still said "GOES-East infrared, 3:30 PM CST" about 28 s later. A request that hangs would keep it so with no end. Main does the same, but it is the very fault this branch is about.

**Proposed:** Say "Loading the satellites' clouds" when the picture on screen has been incomplete for more than 2 or 3 seconds after a move, and give goesTile a time limit (15 s, like the stamps) so that a hanging request counts as failed.

## (misleads a little) Zoomed out, the clouds over the US go away when the middle of the map lies outside the satellite's sight

Whether the satellite sees is decided by the middle of the map alone. On desktop, zoomed out to the world with the middle near Africa, the whole US and South America were in view, but the clouds were gone and the sentence said the satellites don't see this part of the map. Moved a little west, the full picture came back. By reading, main has no such check and draws them.

**Proposed:** Look at the view instead of its middle: say it only when no corner, edge or middle point of the view is in sight.

## (small) Each retry loads the whole picture again, every 30 s with no end

GIBS forbids keeping its tiles (cache-control: no-store), and again() removes the picture and adds it anew. GOES-West visible 21:30 answered at random for at least 10 minutes (about 65% of the requests empty), so such a picture practically never gets whole. I replayed that for the newest picture: 15 requests and 122 to 172 KB per 30 s on a phone, 23 to 25 requests and 228 to 302 KB on a desktop. With 30% of all pictures' tiles empty it was some 60 requests and 620 to 755 KB per 30 s on a phone.

**Proposed:** Ask only for the failed tiles again (map.refreshTiles, as photo-again.ts does), and wait longer each time: 30 s, 1, 2, then 5 minutes.

## (small) Where there is no radar loop, no older picture stands in

With a single time (no radar, or a page that was hidden) picturesFor gives one picture. On the date line in Alaska the newest one's tiles were still empty (8 of 11 requests), and the map said "couldn't be loaded. Trying again.", although the stamps had just shown older ones to be there. The words are honest, and it usually passes within a minute or two.

**Proposed:** Always keep the picture before the newest one in the pool as a spare.

## (small) Everybody who opens Radar now loads the file with the rarely used layers

Lightning is on by default and moved into few-parts.ts. With the default settings the branch loaded the satellite layer's code though the satellite was off. My estimate with esbuild (not Next's own build): the map's own code 130.1 to 129.0 KB, plus few-parts of 26.4 KB that main doesn't need with the default settings. That is about 25 KB more, and the bolts wait for it.

**Proposed:** Give lightning a file of its own, or leave it where it was, and compare the real build's sizes before it goes live.

## (small) Offline it says "Loading" for as long as there is no connection

I switched to Visible while offline: "Loading the satellites' clouds" for the whole 25 s, because the stamp questions are only paused and never fail. It never claims a clear sky, and 3 s after the connection was back the picture was there.

**Proposed:** Set networkMode: "always" on the stamp queries, or say "couldn't be loaded" when the browser is offline.

## (small) The limit for an empty stamp is one byte too high on the darkest nights

EMPTY_BYTES is 102 and must be exceeded. The real GOES-West visible picture of Oct 8, 2026, 08:50 UTC has a stamp of 101 bytes, and its tile over Honolulu is there (46 KB). It was the only one of the 159 autumn night pictures I got. The next smallest was 109. The picture before it stands in, so hardly anybody would notice.

**Proposed:** Set the limit to 100: the all-black stamp has exactly 100 bytes, the empty one 83.
