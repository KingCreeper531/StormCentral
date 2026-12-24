# Storm Central's own US forecast

A small server that makes a forecast for any place in the 48 contiguous states from NOAA's free files. Every three hours it loads a run of the National Blend of Models (NBM), with the HRRR and the GFS beside it, and in the hours between the first 36 hours of a newer one; it takes out what they are known to be off by, and answers one place at a time in the shape every page of the app already reads (`Forecast` in `src/lib/api/forecast-shape.ts`).

It is off: nothing asks it, and `vps/setup.sh` doesn't install it, until one line in the app's settings says so (below).

## Run it

Beside the app, on its server: put `NEXT_PUBLIC_OWN_FORECAST_FOR=stand-in` into `/etc/stormcentral/app.env` and run `vps/setup.sh` again. That starts two services. The app's pages have the line built in, so they ask from the app's next version on, and after it's taken out they stop with the next one; until then they get a quick no and go on to the National Weather Service. Take the line out and run it again, and the services, their user, their program and their data are gone.

**If you host it yourself:** a new version of the app doesn't bring a new forecast server. Run `vps/setup.sh` again for that.

| Service | What it does | What it may use |
|---|---|---|
| `stormcentral-forecast` | answers, on 127.0.0.1:8090 only | 350 MB, half the app's share of the processor |
| `stormcentral-forecast-loader` | loads, checks every five minutes | 450 MB, one core at most, and of the processor and the disk only what nobody else wants |

The app hands the answers on at `/api/own-forecast`, so the server has no address of its own on the internet.

By hand, with Node 22.15 or newer (no packages at run time):

```sh
npx esbuild forecast-server/serve.ts --bundle --platform=node --format=esm --target=node22 --outfile=serve.mjs
FORECAST_DIR=/var/lib/own-forecast node serve.mjs loader &
FORECAST_DIR=/var/lib/own-forecast node serve.mjs
```

| Setting | Default | |
|---|---|---|
| `FORECAST_DIR` | `./forecast-data` | where the runs are kept: allow 4 GB |
| `FORECAST_HOST`, `FORECAST_PORT` | `127.0.0.1`, `8090` | |
| `FORECAST_WORKERS` | `1` | 2 loads faster and takes two cores |
| `FORECAST_UPDATES` | `2` | how many of the two hours between whole runs get an update; `1` saves some 120 GB a month. In `app.env`: `OWN_FORECAST_UPDATES=1`, then setup.sh again |
| `FORECAST_DRIVE` | off | `1` also loads what the weather along a drive needs (below) |
| `FORECAST_YIELD_TO` | none | a shell script: while it runs, and has for more than ten seconds, nothing is loaded. setup.sh names the one that builds the app |

`GET /forecast?lat=39.74&lon=-104.99` answers with the forecast, and `run` in it says when the Blend's run began. 404: outside the 48 states. 503: no run newer than 14 hours. `GET /status` says which run is in use, how old it is, what is being loaded, and what went wrong last. Places people ask for aren't written down anywhere.

**A load** is a process of its own, never two at once. It writes to a folder that gets its name only when everything is in it, so nothing half loaded is served; when it fails, the last good run stays and the same load is tried again 15 minutes later, then after 30, 60 and 180; another one within the hour. When a build of the app cuts it off, it starts again after the build. The newest two runs are kept whole, and the first 12 hours of the older ones of 0, 6, 12 and 18 UTC for two days, because they are what is known about yesterday. A new server fetches those hours after its first run.

**The log**, in `log/` of that folder, is there to judge the server by after some weeks. Nothing in it is about who asks, or for where. It goes with the rest when setup.sh takes the server away, so copy it first.

| File | |
|---|---|
| `hours.jsonl` | each hour: the run and the update in use, how old the run is, the last trouble |
| `loads.jsonl` | each load: megabytes, seconds and the most memory it had; or that it failed or was stopped for a build |
| `said-2026-12-26.json` | once a day from 14:20 UTC on, as the app's own record does (`record/`), for the same airports: today's and seven more days' high and low (°C), strongest gust (m/s) and chance of rain |

