p="./beat/height.md"; s=open(p).read()
R={}
R["COMP"]="**won at the same second**; looking back, some minutes later, ours alone lost, half and half with NOAA's won"
R["COMPDO"]="yes for the live picture, mixed with NOAA's in the loop"
R["B"]="""The 500 m map took 0.33 of a core and 1,074 MB and brought nothing for hail. So: 1 km.
With moving the storms and rotation on top it is about 0.4 core and 0.7 GB (calculated). That fits beside the app on today's server."""
R["COMPTABLE"]="""| map | practice, 14 moments | first exam, 14 moments | second exam, 18 new moments |
|---|---|---|---|
| **What a person could see at the same second** | | | |
| NOAA's map in the store then | 7.95 dB, 49.2% | | 8.36 dB, 47.0% |
| ours, newest turn at every angle, standing still | 6.83, 59.3% | | 7.47, 56.8% |
| **ours, the same, moved along with the storms** | **6.11, 64.1%** | | **6.55, 65.1%**: scatter -1.81 (-2.47 to -1.31), cores +18.1 (+13.1 to +24.2), **won** |
| NOAA's map moved the same way | 6.69, 57.6% | | 6.85, 60.4% |
| **Looking back at that minute** | | | |
| NOAA's map 4 to 6 minutes later, its best | 5.86, 63.5% | 6.73, 58.3% | 5.87, 67.6% |
| ours, first version: whole volumes, standing still | 5.99, 65.3% | 7.51, 56.9%: +0.78 (+0.37 to +1.30), **lost** | |
| ours, turns from before and after, moved | 5.71, 67.3% | | 6.14, 67.3%: +0.28 (+0.12 to +0.44), **lost**; cores level |
| half ours, half NOAA's | 5.44, 66.9% | | 5.76, 68.3%: -0.11 (-0.27 to -0.01), won |
- The gap was age, not the join. A whole volume takes about 7 minutes. Its upper beams are 4 to 5 minutes old when it is there, and storms move 3 km in that time.
  Two steps: use every turn as soon as it is done (75 s after it began), and move each turn by the storms' own motion to the minute shown.
- Against NOAA's map moved the same way ours still has more cores (+4.7, +2.8 to +7.1) and a closer link; the scatter is -0.25 (-0.54 to +0.08), not sure.
- One motion for a box of about 270 km, found by laying each radar's newest volume over the one before.
- The second exam was a new draw of 18 days never used before. The "looking back" row is its second use, for a rule fixed on practice.
- Tops at the same second, without the small files: ours alone 5.56 against 5.39, about level, and it misses 5.6% of the tall ones (NOAA 1.2%).
  Half and half with NOAA's: 5.20, -0.19 (-0.29 to -0.11), won. The small EET files fill those gaps; live and moved they weren't tested."""
