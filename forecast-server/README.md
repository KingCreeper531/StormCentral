# Storm Central's own US forecast

A small server that makes a forecast for any place in the 48 contiguous states from NOAA's free files. Every three hours it loads a run of the National Blend of Models (NBM), with the HRRR and the GFS beside it, and every hour in between the first 36 hours of the newest one; it takes out what they are known to be off by, and answers one place at a time in the shape every page of the app already reads (`Forecast` in `src/lib/api/forecast-shape.ts`).

It is off in the app: only a build that names its address knows it, and there only a device that turns it on (below).

## Run it

Node 22.15 or newer; no packages at run time.

```sh
npx esbuild forecast-server/serve.ts --bundle --platform=node --format=esm --target=node22 --outfile=serve.mjs
FORECAST_DIR=/var/lib/own-forecast node serve.mjs
```

| Setting | Default | |
|---|---|---|
| `FORECAST_DIR` | `./forecast-data` | where the runs are kept: allow 4 GB |
| `FORECAST_HOST`, `FORECAST_PORT` | `127.0.0.1`, `8090` | put a web server with HTTPS in front |
| `FORECAST_WORKERS` | `1` | 2 loads faster and takes two cores |

`GET /forecast?lat=39.74&lon=-104.99` answers with the forecast, and `run` in it says when the Blend's run began. 404: outside the 48 states. 503: no run newer than 14 hours. `GET /status` says which run is in use, how old it is, and what went wrong last. Places people ask for aren't written down anywhere.

**A run** is looked for every five minutes. The loader is a process of its own at the lowest priority, never two at once. It writes to a folder that gets its name only when everything is in it, so nothing half loaded is served; when it fails, the last good run stays and the next try is 15 minutes later. The newest two runs are kept whole, and the first 12 hours of the older ones of 0, 6, 12 and 18 UTC for two days, because they are what is known about yesterday. A new server fetches those hours after its first run.

**What it takes**, measured on one core of a 2.1 GHz Xeon with a hard limit of 450 MB:

| | download | time | each day |
|---|---|---|---|
| a whole run of 0, 6, 12 or 18 UTC | 2.1 GB | 3.5 min | 4 |
| one of 3, 9, 15 or 21 UTC | 1.9 GB | 3.5 min | 4 |
| an update in between | 0.8 GB | 80 s | 16 |
| the GFS | about 0.25 GB | 15 s | 4 |

That is about 30 GB a day (900 GB a month) and 50 minutes of one core. Loading takes up to 220 MB of memory and the server about as much. On disk it's 0.85 GB for each whole run, 2.5 GB in all and 4 GB at most. The first start also fetches 150 MB of terrain and the first hours of older runs, another ten minutes, while it already answers.

An answer takes about 20 ms and is 8.6 KB; one core gives some 50 a second, four at a time, and up to 400 more wait their turn.

## Where each value comes from

| Value | Source |
|---|---|
| Temperature, dew point | NBM; temperature with a share of the HRRR for two days, by day moved to the height of the place (`correct.ts`) |
| High, low | NBM's own and its hours', the HRRR's and the GFS's, corrected (`correct.ts`); the hours around them are bent to meet them |
| Wind, gusts (10 m) | NBM and, for two days, HRRR, corrected. The day's wind is its strongest over two minutes, so it is above that of the hours, which are on the hour |
| Wind at 80 m | NBM |
| Wind at 120 and 180 m | worked out: the power law through 10 and 80 m |
| Wind direction | NBM at 10 m, used at every height |
| Chance of rain | NBM; the day's by the app's own rule (`src/lib/day-chance.ts`) |
| Rain, snow, ice | NBM: by the hour for 36 hours, after that an even share of six hours |
| Weather code | worked out from NBM's chance, amounts, thunder, clouds and visibility (`codeOf` in `place.ts`) |
| Clouds, CAPE | NBM |
| Visibility | NBM, for three days |
| Low, middle and high clouds, pressure at sea level | GFS |
| Pressure at the place | worked out from that at sea level, the height and the temperature |
| Humidity | worked out from temperature and dew point |
| Feels like | worked out as the National Weather Service does: wind chill and heat index |
| UV index | worked out from the sun's height, the GFS's ozone, the height and the clouds. In December it was up to 1.1 lower than Open-Meteo's at five places |
| Sunrise, sunset, day or night | worked out (`src/lib/astro/sun.ts`) |
| Now | between the hours on either side |
| Rain by the quarter hour | none: those charts stay empty |
| Height | terrain tiles, or the ground of the Blend's grid when a tile is late |
| Time zone | [tz-lookup](https://github.com/photostructure/tz-lookup) |

## How good it is

See [proof/README.md](proof/README.md). In short, on days nothing had been fitted to: clearly nearer than Open-Meteo's best match and the National Weather Service, level with the app's mix of the best match with the National Blend, and better than it in gusts, in heat and in the mountains.

## In the app

A build needs `NEXT_PUBLIC_OWN_FORECAST=https://…` (the address, without `/forecast`). Opening the app once with `?own-forecast=on` then puts "Storm Central (test)" in the list of forecast sources on that device; `=off` takes it away. `NEXT_PUBLIC_OWN_FORECAST_FOR` gives it to everybody in the 48 states:

- `stand-in`: when Open-Meteo refuses or doesn't answer in time, it comes before the National Weather Service's forecast, and the page says whose it is.
- `all`: that, and it's what "Best match" shows. Open-Meteo steps in when the run is too old, when the server fails, and after 1.2 seconds without an answer.

How old a run may be for each is in `src/lib/own-forecast.ts`.

Everything that shows a forecast has to ask the same way:

| Who | How it gets it | State |
|---|---|---|
| The pages | `loadForecast` in `src/lib/forecast-load.ts` | done |
| Android's widgets and briefing, app open | what the page loaded (`src/lib/stored-forecast.ts`) | done |
| …app closed | the background script asks as the page does (`src/native/runner/background.ts`) | done, not yet tried on a phone; `scripts/build-native.mjs` puts the address in |
| …when neither has run for hours | `AlertsWorker.java` and `WeatherWidgetData.java` ask Open-Meteo themselves | to do before it's everybody's: they'd say something else than the app |
| Alerts for the person's own rules, briefing on the page | `fetchForecast` of the alert engine, from the two above | done |
| The live stream's picture | the page itself, from the same build | done with `all` |
| The live stream's chat | `stream/chat.ts` | done; its service needs both settings |

## Credit

National Blend of Models, HRRR, GFS and URMA: NOAA, public domain, from AWS Open Data. Terrain tiles: [Tilezen Joerd](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) on AWS Open Data. Time zones: tz-lookup (CC0), made from OpenStreetMap data, © OpenStreetMap contributors (ODbL).