**When NOAA is late, or a file is damaged.** A week with made-up trouble, on a fast clock and without real downloads (`proof/scripts/week.mjs.txt`):

| A day on which | oldest run in use | time without an answer (run over 14 hours old) |
|---|---|---|
| all is as usual | 5.0 h | none |
| the Blend comes 3 hours late | 7.3 h | none |
| one run never comes | 7.5 h | none |
| the HRRR is missing | 5.6 h | none |
| every load fails for 12 hours | 15.5 h | 1.5 h |
| nothing comes for 20 hours | 23.2 h | 9 h |

Without an answer from here, the page shows the Weather Service's forecast. Real loads with one bad file (`proof/scripts/faults.mjs.txt`): cut short, missing, without its end, with zeros, garbage or one wrong bit in the middle, or an index cut short. None was used, and the last good run stayed. A value within what weather can be isn't noticed. A file that comes whole the second time goes through; one that never answers is given up after about six minutes. If only the HRRR's index is damaged, the forecast is made without the HRRR.

**When something is off**, the watcher on the other server tells (`vps/trouble-tells.sh`): no data from the last 9 hours, or loads that have failed for over half an hour. Normally a run in use is at most about 6 hours old.

**What it takes**, measured on one core of a 2.1 GHz Xeon with a hard limit of 450 MB:

| | download | time | each day |
|---|---|---|---|
| a whole run of 0, 6, 12 or 18 UTC | 1.73 GB | 3.5 min | 4 |
| one of 3, 9, 15 or 21 UTC | 1.58 GB | 3.3 min | 4 |
| an update, of the hours in between | 0.51 GB | about 1 min | 16 |
| the GFS | 0.29 GB | 15 s | 4 |

Every load of 23 December 2026, with all that came over the line, was 22.6 GB: some 680 GB a month, and 45 minutes of one core. With one update instead of two it was 18.5 GB, some 560 a month; what that costs is in proof/README.md. Looking for new runs adds a few MB a day. Loading takes up to 250 MB of memory, with the process that starts the loads beside it; both together went through under a hard limit of 300 MB, in the same time. On a third of a core a whole run took 9 minutes. The answering server takes up to about 210 MB. On disk it's 0.7 to 0.85 GB for each whole run and 4 GB at most. The first start also fetches 150 MB of terrain and the first hours of older runs, another ten minutes, while it already answers.

**With `FORECAST_DRIVE=1`** four fields more are loaded for the next 48 hours: the Blend's chances of snow, freezing rain and sleet, and the HRRR's visibility. A place's forecast doesn't open them, and a load goes on without them when they're missing or damaged. On December 24, on one core:

| | download | time | memory | disk |
|---|---|---|---|---|
| a whole run | 1.71 → 1.88 GB | 196 → 221 s | no more | 752 → 875 MB |
| an update | 0.51 → 0.62 GB | 88 → 102 s | no more | 176 → 218 MB |

That is about 95 GB a month in winter with two updates between whole runs, and some 65 in summer.

An answer takes about 20 ms and is 8.6 KB; one core gives some 50 a second, four at a time, and up to 400 more wait their turn.

**Beside the app**, on two cores and 3.7 GB without a swap file, 12 requests a second to the start page, the severe weather page, `/api/health` and `/api/own-forecast`, asked from cores of their own:

| | pages: middle, slowest 5 % | our forecast through the app | longest |
|---|---|---|---|
| nothing else | 5, 9 ms | 20 to 23, 34 ms | 0.1 s |
| a load | 5, 9 ms | 20, 34 ms | 0.05 s |
| a build of the app | 5, 12 ms | 24, 41 ms | 0.8 s |
| a build, and the load it stops | 5, 11 ms | 26, 41 ms | 0.5 s |
| a build and a load that isn't stopped | 5, 11 ms | 25, 44 ms | 0.6 s |

The longest are while the app restarts into its new version, with or without a load; one request to each address failed then. Nothing ran out of memory.

