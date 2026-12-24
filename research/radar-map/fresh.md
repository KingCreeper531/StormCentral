# Fresh: age and borders

Written Dec 23, 2026. "Measured" unless marked "calculated". Scripts and results: folder `fresh/`. Pictures: `fresh/pics/`.

## Verdict
**Age: ours beats both of NOAA's maps, on hours nobody tuned for.** Two things add up:
1. Our scans reach a person 1.0 minute sooner than the same scans on NOAA's map.
2. Every scan is then moved along with its storms to the present second. What's left is a map that is about on time, where NOAA's is 3 to 4 minutes behind.

**Borders: as smooth as NOAA's, on practice moments.** Extra roughness at a border goes from 19% to 2%, NOAA's maps have 5 and 2%. Three steps do it: move to one time, level the radars, mix over 6 km to each side. The levelling has to go on all the time, from the last 10 to 20 minutes: a fixed table for every radar doesn't work.

Not won with this: rain seen by ground stations. Moving hardly changes that score (section 3). The cleaning and the holes over the radars have to win that one.

## 1. From the beam to the eye
Dec 23, 2026, 5:35 to 6:45 PM Eastern, 71 minutes live, the 22 radars with the most rain. Time runs from the beam passing a place to the picture being there.

| age, minutes | middle | average | 10% to 90% |
|---|---|---|---|
| ours, piece ready on our server | 2.9 | 3.4 | 1.4 to 6.3 |
| NOAA's base map, on the picture server the app uses | 4.1 | 4.5 | 2.1 to 7.5 |
| only the files: ours | 2.3 | 2.8 | 0.8 to 5.8 |
| only the files: NOAA's base map | 3.7 | 4.1 | 1.9 to 7.1 |
| only the files: NOAA's lowest-beam map | 5.0 | 5.5 | 3.1 to 8.7 |

- Ours is **1.0 minute fresher** (0.85 to 1.15 over the 22 radars). It has the newer scan 29% of the time, the same one 70%, an older one 1%.
- One radar was the other way round: Atlanta (KFFC), 4.1 against 3.9 minutes. It made one low scan every 5 minutes.
- NOAA's map mixes scans too: 2 to 7.5 minutes old, under one stated time. Its time to the store is 62 s, to the picture server 76 s.
- The app asks for NOAA's list every 60 s, for ours every 20 s. That adds about 30 and 10 s on average (calculated): 3.6 against 5.0 minutes.
- The scorecard found only 0.3 minutes for the files (0.0 to 0.6, 12 single moments). My 71 minutes are more cases, but one evening. Repeat it on a day with severe storms.

Where our 96 seconds go (408 scans, average): beam to file 62 s, waiting for the classes (rain, hail, birds) 28 s, our own work and asking 5 s.

## 2. Moving every scan to now
Each radar's last two scans, 4 to 12 minutes apart, say how the echo moves: an arrow every 20 km, evened out with its neighbours. The scan is then drawn where its echo should be now.
**The judge is the airport radar's own scan of that second.** Neither map uses it. 48 hours at 31 airports, Mar 1 to Dec 6, 2026, split by day: 22 hours to tune, 26 to test. 13 test hours had enough heavy rain. One of them is left out because NOAA's file was 74 minutes old in it. That leaves 59 moments in 12 hours.

| map a person could have at that second | storms (30 dBZ and more) in the right place | likeness | minutes behind |
|---|---|---|---|
| NOAA base | 32.4% | 0.691 | 3.4 |
| NOAA lowest beam | 30.8% | 0.706 | 3.8 |
| ours as scanned | 40.4% | 0.784 | 1.3 |
| **ours, moved to now** | **45.4%** | **0.819** | **-0.7** |
| NOAA base, if one moved it the same way | 38.6% | 0.728 | 0.9 |
| NOAA lowest beam, moved | 37.1% | 0.767 | 1.2 |

"In the right place": both maps are cut to the same area, so a stronger map wins nothing. The age counts from the file in the store: our 33 s until a piece is ready aren't in it, nor NOAA's 14 s to its picture server.
- Ours moved against NOAA base **+13.0 points (+7.8 to +17.7)**, better in 11 of 12 hours. Against the lowest beam **+14.6 (+10.2 to +19.6)**, 12 of 12.
- Moving alone gives +5.0 (+2.1 to +8.4). It matters most when the scan is old: +11 with scans over 4 minutes old, nothing under 2 minutes.
- It also beats NOAA's maps moved the same way: +6.8 (+2.0 to +12.1) and +8.3 (+4.5 to +12.4).
- Not all of the gap is age. Pushed to where they fit best, NOAA's maps reach a likeness of 0.73 and 0.80, ours 0.82. The rest is detail and the height of the beam.
- It goes slightly too far, 0.7 minutes. Rain seen 1 km up and the time the airport radar needs for its round are in that.
- The build has one arrow a radar. The field of arrows adds only +0.9 here (+0.4 to +1.6). It pays off with older scans (below).

