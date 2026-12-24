# Our own 3D map: strongest echo, hail, storm tops, rotation, rain totals, islands

Written Dec 23, 2026. "Measured" unless marked "calculated" or "guess". Test code and results are in `height/`, notes in `height/progress.md`.
"Practice" = cases used to choose the rules. "Exam" = other days, opened after the rules were fixed, every use logged in `height/exam_log.txt`.
The range in brackets is where 95% of redraws of whole storms fall. If it includes 0, the difference isn't sure.

## 1. Answer
| what | against NOAA, in the exam | make it ourselves? |
|---|---|---|
| hail, where it fell | **won** | yes |
| hail, how big | nobody knows it, NOAA's or ours | show ours x 0.7, as classes, never as a sure size |
| storm tops | **won**, 3D map and the radars' own top files together | yes |
| strongest echo | **won at the same second**; looking back, some minutes later, ours alone lost, half and half with NOAA's won | yes for the live picture, mixed with NOAA's in the loop |
| rotation tracks | level | take NOAA's, show both later |
| rain of a day | **won**, with volunteers' gauges near by; far from every gauge level or lost | yes, for the morning total |
| rain of the last hour | ours alone lost; with airport stations level with NOAA's first gauge map, behind its second | ours and NOAA's mixed |
| Alaska | lost | take NOAA's |
| Hawaii, Puerto Rico, Guam | not known, too few reports | take NOAA's |

One small server is enough. The 1 km map of the whole country, all in one program at the real pace of the busiest storm hour, took
**0.26 of one core and 555 MB**. The 500 m map took 0.35 of a core and 1,074 MB and brought nothing for hail. So: 1 km.
With moving the storms and rotation on top it is about 0.4 core and 0.7 GB (calculated). That fits beside the app on today's server.

## 2. The scores
### Hail (reports of 1 inch and more, within 3 km)
Score = share of the reports caught when both maps may mark the same area (mean over 0.5 to 8% of the box). NOAA = MESH_Max_60min.
| map | practice, 12 cases, 309 reports | exam, 12 cases, 256 reports |
|---|---|---|
| NOAA | 83.8 | 92.9 |
| ours, first try (nearest radar, no filling) | 86.3, +2.5 (-3.6 to +5.2) | not run |
| **ours, hole over the radar filled** | **88.7, +4.9 (+2.0 to +7.0)** | **95.4, +2.6 (+0.6 to +3.6)**, better in 7, worse in 2 |
| same in 500 m | 88.1, +4.2 (+1.4 to +6.4) | not run: no gain over 1 km |
| only the small ready-made files (DVL, EET) | 86.3, +2.4 (-3.3 to +5.9) | 90.1, -2.7 (-5.5 to +1.0) |
- What helped: 1. take the nearest radar at each height, don't average. 2. Over a radar there is a hole its highest beam can't see into. Billings, Montana,
  Aug 7, 2025 lost 40 points because the storm stood there. Now the highest beam's echo goes on upward, 1 dB weaker per km.
- When only 0.5% of the box may be marked, ours catches 82.4% in the exam, NOAA 71.9%.
- In plain words (exam): ours x 0.7 marks "1 inch and more" on 0.30% of the box and has 73% of the reports inside; NOAA marks 0.51% and has 72%.
- **Size in inches doesn't work, on either map.** Link between shown and reported size in the exam: 0.12 (ours), 0.08 (NOAA). Always saying
  1 1/4 inch is off by 12.6 mm, NOAA by 16.9, ours by 24.2 as it comes and 15.5 with x 0.67 (fitted on practice). So: classes, not numbers.

### Storm tops (against the airport radars' own tops, which neither map uses; 15 to 75 km from them)
Scatter = how far off in thousand feet once a map's steady difference is taken away. Lower is better.
| map | practice, 14 moments | exam, 14 moments, 5,122 squares |
|---|---|---|
| NOAA EchoTop_18 | 8.1 | 8.68 |
| NOAA LVL3_HREET, its best | 4.88 | 6.11 |
| ours, 3D map | 5.03 | 6.00, -0.11 (-0.39 to +0.26), not sure |
| ours, the radars' small top files (EET), 9 MB an hour | 4.83 | 5.93, -0.17 (-0.54 to +0.21), not sure |
| **ours, both together** | **4.75** | **5.72, -0.39 (-0.74 to -0.02)** |
Each map was taken at its best minute, so this isn't about being fresh. The win is small, and 2021 to 2022 only: the airport radars' tops stop in 2023.