## Where each value comes from

| Value | Source |
|---|---|
| Temperature, dew point | NBM; temperature with a share of the HRRR for two days, by day moved to the height of the place (`correct.ts`) |
| High, low | NBM's own and its hours', the HRRR's and the GFS's, corrected (`correct.ts`); the hours around them are bent to meet them |
| Wind, gusts (10 m) | NBM and, for two days, HRRR, corrected. The day's wind is its strongest over two minutes, so it is above that of the hours, which are on the hour |
| Wind at 80 m | NBM, for two days |
| Wind at 120 and 180 m | worked out: the power law through 10 and 80 m |
| Wind direction | NBM at 10 m for two days, used at every height; then none |
| Chance of rain | NBM; the day's by the app's own rule (`src/lib/day-chance.ts`) |
| Rain, snow, ice | NBM: by the hour for 36 hours, after that an even share of six hours |
| Weather code | worked out from NBM's chance, amounts, thunder, clouds and visibility (`codeOf` in `place.ts`) |
| Clouds | NBM |
| Visibility | NBM, for two days |
| Low, middle and high clouds, pressure at sea level | GFS |
| Pressure at the place | worked out from that at sea level, the height and the temperature |
| Humidity | worked out from temperature and dew point |
| Feels like | worked out as the National Weather Service does: wind chill and heat index |
| UV index | worked out from the sun's height, the GFS's ozone, the height and the clouds. In December it was up to 1.1 lower than Open-Meteo's at five places |
| Sunrise, sunset, day or night | worked out (`src/lib/astro/sun.ts`) |
| Now | between the hours on either side |
| Rain by the quarter hour, CAPE | none: those charts stay empty |
| Height | terrain tiles, or the ground of the Blend's grid when a tile is late |
| Time zone | [tz-lookup](https://github.com/photostructure/tz-lookup) |

## How good it is

See [proof/README.md](proof/README.md). In short, on days nothing had been fitted to: clearly nearer than Open-Meteo's best match and the National Weather Service, level with the app's mix of the best match with the National Blend, and better than it in gusts, in heat and in the mountains.

## In the app

`NEXT_PUBLIC_OWN_FORECAST_FOR` turns it on for everybody in the 48 states:

- `stand-in`: when Open-Meteo refuses or doesn't answer in time, it comes before the National Weather Service's forecast, and every page says whose it is, and from six hours on what time its data is from.
- `all`: that, and it's what "Best match" shows. Open-Meteo steps in when the run is too old, when the server fails, and after 1.2 seconds without an answer.

With either, opening the app once with `?own-forecast=on` puts "Storm Central (test)" in the list of forecast sources on that device; `=off` takes it away. `NEXT_PUBLIC_OWN_FORECAST=https://…` (without `/forecast`) is only for a build that isn't beside the server, as the phone apps are.

How old a run may be for each is in `src/lib/own-forecast.ts`.

Everything that shows a forecast has to ask the same way:

| Who | How it gets it | State |
|---|---|---|
| The pages | `loadForecast` in `src/lib/forecast-load.ts` | done |
| Android's widgets and briefing, app open | what the page loaded (`src/lib/stored-forecast.ts`) | done |
| …app closed | the background script asks as the page does (`src/native/runner/background.ts`) | done, not yet tried on a phone; only in a build that names an address (`scripts/build-native.mjs`) |
| …when neither has run for hours | `AlertsWorker.java` and `WeatherWidgetData.java` ask Open-Meteo themselves | to do before `all`: they'd say something else than the app. As a stand-in nothing changes for them |
| Alerts for the person's own rules, briefing on the page | `fetchForecast` of the alert engine, from the two above | done |

## Credit

National Blend of Models, HRRR, GFS and URMA: NOAA, public domain, from AWS Open Data. Terrain tiles: [Tilezen Joerd](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) on AWS Open Data. Time zones: tz-lookup (CC0), made from OpenStreetMap data, © OpenStreetMap contributors (ODbL).
