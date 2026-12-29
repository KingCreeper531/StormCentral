# Archived forecasts used to check the best match for the contiguous US

Data only; never to be merged. Apart from the folders named here, no observations and no scores are included.

- `bitter-cold/`: today's high and low, measured and forecast, on every bitterly cold day.
- `snow/`: snow amounts for tomorrow and the day after, scores and scripts.
- `thermometer/`: a study on correcting the temperature now with nearby airports, with its results.
- `days.csv`: every issue time, what it was used for, and the model runs taken for it. The runs are those that were out at that time.
  The first 16 hours of temperature and wind come from the newer HRRR run in `hrrr_run_first_hours`, the later ones and all gusts from `hrrr_run`.
- `discoveries/`: the rain chance, highs and lows of the Discoveries page, counted again, with what was measured.
- `stations.csv`: the 177 airports. `row` is the position in every list below.
- `given/<issue time>.json.gz`: what the app's code was given. `base` is the time of the first hour and `now` the issue time (epoch seconds). `s` has one entry for each airport: `mid` local midnights from today on; hourly from `base`, `t`/`w`/`g` the best match (HRRR, then GFS), `nt`/`nw`/`ng` the National Blend: temperature in °C, wind and gust in m/s; `p` the hourly chance of rain in % from the National Blend.
- `app/<issue time>.json.gz`: what `src/lib/us-mix.ts` made of it, same order: `hi`, `lo` (°C), `wx`, `gx` (m/s) and `p` (%) by day from today on, `t` and `w` hourly from `base`, `now` the temperature now as `[best match, mixed]`. Today isn't mixed here, because the runs start after its first hours.

Temperatures are moved from the model's height to the airport's with 0.65 °C per 100 m. Hours between a model's steps come from a cubic curve.

Source: NOAA's HRRR, GFS and National Blend of Models on AWS Open Data (public domain).

**Versions of the National Blend.** NOAA replaced version 4.1, in use since January 17, 2023, with 4.2 on May 15, 2024 (its archived files change on that day), and went to 5.0 in early May 2026. So tests on days before May 15, 2024 are on an older Blend than any day here. Since 5.0 the mix still misses by less than the best match: tomorrow and the day after, highs by 0.68 °F (0.60 to 0.78) and lows by 0.72 (0.64 to 0.80) on 37 days, before it by 0.92 and 1.05 on 86.

**"RRFS" and "best match".** `forecast-list/`, `canada-mix/` and the counts of late 2026 took the best match to be NOAA's RRFS and then its GFS, from Open-Meteo's archived runs, as its documentation says since November 2026. Asked live on December 29, 2026, best match still gave the HRRR and then the GFS. Those counts are right for the RRFS, but they aren't what people got from "best match".