### How wrong it gets
Storm cells of 40 dBZ and more, 12 km2 and more, 32 hours, moved ahead and compared with what the same radar then saw:

| moved ahead | cells | gone | shrunk to under 2/3 | grown by half and more | new, nothing there before | off by, middle / 90% | turned: over 5 km sideways | off if not moved |
|---|---|---|---|---|---|---|---|---|
| 5 min | 2,054 | 0% | 12% | 4% | 0% | under 1 / 1.4 km | 0% | 2.9 km |
| 10 min | 1,561 | 1% | 23% | 8% | 1% | 1.4 / 3.2 km | 2% | 5.4 km |
| 20 min | 1,830 | 8% | 34% | 14% | 2% | 3.0 / 9.2 km | 16% | 11.8 km |
| 30 min | 1,563 | 18% | 35% | 15% | 5% | 5.4 / 10.8 km | 30% | 18.3 km |

- "Off by" and "turned" count only cells that could be recognized again: 80% after 5 minutes, 62% after 10, 34% after 20, 21% after 30. The others changed too much to say.
- Small summer storms are the worst: under 50 km2, 31% shrink within 10 minutes and 24% are gone after 30.
- Picture `ten_minutes.png`: a line of storms at Chicago keeps its shape, small storms at Tampa die on the way (178 km2 of 40 dBZ estimated, 116 real, 38 in the same place).

Same area shared by estimate and truth, 35 dBZ and more, 20 test hours:

| moved ahead | not moved | one arrow (the build) | field of arrows | field, and growth goes on |
|---|---|---|---|---|
| 3 min | 44% | 60% | 61% | 62% |
| 6 min | 34% | 50% | 52% | 54% |
| 9 min | 27% | 43% | 45% | 47% |
| 14 min | 21% | 34% | 36% | 39% |
| 27 min | 14% | 21% | 23% | 25% |

- Moving is better than standing still at every age tested, up to 27 minutes. So there is no age at which the old place is the better guess. The limit is trust, not accuracy.
- "Growth goes on" adds 0.8 to 2.6 points, surely. **Leave it out of the live map**: it invents rain that no beam saw. Fine for a forecast that is called one.

### Loop pictures between two scans
The middle one of three scans was left out and made from the two others (323 times, 20 test hours). Shared area of 40 dBZ and more: last scan as it is 42%, last scan moved 61%, the two faded into each other 51%, **both moved to that minute and then mixed 69%**. For a loop that runs smoothly this is the way, and no guess about the future is in it.

## 3. The scorecard: no real change
30 practice moments, 13 storms, 60,014 station reports. Our cleaning is the one from PLAN.md in every row.

| map | RIGHT as shown | rain seen | dry, but near rain: empty | rain seen at equal false echo, against NOAA base | against NOAA lowest beam |
|---|---|---|---|---|---|
| first version | 79.3 | 61.1% | 84.8% | +6.0 (+3.1 to +8.9) | -3.2 (-7.1 to -0.7) |
| moved to the moment | 79.6 | 61.7% | 85.5% | +6.1 (+3.1 to +9.8) | -3.1 (-6.6 to -0.7) |
| moved 10 minutes further | 78.8 | 60.4% | 81.9% | | |
| NOAA base / lowest beam | 81.8 / 81.9 | 67.9 / 66.6% | 75.9 / 82.3% | | |

- Moved against not moved: RIGHT +0.2 (-0.2 to +0.6). Not sure, as the scorecard expected: it can't tell a few minutes. **Moving doesn't lose rain and doesn't win this row.**
- Moving further than now makes it worse. Now is the right place to stop.

## 4. Extra low scans, and pieces still being scanned
- **Extra low scans in storms: we already have them, keep every one.** They come as ordinary files. 6 storm radars with 3 to 4 low scans a round: the newest scan is 1.1 minutes old on average, with only the first of each round it would be 3.1. With 2 low scans: 2.5 instead of 4.1.
- **Showing a scan before its classes are there: do it.** Clean it with the classes of the scan before, replace it 28 s later. 3.4 becomes 2.9 minutes (calculated from the recorded scans), no extra traffic. In between, 2 to 3% of the echo shown is wrong and 3 to 6% is missing; on a clear night with birds 9% and 13%. From 20 dBZ up: 0.2 to 1.4% wrong. (4 moments.)
- **Pieces still being scanned: not now.** They do bring something (19 radars, about an hour):