### Strongest echo (against the airport radars' own, 1 km squares of 15 dBZ and more)
"Cores right" = of the squares where the airport radar has 45 dBZ and more, how many the map marks when it may mark the same number.
| map | practice, 14 moments | first exam, 14 moments | second exam, 18 new moments |
|---|---|---|---|
| **What a person could see at the same second** | | | |
| NOAA's map in the store then | 7.95 dB, 49.2% | | 8.36 dB, 47.0% |
| ours, newest turn at every angle, standing still | 6.83, 59.3% | | 7.47, 56.8% |
| **ours, the same, moved along with the storms** | **6.11, 64.1%** | | **6.55, 65.1%**: scatter -1.81 (-2.47 to -1.31), cores +18.1 (+13.1 to +24.2), **won** |
| ours, moved, with data 70 s older (a map every 2 minutes, joining takes time) | 6.75, 60.7% | | **6.93, 62.3%**: -1.43 (-2.04 to -0.98), cores +15.3 (+10.3 to +21.1), **still won** |
| NOAA's map moved the same way | 6.69, 57.6% | | 6.85, 60.4% |
| **Looking back at that minute** | | | |
| NOAA's map 4 to 6 minutes later, its best | 5.86, 63.5% | 6.73, 58.3% | 5.87, 67.6% |
| ours, first version: whole volumes, standing still | 5.99, 65.3% | 7.51, 56.9%: +0.78 (+0.37 to +1.30), **lost** | |
| ours, turns from before and after, moved | 5.71, 67.3% | | 6.14, 67.3%: +0.28 (+0.12 to +0.44), **lost**; cores level |
| half ours, half NOAA's | 5.44, 66.9% | | 5.76, 68.3%: -0.11 (-0.27 to -0.01), won |
- The gap was age, not the join. A whole volume takes about 7 minutes, so its scans are 4 to 5 minutes old on average when we join them. At 40 km/h a storm moves 3 km in that time.
  Two steps: use every turn as soon as it is done (75 s after it began), and move each turn by the storms' own motion to the minute shown.
- **Most of the win is the moving.** NOAA's map moved the same way is much better too. Against that one ours has more cores (+4.7, +2.8 to +7.1), scatter -0.25 (-0.54 to +0.08), not sure;
  with data 70 s older the two are level. So moving NOAA's own strongest echo to the present is the cheap first step: no 3D map needed.
- One motion for a box of about 270 km, found by laying each radar's newest volume over the one before.
- The second exam was a new draw of 18 days never used before. The rows "looking back" and "70 s older" are its second and third use, for rules fixed on practice.
- Tops at the same second, without the small files: ours alone 5.56 against 5.39, about level, and it misses 5.6% of the tall ones (NOAA 1.2%).
  Half and half with NOAA's: 5.20, -0.19 (-0.29 to -0.11), won. The small EET files fill those gaps; live and moved they weren't tested.

### Rotation tracks (tornado reports within 4 km, same area marked on both)
| | practice, 8 cases, 60 reports | exam, 8 cases, 65 reports |
|---|---|---|
| NOAA RotationTrack60min | 81.5 | 82.9 |
| ours, from the low wind scans (N0G, 5 gates averaged) | 80.9, -0.6, not sure | 82.3, -0.6 (-7.4 to +3.4), **level** |
| both multiplied | | +3.0 (-2.8 to +6.6), not sure |
Ours shows false rays within about 20 km of a radar and nothing within 5 km of it (picture 3).

### Rain of a day (24 hours to the morning, in mm off at volunteers' gauges that were kept out of the correction)
| map | exam, 8 days, 7,721 checks |
|---|---|
| NOAA, radar only | 3.35 |
| NOAA with gauges, first (16 min after the hour) | 2.74 |
| NOAA with gauges, second (58 min after), its best | 2.51 |
| ours, radar only | 3.85 |
| gauges only, no radar | 2.77 |
| **ours with gauges** | **2.36, -0.15 (-0.24 to -0.06)**, better on 7 of 8 days |
| ours + NOAA's radar map + gauges | 2.20, -0.31 (-0.40 to -0.22) |
| ours + both of NOAA's + gauges | 2.13, -0.38 (-0.47 to -0.29), 8 of 8 days |
- The gauges do the work, not our radar map: NOAA's second map corrected with the same gauges gets 2.15.
- Big misses count more against ours: root mean square 4.77 against 4.58 for NOAA's. The mixes are better there too (4.31 and 4.13).
- Far from gauges it doesn't hold (all 16 days). No gauge within 10 km: 2.85 against 2.83, level. Within 20 km: 2.97, lost. Within 40 km: 3.20, lost.
  The mix with NOAA's stays ahead: 2.56, 2.65, 2.74.
