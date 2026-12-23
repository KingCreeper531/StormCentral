# Storm Central weather stories

Twice a day GitHub Actions gathers the national weather picture from free
official data and has Claude Haiku write the day's news stories from it. The
stories appear on the news pages of the app and of stormcentralwx.com, labelled
Storm Central, each readable in full on our own site, with the official maps that
fit it. The National Weather Service's own picture stories go out with them.

| File | What it does |
|---|---|
| `collect.ts` | Gathers the briefing: SPC outlooks (days 1-3), the last 24 hours of storm and snow reports, active NWS land alerts by type and state, NHC storms, the largest wildfires, and WPC's national forecast discussion and storm summary. A source that fails is listed and the rest still go in. |
| `write.ts` | Claude Haiku (`claude-haiku-5-5`) writes 1 to 4 stories from the briefing as structured JSON: only the briefing's facts, attributed to the agencies, most important first. |
| `check.ts` | The fact check: a story with any number that isn't in the briefing is thrown away. |
| `illustrate.ts` | Gives the stories their maps and adds the offices' stories, in 6 minutes at most. When the time is up every request ends, and what isn't done is left out. |
| `pictures.ts` | Finds each story's maps: the outlook for the day it is about (severe storms, flash floods, winter storms, the tropics) or the national warnings map, and a radar map for the bigger storms. The day comes from the weekdays the story names and the risk level it gives. None when a map would show nothing in the story's states, and no forecast map for a story about what already happened. |
| `places.ts`, `winter-map.ts` | The states a story names, and our own map of the winter storm severity index (its maps can only be had as shapes). |
| `studio.ts` | Draws the pictures in headless Chrome and saves each as WebP, 1200, 800 and 240 pixels wide. |
| `offices.ts` | Takes the picture stories of the Weather Service offices with the most serious warnings out, and keeps them until their forecast is over. |
| `look.ts` | Has Claude Haiku look at each office's picture before it goes out. One with a photograph or anyone else's name in it, or one it can't be sure about, is never kept or shown: some offices put in photos that aren't theirs. The office's text goes out without it when it says enough, or its next story takes the place. |
| `publish.ts` | Adds the new stories to the published file: a week's worth, newest first, skipping a story like one from the last 18 hours. |
| `main.ts` | Runs it all; also writes a readable Markdown copy of the run (the workflow's summary). |

## Where the stories live

`.github/workflows/weather-stories.yml` runs at about 6:25 AM and 5:25 PM
Eastern and publishes `stories.json` and the pictures it uses (`pictures/`) to the
**stories-data** branch, which holds nothing else and is always one single commit,
so old pictures don't pile up in it. A picture that can't be fetched or drawn is
left out; the story still goes out. The app's `/api/news` (`src/lib/feeds/news.ts`) reads it from
`raw.githubusercontent.com`, so a run never touches `main` or starts a deploy.

The workflow needs the `ANTHROPIC_API_KEY` repository secret.

## Try it locally

From the repository's root:

```sh
npm install
ANTHROPIC_API_KEY=... npx tsx stories/main.ts   # writes stories/out/
```

The pictures need Chrome, or `npx playwright-core install chromium`.
