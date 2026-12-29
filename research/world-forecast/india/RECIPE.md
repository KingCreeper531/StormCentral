# India and its neighbours: the recipe, fixed before December was opened

29 December 2026. Chosen on days up to 27 November 2026 only. No forecast for a day of December has been loaded or held against a measurement for this region when this is committed. The rule is `../RULE.md`.

**What it has to beat is shown.** Open-Meteo's program (`ForecastapiController.swift`, read today) gives ECMWF's 9 km model the first place in "remaining parts of the world", and one live answer for Delhi today was the same as that model in all hours for temperature, rain and wind. A second call was cut off on the way, so no more were made.

**Models:** ECMWF 9 km, ECMWF's AI model (AIFS), GFS 13 km, ICON global. Runs of 00 UTC. Each moved to the station's height, 0.65 °C per 100 m.

**Correction,** for each model, day ahead, and for highs and lows:
1. For each learning station the mean of the model's past errors, a day ago counting most and fading over 20 days, pulled to zero by 4 days. Only days that were over before the run began.
2. For a place: the mean of all learning stations, and on top what the stations near it differ from that mean: weight exp(-(km/300)²) · exp(-(height difference/200 m)²), pulled to zero by 1.

**Mix:** the corrected models, each weighted by one over its fading squared error at the learning stations.

**Wind and rain stay as best match has them.** So points 3 and 4 of the rule are met by not touching them, not by being better.

These are Europe's settings, not tuned for India. Others were tried on the learning stations (`in/choose.py`): 10 to 40 days, 150 to 800 km, and so on moved the gain by less than 2 points. Fewer models were worse; without the correction of the region's mean, highs gained 30 instead of 34 %.

**Stations:** all 87 good ones. The 20 kept-away ones were fixed with the draw (`../stations.csv`, India's region, every second); the other 67 are learned from.

**A dry run of the count on open days** (25 October to 27 November), kept-away stations: highs days 1 to 5 smaller by 22 % (18 to 27), lows by 9 % (6 to 13). 18 of 20 stations better for highs, 14 for lows. Worst: Surat's lows, 41 % worse, Amritsar's 30 %. These days helped choosing, so this is no proof.

**The count, once:**

```
python in/fetch.py 2026-11-27 2026-12-19
python in/daily.py 2026-09-27 2026-12-19 2026-12-20 in/december.npz
python in/trial.py in/december.npz 2026-12-01 2026-12-20
```
