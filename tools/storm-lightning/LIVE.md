# Lightning: what a live run needs

Measured 2026-12-25 on open days with `live.py` and the archive's upload times. Nothing is built, nothing goes into the app.

**Files, all public** (noaa-mrms-pds, noaa-goes19, no key):

| What | One run reads | MB an hour, all day long | There after its own time stamp: middle, 95 of 100, 99 of 100 |
|---|---|---|---|
| Satellite flashes (GLM), every 20 s | 60 files, 18 to 24 MB | about 70 | 21 s, 34 s, 3 min |
| Satellite cloud tops (ABI band 13), every 5 min | 3 files, 11 to 12 MB | about 48 | 19 s, 41 s, 1.5 min |
| Radar: rain, -10 °C, -20 °C, every 2 min | 6 files, 6 to 10 MB | about 60 if fetched every 5 min, 150 if every 2 | 46 to 84 s, 2 to 3 min, 31 to 37 min |
| Ground strokes, 5 and 30 minutes | 2 files, under 0.1 MB | under 1 | 2 min, 4.5 min, 36 to 44 min |
| The MRMS chance, 30 minutes | 1 file, 0.1 MB | under 3 | 3 min, 10 min, 39 min |

**Together about 180 MB an hour at a run every 5 minutes, about 4 GB a day.** The satellite's times count from when the file was made, the others from the time in the name. The sizes are of one stormy day; the hourly figures are worked out from them, not run for an hour.

**One run, 4 cores, loading included:**
- **Whole country:** 4 and 11 s (9,443 and 20,245 places with something near), 4 to 12 s of one core's work.
- **200 places drawn by chance:** 2 and 4 s, for the same files. **Saved places don't make the download smaller,** because every file holds the whole country; they save only seconds. So: one run for the country, the app looks up its place.
- **Memory:** 1.6 GB at most. **One file at a time on one core: 0.86 GB** (measured, same numbers in), and the run takes 9 and 17 s instead of 4 and 13. 0.3 GB of that is there before anything is loaded: the programs themselves.
- **Only a thought, not built:** smaller number types for the grids of strokes, flashes and cloud tops would save roughly another 0.1 to 0.2 GB, estimated from their sizes. Then every chance must first be shown to be the same as the frozen version's, or it is another version.

It ran next to the archive in a data centre. A slower line takes longer.

**When it can't say anything:** on the open days 69 of 1,800 times (4 of 100) fell out because radar or strokes were missing or more than 15 minutes late, mostly in long gaps on a few days (2024-07-04: 9 of 12 times). Live it must then say **"no number now", never a low one**. The counts in `ROUNDS.md` leave these times out for both sides.
**Not tested:** what happens without the satellite; runs at other minutes than 5 past the hour.

**The safety line:** thunder heard means go inside, whatever the number says. A low chance is never "safe".
