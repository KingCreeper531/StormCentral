# Our own radar map of the whole country: plan

Written Dec 23, 2026. "Measured" = run here on a busy computer (load 20 to 30, 4 cores), plain JS, one thread.
"Calculated" = worked out from measured numbers. "Guess" = neither.

## 1. Verdict
Build a smaller version. NOAA's map (MRMS) stays for the whole-country view and as the fallback; ours takes over from
map zoom 8 in, where its detail can be seen at all. Not ready-made pictures: the server only cleans each radar's
scan, cuts it to the area where that radar sees lowest, and packs it. The browser joins and draws. That fits the
2 core / 3.7 GB server. A bigger one is only needed for the 3D version (section 9).

Doesn't hold up: "fresher than MRMS". Both are about 1 to 4 minutes old. Gain = detail plus a known age per radar.

## 2. The data (measured)
Bucket unidata-nexrad-level3, flat keys `JKL_N0B_2025_05_17_03_49_28`, already read by src/lib/pro/nexrad/aws.ts.
| file | what | whole country, newest set | per hour |
|---|---|---|---|
| N0B (product 153) | lowest tilt, 720 x 1840 gates of 250 m, half dBZ | 34.9 MB storm, 22.0 MB Dec 23 | 491 / 307 MB |
| N0H (165) | what each gate is: rain, hail, birds, clutter; 360 x 1200 | 2.7 / 2.4 MB | 39 / 33 MB |
| EET (135) | storm tops, 1 km x 1 degree, kft | about 0.8 MB | about 10 MB |
- Storm = May 17, 2025 about 03:50 UTC (London KY tornado). 142 of 144 radars had data in both minutes.
- N0B equals the lowest tilt of Level II (earlier check: 100.0% within half a step) at about 1/20 of the download.
- 32.4 / 29.3 new N0B files a minute in the whole country. Time between a radar's tilts 107 to 426 s (10 to 90%).
- N0B is there 80 / 64 s (middle) after the tilt began, 155 / 84 s (90%). Per radar: KJAX 24 s, KLOT and KFFC 37 to 41 s,
  KTLX 80 s, only 5 to 8 s after the raw Level II pieces of the same tilt. Level II gives no head start worth having.
- Age of a radar's newest scan at any moment: middle 3.5 min, 90% 7 min, largest 12 min. N0H comes 15 to 45 s after N0B.
- MRMS: a file every 2 minutes, there about 60 s after its own time.

## 3. How to join: the radar whose beam is lowest
Per place, the radar whose 0.5 degree beam is lowest above sea level (4/3 earth). Storm box, 250 km around Kentucky:
| rule | area >= 45 dBZ | max | change over 245 m |
|---|---|---|---|
| lowest beam | 4.05% | 62.0 | 2.08 dB |
| strongest of all | 6.37% | 62.0 | 1.66 (and >= 20 dBZ swells from 41% to 62%) |
| weighted by distance | 3.70% | 61.0 | 1.96 |
| MRMS | 0.98% | 54.5 | 0.35 |
- Ours shows higher values than MRMS: where ours has 40 to 50 dBZ, MRMS is 3.9 dB lower (4 km blocks). It isn't pixel size:
  averaged over 1 km ours still has about as much >= 45 dBZ. MRMS blends radars and heights (its documents: weighted mean by
  distance and height). SAY THIS IN THE APP, or people think one of the two is wrong.
- NOAA's 1 km SeamlessHSR (same bucket) is closer to ours: 1.2 dB lower at 40 to 50.
- Borders: neighbours differ 4.7 dB on average as scanned (over 10 dB in 9%), 3.9 dB (4%) after moving all scans to one time.
  One radar differs from itself by 3.4 dB over 1 km. Steady steps between radars up to about 3 dB (calibration).
  The 2006 merger paper names the same two problems: storms move between scans, and radars aren't calibrated alike.
- At a border: blend over the last 5 km (pieces overlap by 5 km), no other smoothing.
- Coverage (calculated): nearest radar 47 / 110 / 190 km away (10/50/90% of the area). 0.5 degree is under 1 km wide in 53% of it.
  So ours is really sharper sideways in about half the country; along the beam it is 250 m everywhere.
- NOT done: mountains blocking the lowest beam. Needs a table per radar worked out once from elevation data. Until then the West
  has holes and shadows. MRMS handles this better.

## 4. Cleaning (code: t/cleanb.ts, copy from there)
Per N0B gate, look at a window of 5 radials x 9 gates in N0H and at EET:
1. top >= 18 kft: keep, whatever the class (N0H calls tornado debris "biological": London KY lost 35 to 45 dBZ without this).
2. within 300 km: keep if most of the window is weather, "big drops" (80) NOT counted as weather (birds get that class).
3. or most is weather with big drops counted, and top >= 10 kft. Past 300 km (no N0H): only top >= 10 kft.
4. then drop gates with fewer than 9 kept ones in their window. Under 5 dBZ isn't sent.
Use N0H of the SAME scan (one 2 minutes old cut 3 km off the front of a storm). No N0H after 60 s: send with tops only, replace later.

