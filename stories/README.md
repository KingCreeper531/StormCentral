# Storm Central weather stories

Twice a day GitHub Actions gathers the national weather picture from free
official data and has Claude Haiku write the day's news stories from it. The
stories appear on the news pages of the app and of stormcentralwx.com, labelled
Storm Central, each readable in full on our own site.

| File | What it does |
|---|---|
| `collect.ts` | Gathers the briefing: SPC outlooks (days 1-3), the last 24 hours of storm and snow reports, active NWS land alerts by type and state, NHC storms, the largest wildfires, and WPC's national forecast discussion and storm summary. A source that fails is listed and the rest still go in. |
| `write.ts` | Claude Haiku (`claude-haiku-5-5`) writes 1 to 4 stories from the briefing as structured JSON: only the briefing's facts, attributed to the agencies, most important first. |
| `check.ts` | The fact check: a story with any number that isn't in the briefing is thrown away. |
| `publish.ts` | Adds the new stories to the published file: a week's worth, newest first, skipping a story like one from the last 18 hours. |
| `main.ts` | Runs it all; also writes a readable Markdown copy of the run (the workflow's summary). |

## Where the stories live

`.github/workflows/weather-stories.yml` runs at about 6:25 AM and 5:25 PM
Eastern and commits `stories.json` to the **stories-data** branch, which holds
nothing else. The app's `/api/news` (`src/lib/feeds/news.ts`) reads it from
`raw.githubusercontent.com`, so a run never touches `main` or starts a deploy.

It needs the `ANTHROPIC_API_KEY` repository secret (the same one the Shorts
use). Run it by hand from **Actions → Weather stories → Run workflow**.

## Try it locally

```sh
ANTHROPIC_API_KEY=... npx tsx stories/main.ts   # writes stories/out/
```