- Gauges used: about 16,000 to 18,500 a day, CoCoRaHS volunteers and COOP stations, both through mesonet. They report once a day, in the morning. How many hours later
  they are complete wasn't measured.

### Rain of the last hour (airport stations, each left out when it is the one checked)
| map | there after the hour | practice, 32 hours | exam, 32 hours, 4,712 station hours |
|---|---|---|---|
| NOAA, radar only | 3 min | 1.05 | 0.93 |
| NOAA with gauges, first | 16 min | 0.93 | 0.77 |
| NOAA with gauges, second | 57 min | 0.71 | **0.61** |
| ours, radar only | | 1.04 | 0.99 |
| ours + airport stations | about 5 min (guess) | 0.86 | 0.82 |
| half ours, half NOAA's radar + airport stations | about 5 min (guess) | 0.82 | 0.77 |
- Our mix is as good as NOAA's first map with gauges and can be there about 10 minutes earlier. It loses to the second, by 0.16 mm (0.11 to 0.20).
- NOAA probably uses many of these airport stations itself. Then its score is too good here; I couldn't check which.
- The first look at these exam hours, without gauges: ours 1.05 against 0.99 for NOAA's radar map, lost (+0.004 to +0.116).

### Alaska, Hawaii, Puerto Rico, Guam (lowest beam against stations, 313 moments, 6,945 reports, 1,230 wet; nothing tuned)
Rain seen at equal false echo, against NOAA's lowest-beam map: all **-3.9 (-6.0 to -1.3), lost**. Alaska -3.7 (-6.2 to -1.4), 1,140 wet reports.
Hawaii -5.6, not sure, 72 wet. Puerto Rico and Guam 9 wet each: can't be judged. Against NOAA's base map: -1.5 (-3.3 to +1.0).
Probably the same reason as on the mainland (not checked there): our cleaning throws weak rain away.

### Do airport radars give NOAA an advantage here?
No sign of it. If NOAA's strongest echo used them, it would fit them best close by. It doesn't: ours trails by 0.5 dB at 2 to 8 km, 0.8 at 15 to 30, 0.5 at 50 to 75
(28 moments, 2021 to 2022, `height/data/airport.txt`). SCORECARD.md found the same for the lowest-beam map. So they are fair as truth here, and an open advantage for us.

## 3. What it costs
Busy hour = May 17, 2025, 03 to 04 UTC: 142 radars, 1,594 volumes, 13.95 GB. "Core" = share of one core of the shared test computer, processor time only.

### One program with everything in it, at the real pace of that hour (measured)
Loads each volume when it was done, unpacks, cleans, joins the country every 2 minutes, writes four maps (strongest echo, tops, hail, water). `code/ts/server.ts`
| | 1 km, 10 minutes | 500 m, 6 minutes |
|---|---|---|
| volumes, loaded | 246, 2.24 GB | 150, 1.36 GB |
| processor | 154 s = **0.26 core** | 118 s = **0.33 core** |
| unpacking and reading | 120 s | 75 s |
| cleaning and averaging | 16 s | 16 s |
| joining, one map | 2.0 s | 8.7 s |
| zipping, the rest (network, writing) | 10 s | 9 s |
| **most memory** | **555 MB** | **1,074 MB** |
| volume done -> in the program | 6 s, 90% within 16 s | 3 s, 90% within 10 s |
| written | 1.7 MB a map | 6.7 MB a map |
The joins took 6 to 10 s (1 km) and 17 to 23 s (500 m) of clock time here because eight jobs share 4 cores.
The clock ran out before the last map: 4 of 5 maps in 1 km, 2 of 3 in 500 m. With all of them it is 0.26 and 0.35 core (calculated).

### Playing the whole hour back from disk (measured)
| | 1 km plain | 1 km Stormy | 500 m plain | 500 m Stormy |
|---|---|---|---|---|
| maps | 31 | 31 | 12 | 4 |
| joining, all | 53.3 s | 51.4 s | 85.4 s | 25.8 s (plain 29.1 at that point) |
| slowest map | 2.3 s | 2.1 s | 8.7 s | 7.5 s |
| most memory | 647 MB | 804 MB | 1,375 MB | 1,422 MB |
- Plain and Stormy give the same map to the last bit. **For joining Stormy gains 4 to 11%: not worth a second version.**
- **The hot part is unpacking (bzip2), and there Stormy pays:** 273 ms a volume of 4.2 MB against 902 in plain code, 959 against 2,814 ms for 19.2 MB.
  In plain code the whole job would need about 0.7 core in the busy hour (calculated).
