# Which forecast models belong in the list (written Dec 29, 2026, 00:20 UTC, before any score)
Data: Open-Meteo's archive on AWS (openmeteo/data_run), the 00 UTC run of every model on the same days: every 3rd day from Sep 27 to Dec 24, 2026 (so 30 days). Fall and early winter only: summer isn't in it.
Truth: NOAA's GHCN-daily (TMAX, TMIN, PRCP, AWND) at airports; US all regions, plus Canada, Europe, East Asia, Australia, Mexico where stations report.
Forecast as the app would show it: the square chosen as Open-Meteo does (nearest; if sea or >100 m off in height, of the 3x3 the one nearest in height), 0.65 C per 100 m, 3- and 6-hourly steps joined by a smooth curve, high/low over the local day.
Day 1 = the local day the run's date names (hours ~5-29 in the US), day 3, day 5.
Scores: mean miss of high, low, average wind; rain yes/no: share of days right with 0.01 in (0.25 mm) for both, and Heidke skill. 90 % ranges over days (blocks: a day each, they're 3 days apart). Pairs: only where all compared models have a number.
Drop: never best (or within the range of the best) in any region at any day ahead, or lacks humidity/gusts for a list for everybody. Nearly the same = errors correlate > 0.9 and the same scores: keep the better.