R["COST"]="""Busy hour = May 17, 2025, 03 to 04 UTC: 142 radars, 1,594 volumes, 13.95 GB. "Core" = share of one core of the shared test computer, processor time only.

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
| Alaska, Hawaii, Puerto Rico, Guam | 13 to 15 radars, 10.6 to 16.9 GB a day, about 7% more (traffic measured) |

### Traffic
Every beam of every radar: 231 GB on May 17, 2025, 247 on Jul 15, 2026, 108 on Dec 16, 2026. Busiest hour 14 GB = 31 Mbit/s. About 3 to 7 TB a month (calculated).
Nothing of it is stored. **Check the server's traffic allowance before starting.** Joined maps kept 2 hours: about 100 MB in 1 km, 400 MB in 500 m (calculated).

### Size of the server
- **Today's (2 cores, 3.7 GB, 2.5 free): enough for 1 km**: about 0.4 core and 0.7 GB, small disk. The tight moment is an app update building on the same 2 cores.
- 4 cores / 8 GB (about $16 a month): the comfortable size for 1 km beside the app, or for 500 m.
- 8 cores: nothing here needs them. PLAN.md guessed 0.5 core and 0.8 GB for 1 km, 2 cores and 3.2 GB for 500 m. Measured is less, because empty air isn't stored."""
R["ROAD"]="""| row | shortest honest road |
|---|---|
| strongest echo, looking back | Ours has 0.28 dB more scatter. Next: motion for smaller areas, level the radars against each other (fresh.md does it for the low beam). Data is there; it needs a third draw, about 1,100 storm hours of 2021 and 2022 are left. Until then half and half |
| rotation | Level II wind instead of N0G, the two wind speeds a radar measures used together, false rays near the radar removed, neighbours joined. No new host. 16 cases can't show a gain under about 5 points: about 25 to 30 exam cases are needed (calculated), the storms of 2025 and 2026 have them |
| rain far from gauges | River and state gauges through mesonet (HADS). Six states alone: 3,347 stations with rain in 6 hours (CA 1,844, CO 554, NC 356, OK 309, IA 161, KY 123). Needs a filter for broken gauges. First repair our radar-only map: it is behind NOAA's by 0.5 mm |
| rain of the last hour | The same hourly gauges. NOAA's second map waits 57 minutes for them; ours could be there after 10 to 15 (guess), so a win would also be an early one |
| Alaska | The better cleaning from reach.md, then tuning on its own cases. No new host |
| Hawaii, Puerto Rico, Guam | Cases first: 72, 9 and 9 wet reports in 313 moments. Months of saved station reports, or volunteers' gauges there (days instead of minutes) |
| hail size in inches | Not to be shown with these reports: people name coins and find only some of the stones, so a fixed guess beats every map. It needs measured stones from many storms; I know no open store of them |"""
R["STEPS"]="""1. **The 3D program, hail and water, 1 km.** From `code/ts/`: `vol.ts` (read), `pack.ts` (clean), `fast.ts` (join, with `fill`), `server.ts` (the loop), and Stormy's unpacker as the app has it. Own service like the
   lowest-beam map in PLAN.md section 6, MemoryMax=1200M, CPUQuota=80%, at most 4 downloads at once. Hail rule as frozen: `{"join":"near","within":50,"fill":1}`. `fast.ts` averages (L=50); the nearest radar costs the same
   (measured), swap that line. Freezing heights once an hour from HRRR (`env.py`). Skip damaged volumes, keep the one before.
   Proof: the same hail score as `hail_score.py` gives, and one day on the server with nobody seeing it, under 0.5 core and 1 GB.
2. **Tops**: the 3D top averaged with the radars' EET files (`tops_mix.py`, `wm200`). Proof: `tops_score.py`.
3. **Morning rain**: `rain_get.py`, `rain_exam.py`, `gridcost.py`: ours + both of NOAA's + gauges, once an hour from about 8 AM Eastern as the reports come in. Where no gauge is within 10 km: the mix, never ours alone.
4. **Live strongest echo**: the store with pieces, newest turn at every angle, moved with the storms (`beamcalc.ts`: `newest`, `moved`, `motion`). Proof: `score2.py` on a third draw, and the real delay of the pieces, which I took as 75 s.
5. **In the app**: hail as classes (small, 1 inch, 1 3/4, 2 and more) with x 0.7, each map with its real age. NOAA's layer stays underneath and takes over when ours is older than 6 minutes or a radar is missing.
6. **From NOAA, as files from its store**: rotation tracks (RotationTrack60min), rain with gauges of the last hours (MultiSensor_QPE), and all maps for Alaska, Hawaii, Puerto Rico and Guam (its store has them there too).
7. Rotation and hourly gauges are the next two to try, in that order: people look at rotation when it is dangerous."""
R["UNKNOWN"]="""- All tests ran on saved files, hail and rotation on 2025 and 2026, tops and strongest echo on April to September of 2021 and 2022, because the airport radars' own maps are in the store only from 2020 to 2023. NOAA may have changed its maps since.
- Airport radars measure on another wavelength, which heavy rain weakens. It hits both maps alike, but it isn't a perfect truth.
- Hail and tornado reports come from people: roads and towns have more. Both maps were read at the same places.
- NOAA's hail and rotation maps were taken for the whole hour, ours too. Which one is there first wasn't tested.
- The hail exam has 12 cases, rotation 8. Winter, the West and the coast are thin in both.
- 10 and 6 minutes of the busy hour ran live, not a whole day. A slow leak of memory would not have shown.
- The three parts weren't put together: the better cleaning (reach.md) and the levelled radars (fresh.md) aren't in these numbers.
- Speed of the real server isn't known. Everything here is from the shared test computer.
- 95% ranges with this many rows: one or two "sure" marks can be luck."""
R["SCRIPTS"]="""Pictures (double size): `height/pictures/hail_26032623.png` (Ohio and Indiana, March 26, 2026), `height/pictures/kentucky_250517.png` (strongest echo and tops, May 17, 2025, first version),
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
Hosts: noaa-mrms-pds, unidata-nexrad-level2, unidata-nexrad-level2-chunks, unidata-nexrad-level3, noaa-hrrr-bdp-pds (Amazon S3), mesonet.agron.iastate.edu. None that this part asked was refused."""
for k,v in R.items(): assert f"@@{k}@@" in s,k; s=s.replace(f"@@{k}@@",v)
open(p,"w").write(s); print(len(s), "@@" in s)