- 500 m has 4 times the cells and a quarter more processor, because unpacking is the same for both. It costs memory.

### What comes on top
| step | cost |
|---|---|
| moving every radar's scans to the minute shown | 53 ms a radar in 1 km, 141 in 500 m (measured, plain): 0.06 / 0.17 core at a map every 2 minutes (calculated); up to 150 MB more in 1 km if both copies are kept |
| rotation from N0G files | 82 ms a file (measured): about 0.08 core in the busy hour (calculated). N0G 382 MB in that hour |
| small files for tops, hail and rain (EET, DVL, DAA) | 9, 22 and 19 MB in the busy hour |
| gauge correction, once an hour | 8 s and 312 MB for the whole country (measured, 16,295 gauges); run it apart from the big program |
| pieces of volumes still being scanned, needed for the live win | 62 pieces a volume, one every 5 s (measured, 6 radars): about 90,000 requests in the busy hour (calculated). Their processor time wasn't measured |
| a wide winter storm | 1.5 times the wet area of the storm night: the join 1.5 times, 0.03 core more (calculated) |
| Alaska, Hawaii, Puerto Rico, Guam | 13 radars, 10 to 14 GB a day (measured on 3 days), about 6% more |

### Traffic
Every beam of every radar: 231 GB on May 17, 2025, 247 on Jul 15, 2026, 108 on Dec 16, 2026. Busiest hour 14 GB = 31 Mbit/s. About 3 to 7 TB a month (calculated).
Nothing of it is stored. **Check the server's traffic allowance before starting.** Joined maps kept 2 hours: about 100 MB in 1 km, 400 MB in 500 m (calculated).

### Size of the server
- **Today's (2 cores, 3.7 GB, 2.5 free): enough for 1 km**: about 0.4 core and 0.7 GB, small disk. The tight moment is an app update building on the same 2 cores.
- 4 cores / 8 GB (about $16 a month): the comfortable size for 1 km beside the app, or for 500 m.
- 8 cores: nothing here needs them. PLAN.md had calculated 0.5 core and 0.8 GB for 1 km, 2 cores and 3.2 GB for 500 m. Measured is less, because each radar's own scans are kept and not a full block of air.

## 4. The road for every row that isn't won
| row | shortest honest road |
|---|---|
| strongest echo, looking back | Ours has 0.28 dB more scatter. Next: motion for smaller areas, level the radars against each other (fresh.md does it for the low beam). Data is there; it needs a third draw (about 1,100 storm hours of 2021 and 2022 are left to draw from, not all with files). Until then half and half |
| rotation | Level II wind instead of N0G, the two wind speeds a radar measures used together, false rays near the radar removed, neighbours joined. No new host. 16 cases can't show a gain under about 5 points: about 25 to 30 exam cases are needed (calculated), the storms of 2025 and 2026 have them |
| rain far from gauges | River and state gauges through mesonet (HADS). Six states alone: 3,347 stations with rain in 6 hours (CA 1,844, CO 554, NC 356, OK 309, IA 161, KY 123). Needs a filter for broken gauges. First repair our radar-only map: it is behind NOAA's by 0.5 mm |
| rain of the last hour | The same hourly gauges. NOAA's second map waits 57 minutes for them; ours could be there after 10 to 15 (guess), so a win would also be an early one |
| Alaska | The better cleaning from reach.md, then tuning on its own cases. No new host |
| Hawaii, Puerto Rico, Guam | Cases first: 72, 9 and 9 wet reports in 313 moments. Months of saved station reports, or volunteers' gauges there (days instead of minutes) |
| hail size in inches | Not to be shown with these reports: people name coins and find only some of the stones, so a fixed guess beats every map. It needs measured stones from many storms; I know no open store of them |

## 5. Steps to build it
1. **The 3D program, hail and water, 1 km.** From `code/ts/`: `vol.ts` (read), `pack.ts` (clean), `fast.ts` (join, with `fill`), `server.ts` (the loop), and Stormy's unpacker as the app has it. Own service like the
   lowest-beam map in PLAN.md section 6, MemoryMax=1200M, CPUQuota=80%, at most 4 downloads at once. Hail rule as frozen: `{"join":"near","within":50,"fill":1}`. `fast.ts` averages (L=50); the nearest radar costs the same
   (measured), swap that line. Freezing heights once an hour from HRRR (`env.py`). Skip damaged volumes, keep the one before.
   Proof: the same hail score as `hail_score.py` gives, and one day on the server with nobody seeing it, under 0.5 core and 1 GB.
