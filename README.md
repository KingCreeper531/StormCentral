# Forecasts of many models at 352 stations, kept so that nobody has to ask for them again

Data only, for research; the app doesn't use it. Read from Open-Meteo's open archive on Amazon (`s3://openmeteo/data_run`, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), [Open-Meteo.com](https://open-meteo.com)), not from its service. Models by ECMWF, NOAA, DWD, Environment Canada,
Met Office (CC BY-SA 4.0), Météo-France, JMA and CMA. Reports: NOAA's GHCN-Daily.

| Folder | Places | Days (runs of 00 UTC) |
|---|---|---|
| `world/` | 242: 120 airports in the US, 30 stations all over Canada, 92 elsewhere | every 3rd from Sep 27 to Dec 23, 2026 (30) |
| `canada-cities/` | 39 stations in 20 big Canadian cities | the same 30 |
| `canada-towns/` | 71 stations in 36 other towns | every 3rd from Sep 28 to Dec 21, 2026 (29); only ECMWF 9 km, GFS, Blend, RRFS |
| `spring-summer/` | those 110 in Canada | every 5th from Mar 2 to Aug 29, 2026 (37); from NOAA's files: Blend of 01 UTC (`nbm` temperature, `nbma` 6-hour rain), HRRR of 00, GFS of 18 UTC the day before |

- **`MODEL_DATE.npz`** holds the forecast itself: `t` (2 m temperature, °C), `p` (precipitation of the step that ends there, mm), `u` and `v` or `s` (10 m wind, m/s), each place x step; `h`: hours after 00 UTC. `p` has no hour 0, so it goes with `h[1:]`; the Blend's goes with hours 1 to 36, then 42 to 264 by 6.
  `none`: the archive has no such run. Temperatures are the square's own, not yet moved to the place's height.
- **`pick.npz`**: the places (`ids`, `la`, `lo`, `el`) in the order of the rows, and for each model which square Open-Meteo takes (`_i`), its height (`_h`) and how far off it is in km (`_d`; over 40: outside the model's map, no values).
- **`table.npz`**: worked out from them, day x place x days ahead (1, 2, 3, 5, 7) x (high °F, low °F, rain mm, mean wind mph), and `obs` the same from the reports.
- **`reports.json.gz`**: for each station its name, position, height, region and daily TMAX, TMIN (°C), PRCP (mm), AWND (m/s, US only).

What was counted with them, the scripts, and the rule and result for Canada are on the branch `forecast-proof-data`: `forecast-list/` and `canada-mix/`.