Against MRMS's own cleaned map, whole country, 1 km:
| | storm night (birds everywhere) | Dec 23 |
|---|---|---|
| >= 20 dBZ of ours that MRMS doesn't have | 1,800 km2, 0.7% (raw: 38%) | 800 km2, 0.1% |
| MRMS >= 20 dBZ that ours has too | 75% (raw at best 77%) | 84% |
| same, nearest radar within 100 km | 95% | 98.5% |
| 100 to 200 km | 91.5% | 97% |
| 200 to 300 km | 52% | 41% |
| past 300 km | 2% | 8% |
- So: past about 200 km from every radar MRMS shows through where ours has nothing, never "nothing here". Mostly the Canadian border, the sea and gaps in the West.
- MRMS isn't the truth, and two minutes are few. Wind farms and a clear winter-clutter night weren't tested on their own.
- Seen in try.png: light echo (5 to 10 dBZ) can end in straight steps where the coarse tops grid cuts it.

## 5. Pictures or gates (measured, same files)
| | full set, storm / Dec 23 | processor for a full set | memory |
|---|---|---|---|
| ready-made tiles z8 + z7 (t/usb.ts) | 9.2 / 18.8 MB | 39 to 44 s | 640 to 690 MB |
| gates (t/pieces.ts), gzip | 3.0 / 6.8 MB | about 10 s | 131 MB |
Gates win on the server: about 70 ms a scan (decode 14, clean 46, cut 5, pack 3), about 2.3 s a minute = 4% of one core
(calculated from 32 scans a minute). Also: any zoom, any colour table, exact values at the cursor.
What a screen downloads per frame (measured pieces, calculated views):
| view | radars | kB a frame |
|---|---|---|
| desktop 1440x900, zoom 7 | 10 to 19 | 925 to 2,326 |
| desktop, zoom 8 | 4 to 7 | 414 to 861 |
| desktop, zoom 9 | 1 to 4 | 259 to 466 |
| phone 390x844, zoom 8 | 1 to 4 | 259 to 466 |
12 frames at zoom 8 on a desktop = 5 to 10 MB (today's NOAA loop: 4.7 MB). Zoom 7 would be 11 to 28 MB, so MRMS stays there.
Browser alone, no server: 8 radars x about 280 kB = 2.2 MB a frame. Good for the try, not for phones.

## 6. How it works
Server, own process `stormcentral-mosaic` (never inside the web app: 70 ms stalls would sit in front of warnings):
1. Per radar expect the next N0B from the last intervals; ask the bucket's list with start-after (tiny answers) until it's there.
   About 2 to 3 questions a scan, about 250,000 a day (calculated). Back off to one a minute for a silent radar.
2. N0B + EET + N0H of the same scan -> clean -> cut to the radar's own area + 5 km -> gzip.
3. Own area: for each of 720 directions, how far the beam stays lowest among radars that are WORKING (54 ms a radar). A radar
   silent for 15 minutes counts as off: its neighbours' areas are worked out again and their last raw scans packed again.
4. Write `/var/lib/stormcentral/mosaic/<SITE>/<scan time>-<area number>.bin`, then the list `latest.json` (write new, rename).
   Files never change, so Cloudflare may keep them a year. Keep 2 hours: 41 to 84 MB an hour, under 200 MB (calculated).
File: 32 byte header (format 1, site, scan time, elevation, first gate, gate size, radials, gates, area number), 720 azimuths,
720 lengths, then the levels row by row, 0 = nothing. Same levels as N0B: dBZ = -32 + (level - 2) / 2.
List: `{ time, radars: { JKL: { scans: [[time, area], ...], state: "ok" | "no classes" | "off", lat, lon } } }`, kept 15 s.

Browser: the list -> pieces of the radars on screen -> decode worker -> one SweepLayer-like layer that draws several sweeps.
Per pixel each piece already stops at its border; blend in the 5 km overlap by distance to the border.
A frame at time T = for each radar its newest scan at or before T. Older than 12 minutes: not drawn, MRMS shows there.
Honest age: the readout says "KJKL, scanned 3 min ago"; the map corner says "scans 1 to 7 min old". No single time for the whole map.

Files to touch (names at 12e0bdf):
- new `mosaic/` server part: `clean.ts` (from t/cleanb.ts), `area.ts`, `pack.ts` (from t/pieces.ts), `watch.ts`, `main.ts`.
  Decoding: src/lib/pro/nexrad/level3.ts, sweep.ts, aws.ts, as they are.
- `vps/setup.sh`: unit stormcentral-mosaic (Nice=10, MemoryMax=400M, CPUQuota=50%); `vps/app-deploy.sh`: restart it with a new version.
- new `src/app/api/radar/joined/route.ts` (list) and `.../joined/[site]/[file]/route.ts` (one piece, strict names, no paths).
- `src/app/api/health/route.ts`: beside the database, `joined: { newest, radars }`. Never part of `ok`.
- `src/lib/pro/nexrad/sweep-layer.ts`: draws ONE sweep today; let a frame hold several, one box per sweep, blend at the edge.
- `src/lib/radar/layer-manager.ts`: frames with several sweeps; MRMS underneath below zoom 8 and where ours has nothing.
- `src/lib/pro/nexrad/client.ts`, `decode.worker.ts`, `protocol.ts`: a job "joined piece".
- `src/components/pro/frame-sources.tsx` (MosaicSource, line 376) and `src/lib/pro/products.ts` (line 147): the second source.
- the setting, off by default at first, with the word Experiment; on mobile data only the newest frame in full detail.

## 7. When something fails
- Our process stops or the list is older than 5 minutes: the app goes back to MRMS by itself and says "NOAA mosaic".
- One radar off: neighbours take over (point 3 above); until then MRMS shows there. Never an empty hole without a word.
- Bucket unreachable: nothing new, the list gets old, same way back.
- An app update builds on the same 2 cores: scans arrive some seconds later. Measure before switching on for everyone.

## 8. Steps and proofs
1. Show the owner try.png (done: same storm, same minute, 7 radars). Proof: the owner says whether it's worth it.
2. Browser only, desktop, setting off by default: raw files, clean.ts and the several-sweep layer. Proof: same picture as try.png for that
   storm in the app; frame time while moving the map no worse than with one radar.
3. Server process on a computer against recorded files. Proof: 142 radars for 1 hour, under 5% of a core, under 200 MB, killed and
   restarted without a broken file; unit tests for cleaning on 6 saved cases (birds, debris, winter, clutter, wind farm, hail).
4. On the server for a week, nobody sees it. Proof: health shows it, warnings and pages answer as fast as before, also during an update.
5. Setting on for testers, then for all from zoom 8. Proof: loop size as in section 5; a switched-off radar leaves no hole.
6. Later: move scans to one time with the storms' motion; mountain table; calibration steps.

## 9. The server
Today's (2 cores, 3.7 GB with 2.5 free, 21 GB disk free): enough. 4% of a core, about 130 MB (measured peak of the whole run; allow 400),
under 200 MB of disk, 8 to 13 GB in a day. Ready-made tiles would need 690 MB and 10 times the processor: possible, not wise during a build.
What 6 cores / 12 GB / 100 GB would add (OVH: out of stock on Dec 23):
- 30 days of joined maps to look back at: 1 to 2 GB a day = 30 to 60 GB (calculated).
- All tilts of all radars (Level II): 231 GB a day in on May 17, 2025, 33,915 volumes, 6.8 MB on average, 13.1 GB in the busiest hour
  (measured from the list). Unpacking 0.7 s per volume and product: 0.4 of a core in the busiest hour, 1.2 for three products (calculated).
- Own 3D map (33 heights): 1 km = 0.8 GB and about 0.5 core; 500 m = 3.2 GB and about 2 cores (calculated from 100 ns a cell).
  Gives strongest echo, hail size and tops in our own detail. 8 cores / 24 GB is the comfortable size for 500 m.
- 231 GB a day can't be stored on any of these sizes, only passed through.

## 10. Not known
- Mountains (3), wind farms (4), a clear night with clutter (4). Only two minutes were compared.
- Speed on a real phone with 4 to 7 sweeps on the GPU, not tried. Memory there: 0.84 MB a piece, 12 frames x 7 = about 70 MB (calculated).
- The server's real speed: all times are from this busy computer.
- Alaska, Hawaii, Puerto Rico, Guam: left out (MRMS has its own maps for some of them).
- Canadian radars: not in these buckets. Not tried.

## 11. Sources
- MRMS join (weighted mean by distance and height, 100 km and 2 km): https://vlab.noaa.gov/web/wdtd/-/qpe-mosaic-process (search result only, page not reachable here)
- About 180 radars, US and Canada, 1 km, 2 minutes: https://ams.confex.com/ams/94Annual/webprogram/Manuscript/Paper240487/28Hydro_MRMS_QPE_IOCs_Zhang%20et%20al.pdf (search result only)
- MRMS cleaning: https://repository.library.noaa.gov/view/noaa/31698 (abstract from the search)
- Moving scans to one time, calibration: https://www.weather.gov/media/mdl/LakshmananStumpf2006_RealTime3D.pdf (read)
- Sampling at half a beam width: https://www.nssl.noaa.gov/users/wood/public_html/PUBL/CONF/SLS_19/conf_paper.html (search result only)
- Server sizes: https://us.ovhcloud.com/vps/ (search result only)

## 12. Scripts in t/
`./run.sh pieces <json> <outdir>` gates; `./run.sh usb 8 <json> <outdir>` tiles; `fetchb.py <YYYYmmddHHMMSS> <json>` fetches a minute;
`cmp.py` against MRMS; `try.py` the picture (needs `./run.sh joinb ...` first); `views.py` download per screen; `survey.py` delays; `l2list.py` Level II.
Downloads and generated files were deleted afterwards; the scripts make them again.
