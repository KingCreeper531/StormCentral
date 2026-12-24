# Automatic storm outlook

Every hour GitHub Actions works out where in the lower 48 states severe storms are possible in the next hours, and
publishes the numbers as one small JSON file. The app draws the areas (Radar, Layers, "Automatic storm outlook", an
experiment that's off by default) and puts the numbers into words, in English or Spanish. It's unofficial and says so in
its first line and on the map. No AI and no key: a weighted sum and fixed sentences.

| File | What it does |
|---|---|
| `load.ts` | Loads single fields of the newest HRRR run by byte range (about 45 MB of its files' several GB), the radar mosaic (MRMS), the last balloons and the airport stations (both from IEM). |
| `write.ts` | Runs the formula, groups the squares into areas, and collects each area's numbers, the nearest balloon's and the stations' differences from the model. |
| `main.ts` | Runs it all. Does nothing when the newest run is out already, and waits a few minutes for one that isn't complete. |
| `record.ts` | What is kept of every outlook on the **outlook-record-data** branch, so it can be judged by the rules in [RECORD.md](RECORD.md). |
| `count.ts`, `judge.ts` | Once a day (`.github/workflows/outlook-record.yml`): hold the kept outlooks against the reported severe weather and save the counts beside them. |
| `data/` | The formula, how common reports are by place, time of year and time of day, and each square's state. Written by the research. |
| `../src/lib/auto-outlook/` | What the app shares: the GRIB2 reader, the grid, the formula's fields, the outlines, the words. |

## The rules it keeps

- A map without an area means it has nothing to say, never that a place is safe.
- It never sends a notification and lies under every official warning, watch and discussion. Those about the same place
  stand above its own text.
- Every number comes from the data, with its time. Chances are what the test found for areas like it.
- Data that's missing at NOAA ends a run quietly, and the published file stays. A run fails, once and not every hour, when
  nothing new has come for 6 hours or when there's something to fix, like a file format that changed.
- An area with anything wrong in it is left out by the app (`check.ts`), and nothing of ours can take the map or a warning
  with it.
- "No area drawn" and "not available" are said in Layers, never in a box on the map, which could cover a warning. They are never said in the same words. Neither says there are no storms.
- When its run is more than two behind (3.5 hours old), the app shows nothing and says so (`feeds/auto-outlook.ts`, by the server's clock).

## The test

The formula, the limit from which a square is drawn and the stated chances come from a test with whole days, simple
opponents and proof days that stayed closed until one version was frozen. The rules, the code and the scores are on the
`auto-discussions-research` branch (`research/auto-discussions/`). A change to `src/lib/auto-outlook/fields.ts` or
`data/formula.json` is another version and needs a test of its own.

On 180 whole days of 2025 and 2026 (every fourth by the calendar, 1,440 writings, scored once with the frozen version):

| | This outlook | Best simple rule (the model's smoothed updraft swaths) |
|---|---|---|
| Overlap of drawn and hit squares (CSI) | 0.227 (90 % range 0.210 to 0.243) | 0.174 |
| Severe reports inside an area | 63 % (59 to 66) | 49 % |
| Areas with a report | 70 % (68 to 72) | 65 % |
| Drawn area that wasn't hit | 71 % | 76 % |

Better by 0.053 (0.043 to 0.062). It covered a quarter or more of 92 % of SPC's watches, in the middle case 2.2 hours
before they were issued, and 59 % of the discussions before a watch. Different areas a day: 2.5 in spring, 5.6 in
summer, 0.9 in autumn, 0.2 in winter; one on 58 quiet days. Weakest in autumn (38 % of the reports found) and from the
12 UTC run (31 %).

The size of an area says most about it: of those under 20,000 km² 35 % had a report, of those over 120,000 km² all. The
text gives the number for the area's own size. The correction for one place's chance was fitted on the choosing days after
the version was frozen and before the proof was scored; it changes no area.

The chance for an area and for one place in it held within 10 points. **The chances for hail and for tornadoes alone did
not** (hail: said 71 %, was 56 %; tornado: said 49 %, was 38 %), so the text gives only the order of the kinds.

Balloons and stations are only compared and named. They don't change an area or a chance, and it isn't tested whether
that would help.

## Where it runs

`.github/workflows/auto-outlook.yml`, started twice an hour by cron-job.org (`shorts/cron-job-org.ts`) and by GitHub's own schedule as a backup. It publishes `outlook.json` to the
**outlook-data** branch, always one single commit, and `/api/auto-outlook` reads it from there. A run of the model is
complete about 65 minutes after its time, and writing takes 5 to 15 seconds, 55 to 75 MB of download and up to 500 MB
of memory. That memory for an hourly job is why it doesn't run on the app's server, which is busiest on storm days.

## Try it

```sh
npm install
npx tsx outlook/main.ts                              # the newest run, to outlook/out/outlook.json
OUTLOOK_RUN=2024-05-06T21 npx tsx outlook/main.ts    # a past one (UTC), without the stations
```