2. **Tops**: the 3D top averaged with the radars' EET files (`tops_mix.py`, `wm200`). Proof: `tops_score.py`.
3. **Morning rain**: `rain_get.py`, `rain_exam.py`, `gridcost.py`: ours + both of NOAA's + gauges, once an hour from about 8 AM Eastern as the reports come in. Where no gauge is within 10 km: the mix, never ours alone.
4. **Live strongest echo.** First move NOAA's own map with the storms (level with ours when ours is 70 s older). Then ours: the store with pieces, newest turn at every angle, moved with the storms (`beamcalc.ts`: `newest`, `moved`, `motion`). Proof: `score2.py` on a third draw, and the real delay of the pieces, which I took as 75 s.
5. **In the app**: hail as classes (small, 1 inch, 1 3/4, 2 and more) with x 0.7, each map with its real age. NOAA's layer stays underneath and takes over when ours is older than 6 minutes or a radar is missing.
6. **From NOAA, as files from its store**: rotation tracks (RotationTrack60min), rain with gauges of the last hours (MultiSensor_QPE), and all maps for Alaska, Hawaii, Puerto Rico and Guam (its store has them there too).
7. Rotation and hourly gauges are the next two to try, in that order: people look at rotation when it is dangerous.

## 6. Not known
- All tests ran on saved files, hail and rotation on 2025 and 2026, tops and strongest echo on April to September of 2021 and 2022, because the airport radars' own maps are in the store only from 2020 to 2023. NOAA may have changed its maps since.
- Airport radars measure on another wavelength, which heavy rain weakens. It hits both maps alike, but it isn't a perfect truth.
- Hail and tornado reports come from people: roads and towns have more. Both maps were read at the same places.
- NOAA's hail and rotation maps were taken for the whole hour, ours too. Which one is there first wasn't tested.
- The hail exam has 12 cases, rotation 8. Winter, the West and the coast are thin in both.
- 10 and 6 minutes of the busy hour ran live, not a whole day. A slow leak of memory would not have shown.
- The three parts weren't put together: the better cleaning (reach.md) and the levelled radars (fresh.md) aren't in these numbers.
- Speed of the real server isn't known. Everything here is from the shared test computer.
- 95% ranges with this many rows: one or two "sure" marks can be luck.

## 7. Pictures and scripts
Pictures (double size): `height/pictures/hail_26032623.png` (Ohio and Indiana, March 26, 2026), `height/pictures/kentucky_250517.png` (strongest echo and tops, May 17, 2025, first version),
`height/pictures/rotation_25033101.png` (Kentucky, Indiana and Ohio, March 30, 2025).

Run from `height/code` with `../venv/bin/python` (python 3.13 with numpy, scipy, eccodes, h5py, pillow) and `./build.sh <name>`, then `node out/<name>.mjs`.
| for | scripts |
|---|---|
| hail | `cases.py`, `caselist.py`, `env.py`, `noaacase.py`, `ts/feed.ts`, `ts/casecalc.ts`, `hail_score.py`, `hailfactor.py` |
| tops, strongest echo | `cases2.py`, `noaalive.py`, `noaalags.py`, `ts/beamcalc.ts`, `score2.py`, `tops_mix.py`, `airport.py` |
| rotation | `rotlist.py`, `ts/rot2.ts`, `tor_score.py` |
| rain | `gauges.py`, `rain_get.py`, `rain_exam.py`, `rain_far.py`, `rain_live.py`, `rain_hour.py`, `gridcost.py`, `hads.py` |
| islands | `outside.py`, `outside_score.py` |
| cost | `ts/server.ts`, `ts/replay.ts`, `ts/t_bz.ts`, `ts/t_move.ts`, `ts/t_near.ts`, `chunks.py`, `outcost.py`, `l3cost.py` |
The radar volumes were deleted; `ts/feed.ts` loads them again from the lists in `height/data`.
Hosts: noaa-mrms-pds, unidata-nexrad-level2, unidata-nexrad-level2-chunks, unidata-nexrad-level3, noaa-hrrr-bdp-pds (Amazon S3), mesonet.agron.iastate.edu. None that this part asked was refused.