| average age of the newest low look | finished scan | pieces, rain round | pieces, rain and wind round | traffic |
|---|---|---|---|---|
| 6 radars in storm mode | 71 s | 57 s | 41 s | 9.4 / 51 / 72 MB an hour each |
| 13 others | 156 s | 130 s | 101 s | 3.0 / 19 / 27 MB an hour each |

  The wind round measures rain as well: middle difference 0 to 1.5 dB, and 87 to 99% of the 20 dBZ gates past 100 km have a value. For the whole country it's 6 to 8 times the traffic, about 13 files a minute from every radar, and the pieces have no classes for the cleaning. Later perhaps, only for radars with a tornado warning.
- **Airport radars are the bigger gain near about 45 cities.** 32 storm hours: normal low scan 2.5 minutes old on average, the airport radar's 1.5, the newest of both 1.2. In wide rain 5.9 / 5.7 / 4.6. NOAA's maps show no sign of them (section 6). Not scored: here they are the judge. They see badly behind heavy rain.

## 5. Borders

**The score:** how much a map changes over 5 km across a border, compared with the same distance 10 to 15 km beside it, on one radar. 8 moments of 6 storms, where it has 20 dBZ and more.

| map | across a border | beside it | extra at the border |
|---|---|---|---|
| ours as scanned | 6.60 dB | 5.52 | **+19%** (+13 to +27) |
| moved to one time | 6.51 | 5.54 | +17% (+11 to +23) |
| and mixed over 2.5 km to each side (the build does this) | 6.15 | 5.54 | +11% (+6 to +15) |
| and levelled | 5.98 | 5.49 | +9% (+4 to +13) |
| and mixed over 6 km instead of 2.5 | 5.59 | 5.47 | **+2%** (-1 to +5) |
| NOAA's base map | 4.41 | 4.22 | +5% (+2 to +7) |
| NOAA's lowest-beam map | 4.81 | 4.72 | +2% (-1 to +5) |

NOAA's 2 to 5% is what stays on a map that mixes its radars everywhere. Ours is rougher away from the borders too, because it is sharper.

The price of 6 km: within 6 km of a border there is 5% less area of 40 dBZ and more, and 6% less of 50 and more, because two radars are averaged. Everywhere else nothing changes, and the ground scorecard stays the same (RIGHT 84.3 both). An idea, not tested: 6 km for weak echo, 2.5 km from 40 dBZ up.
These are practice moments, and I tried two widths. The exam moments haven't been used for it.

Where the roughness comes from (28 moments, 1,430 pairs of neighbours that look at the same place from the same height):

- **Two times.** Moved to one time, neighbours are 2.96 dB apart place by place instead of 3.25. More than 10 dB apart: 2.5% instead of 3.7%. Storms that one radar shows and the other doesn't: 26% fewer.
- **Two strengths.** What is left is a steady step of 1.9 dB on average. It really is the radar: around circles of three neighbours the steps cancel out to 0.9 dB (pure chance would leave 2.4).
- **But it changes within an hour.** A step known from 3 to 15 minutes ago explains two thirds of it (1.5 to 0.5 dB), from 25 to 35 minutes ago half, from 50 to 90 minutes ago nothing. Months of other storms: 1.9 to 1.6 dB only.
- So it has to be learned all the time. Levels worked out from the scan before (4 to 12 minutes older) and used on the scan now: **step 1.64 to 0.80 dB, smaller in 8 of 8 moments; steps of 3 dB and more 17% to 5% of the borders.** The middle radar is changed by 0.8 dB, the largest by 5; I cap it at 4.
- Levelling makes neighbours agree. It doesn't say who is right: on the ground scorecard it changes nothing (RIGHT 84.3 with and without, 8 moments), so it harms nothing either.

## 6. What NOAA's maps show of airport radars
At the 48 airport hours I explained NOAA's values from the normal radar's scan and the airport radar's scan.
The airport radar's share is 0.06 in the base map (85 maps, 19 hours). In the lowest-beam map, which surely doesn't use them (scorecard), the same sum gives 0.11 by chance. So **no sign of airport radars in either map**. That matches what the scorecard found in another way. They would be a real advantage, until NOAA turns them on.

## 7. Always online
90.8 days from the bucket lists (Sep 23 to Dec 23, 2026).

| | times | minutes in all | share | longest |
|---|---|---|---|---|
| NOAA's base map older than 10 minutes | 8 | 244 | 0.19% | 85 (Oct 7) |
| NOAA's lowest-beam map older than 10 minutes | 10 | 255 | 0.20% | 86 |
| radar files: half of 20 radars older than 12 minutes | 11 | 104 | 0.08% | 54 (Oct 7) |
| both at once | | 2 | 0.002% | |

