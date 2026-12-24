# Storm Central YouTube videos

Makes vertical Shorts and full-length videos from live NOAA data. GitHub Actions renders
them on a schedule and uploads them; without YouTube credentials a run only renders.

| Kind | What it shows | When there's one |
|---|---|---|
| `outlook` | SPC's risk map, the highest risk, the tornado, wind and hail odds | mornings with a Slight Risk or higher |
| `recap` | the day's tornado, wind and hail reports in time order, the totals, the extremes | evenings with at least 2 tornado reports or 40 severe reports |
| `snow` | the past 24 hours of NWS snowfall reports and the five biggest totals | mornings after a big snow |
| `weekly` | SPC's outlook for each of the next eight days | Sundays when some day has a severe risk |
| `tropical` | the National Hurricane Center's cone, track and forecast | daily, one per named storm |
| `fire` | the most significant wildfire, its perimeter, size, containment and growth | daily, when one is big or growing |
| `breaking` | a Tornado or Flash Flood Emergency, Extreme Wind Warning, PDS tornado warning or watch, or SPC High Risk | checked every 10 minutes |
| `seasonal` | NOAA's three-month temperature and precipitation outlook | the third Thursday of each month |
| `review` | the past week's storm days replayed on radar, full length (16:9) | Sundays after an active week |
| `lesson` | Radar School, a lesson on reading radar, full length (16:9) | Wednesdays |
| `history` | a historic storm on its anniversary, on the radar that saw it | dates in the catalog |

The exact rules are in each kind's file. The times are in
`.github/workflows/youtube-shorts.yml` and `youtube-breaking.yml`, which run on schedule only
where the repository variable `SHORTS_ENABLED` is `true`.

## How it's put together

| File | What it does |
|---|---|
| `main.ts` | One run: makes a kind's videos, renders them, uploads them. Every setting is listed at the top of the file |
| `kinds/` | One file per kind: fetches its data, decides whether there's a video, writes the English and Spanish text |
| `*.html`, `common.js` | The page that draws each kind |
| `render.ts` | Chromium draws a page frame by frame into ffmpeg |
| `narration.ts`, `voice.ts` | The narrator's script, timed to the scenes, read by edge-tts. When its service has no voice free, `scripts/offline-voice.sh` reads it on the same computer. A video with a line that can't be heard isn't uploaded |
| `post.ts`, `retry.ts` | What counts as posted; and every hour, another try for a video whose data couldn't be loaded, that had no voice or that YouTube didn't take |
| `script.ts` | A language model may reword the script. Every line is checked against the data (numbers, places, days, hazards, "no" and "not"), and one that fails is read as written |
| `variety.ts` | Remembers recent posts, so nothing repeats and the look changes from post to post |
| `breaking-check.ts` | The quick look for a new event, without a browser |
| `radar-archive.ts`, `radar-sim.js` | Real storms from NOAA's NEXRAD archive and labelled simulated ones, for the lessons |
| `app-capture.ts` | Records Professional mode in the web app for the lessons that show it (`SHORTS_APP_URL` for another copy of the app) |
| `lesson-draft.ts` | Drafts a lesson on the next topic in `lessons/topics.txt` (below) |
| `youtube.ts`, `stats.ts`, `health.ts` | The upload, the statistics report and the daily health check |
| `cron-job-org.ts` | The schedule on an outside scheduler, since GitHub starts scheduled runs late |
| `fixtures/breaking/` | Saved scenarios for tests and trial runs |
| `vendor/` | Maps, fonts and libraries (see its [README](vendor/README.md)) |

## Render a video locally

It needs Node.js 22 and ffmpeg, and no account. From the repository's root, install the
packages and Chromium once:

```sh
npm install
npx playwright-core install chromium
```

Then build the script and make a video:

```sh
npx esbuild shorts/main.ts --bundle --platform=node --format=esm --external:playwright-core --outfile=shorts/out/shorts.mjs
SHORTS_KIND=recap SHORTS_LATEST=1 SHORTS_VOICE=false node shorts/out/shorts.mjs
```

The video and its title and description go to `shorts/out/`. For the narrator, install
`edge-tts` (Python) and leave out `SHORTS_VOICE=false`. `SHORTS_VOICE_NAME=offline` tries the voice
that runs on your computer (Linux, Python 3.12 or 3.13, about 400 MB the first time).

`SHORTS_SAVE=some/folder` keeps the data a run fetched, and `SHORTS_FIXTURES=some/folder`
renders from it again offline. A saved scenario works the same way:

```sh
SHORTS_KIND=breaking SHORTS_FIXTURES=shorts/fixtures/breaking/high-risk SHORTS_VOICE=false node shorts/out/shorts.mjs
```

## How a lesson is drafted

`.github/workflows/radar-school-draft.yml` runs `lesson-draft.ts`:

1. It reads Wikipedia and NOAA's radar pages on the topic.
2. A language model writes the lesson from that text, quoting a source for every factual line.
3. Each quote must be in a source word for word and carry the line's numbers, and a second
   model has to agree that the source supports the line. Lines that fail are dropped.
4. A draft that passes every check (enough lines kept, few dropped, safety advice only from
   NOAA or the NWS, full length) is saved to `lessons/` and scheduled for the next free week.
   One that doesn't becomes a pull request and isn't made into a video.

The hand-written lessons in `kinds/lesson.ts` are read as written.
