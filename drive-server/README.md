# The weather along a drive

A small server beside the app: from, to and when in, the way and what's likely on it out. What was measured before it was built is in `drive-weather/README.md` on the branch of that name. How it's put together: ARCHITECTURE.md, "The weather along a drive".

It's off. It needs our own forecast (`forecast-server/`) with `FORECAST_DRIVE=1`, and a file of roads.

## Run it

Beside the app, on its server: `NEXT_PUBLIC_DRIVES=on` in `/etc/stormcentral/app.env`, next to the line for our own forecast, and `vps/setup.sh` again. The roads have to be there first: the workflow "Drive roads" makes them.

By hand:

```sh
npx esbuild drive-server/serve.ts --bundle --platform=node --format=esm --target=node22 --outfile=drive.mjs
FORECAST_DIR=/var/lib/own-forecast DRIVE_ROADS=roads.bin node drive.mjs
```

| Setting | Default | |
|---|---|---|
| `FORECAST_DIR` | `./forecast-data` | the forecast's folder; only read |
| `DRIVE_ROADS` | `./roads.bin` | from `scripts/drive-roads` |
| `DRIVE_HOST`, `DRIVE_PORT` | `127.0.0.1`, `8091` | |

`POST /drive` with `{ "from": { "lat", "lon" }, "to": { "lat", "lon" }, "leave": <ms> }` answers as `src/lib/drive/answer.ts` says. 404: no way. 422: outside of the 48 states, or more than 16 hours. 503: 40 are waiting. `GET /status` says which roads and runs are in use.

## The roads

`scripts/drive-roads`: `build.py` reads Overture's newest release from AWS (some 10 GB, about 6 minutes on 4 cores), `pack.mjs` writes the file, `check.ts` tries it: its size, 30 trips with a published driving time, and that every road on the list of winter closures is found. © OpenStreetMap contributors, Overture Maps Foundation; the file is under the ODbL, as they are.