- The two fail at different times. While NOAA's map stood still, 95% of the radars were fresh. **Ours with NOAA's as the way back would have been missing for 2 minutes in 91 days**, NOAA's alone for 244.
- That counts the data only. Our own server's failures come on top, and I have no record of them. For scale (calculated): NOAA's map stood still 81 minutes a month, a server that is up 99.9% of the time is down 43.
- The app itself runs on that one server. When it is down, NOAA's map is gone from the app as well.
- Two small servers in two places, each making the whole map (6% of a core each), the app asking the other one after 5 seconds: both down at once is then a few seconds a month (calculated, if they fail independently). The size that would do is smaller than the 4 cores / 8 GB for about $16 a month in the brief; I have no price for a smaller one.
- NOAA's picture server: 881 questions in 150 minutes, none failed.

## 8. Moved echo is an estimate: how the map says it
- **Name it where the age stands.** Today: "Our map (Experiment), 1 to 5 min old". New: **"Our map (Experiment), moved to now. Scans 1 to 5 min old."**
- **At the pointer or finger:** "42 dBZ, estimate. KCLE scanned 3 min ago, moved 5 km east." Under 1 km: "KCLE scanned 1 min ago", without the word.
- **A switch "Move storms to now"** beside the map's setting. Off = every scan where the radar saw it.
- **From 6 minutes on it looks older:** paler, and the readout says "older scan, storms may have changed". At 12 minutes it goes away and NOAA's map shows, as now.
- **Explain it once, in the info text:** "Radars need 1 to 6 minutes for a new look. Until then we move the last one along with the storms. Storms can grow, shrink or turn on the way."
- **Never moved:** wind, rotation, hail, debris, and numbers someone may save or act on (strongest value, rain totals). Warnings and storm reports stay where they were issued. A single radar's own view stays as scanned.
- Loop pictures of the past are made of two real scans: "between two scans" at the time bar is enough.

## 9. What it costs on the server
| step | measured | whole country (32 scans a minute) | today's server |
|---|---|---|---|
| the build now, one arrow a radar | 5 to 7% of a core, 131 to 194 MB, 60 to 87 MB in 10 minutes | the same; 9 to 12 GB a day in | fits |
| field of arrows | 25 ms a scan | 1.3% of a core more (calculated) | fits |
| levels from neighbours | 3.1 s for all 544 pairs of neighbours at once | about 2.5% of a core more (calculated) | fits |
| showing before the classes | one more cleaning, 46 to 60 ms a scan | 3% of a core more (calculated), up to twice as many pieces | fits |
| arrows sent along | | about 1 KB a piece (calculated) | fits |
| pieces still being scanned, everywhere | 0.3 s to unpack two rounds | 40 to 95 GB a day in, about 1,800 files a minute (calculated) | not worth it |

No bigger server is needed for age and borders.

## 10. Steps to build
1. **Move to now, not to the newest scan.** `momentOf` in `src/lib/radar/joined-view.ts` stops at the newest scan on screen and at most 6 minutes past NOAA's map. For the live frame use the present time; the 12 minute limit stays. Proof: `now.py` again with the app's own picture.
2. **Say it** (section 8), in the same change. Not without it.
3. **Field of arrows** in `mosaic/motion.ts`: `fresh/ts/field.ts` (`local` and `smooth`: windows of 64 km, search up to 12 m/s around the one arrow, smoothing 25 km). Sent as 23 x 23 small numbers a piece in new header space; an old app keeps using the one arrow. In the layer: the arrow is looked up at the place, then once more half way back.
4. **Levels** in `mosaic/watch.ts`: when a scan is in, compare it with each neighbour at the same height, both moved to one time; keep the middle of the last 3 to 6 differences, forget them after 30 minutes; solve for one number a radar (`level.py`, `solve`, pull 300, cap 4 dB). Send the number in the piece's header and add it when drawing, so the raw values stay readable. The readout shows the radar's own value.
5. **Show before the classes**, replace after. Not for a radar whose last scan was mostly birds.
6. **Soft border:** `SOFT_KM` in `joined-view.ts` from 2.5 to 6. Then `OVERLAP_KM` (15) needs about 19, or fast storms get cut at the edge. Look at a strong storm on a border before it goes in.
7. **Loop pictures** from both neighbours in time, moved.
8. Record the real server for a month: when it was down, and how old the pieces were.

## 11. What I don't know
- One evening for the beam to the eye, without severe storms. What a phone needs to load and draw isn't in it, for neither map.
- The judge only sees within 58 km of 12 airports. No mountains in it.
- Borders were only scored on 8 practice moments.
- Exam moments of the scorecard: not used. This row was tested on its own 13 hours, picked by file size before any map was looked at.
- The moving in the stick's maps uses the version from PLAN.md, not the branch.
