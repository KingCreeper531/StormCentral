# Does the National Water Model say which creeks will rise?

**No, not well enough to draw them.** A creek it named was no more likely to rise than any other creek in the same warning.
December 28, 2026.

**The question:** inside an open flash flood warning, could the map light up the creeks NOAA's National Water Model expects to
rise? How often do those it names rise, and how many that rise does it miss?

**The test:** for each day and weather office from November 29 to December 26, 2026 the flash flood warning with the most river
gauges inside, the 36 largest. 35 warnings with 354 gauges could be used (left out: tidal gauges, lakes, gauges without readings
or without a reach in the model). The forecast is the newest short-range run that was out at the moment of the warning, for the
next 12 hours, at the gauge's own reach. "Rose" is at least 2 feet within 12 hours: 191 did, and 51 went over their flood stage.
The marks to pass were written down before any reading was looked at (PASSMARK.md). Two rules, as NOAA publishes them:

| | mark | high water | rapid onset |
|---|---|---|---|
| Of the creeks named, rose | 70% | 72 of 133 (54%) | 16 of 33 (48%) |
| All gauged creeks in the same warnings | at least 15 points less | 54% | 54% |
| Of those that rose, named | 50% | 72 of 191 (38%) | 16 of 191 (8%) |
| Of those that went over flood stage, named | 2 of 3 | 35 of 51 (69%) | 8 of 51 (16%) |

- With whole warnings drawn anew, 95% ranges for "high water": 42 to 65% rose, 21 to 55% were found.
- Of 49 that rose 6 feet or more, it named 10. Cottonwood Creek in Oklahoma rose 15 feet at a fifth of the model's threshold.
- When "rapid onset" named one, the start was off by 0.8 hours in the middle (24 cases).
- **Not a mistake in the matching:** the model's first hour agrees best with the reading of that very hour, typically within 13%.
- Looked at afterwards, so worth less: "rose" as 1, 3 or 4 feet, a lower threshold, or simply twice the flow never got the share of
  named creeks that rose more than 4 points above all creeks.

**What it leaves out:** summer. This is one late autumn month of long rains, without the cloudbursts that make most flash floods.
Creeks without a gauge: the model is corrected with readings at many gauges, so there it should be worse. Forecasts made later
during a warning. Only the lower 48 states.

**Ask it again** in August: NOAA keeps gauge readings for 30 days, so not later than a few weeks after the floods.

```
pip install h5py numpy
python 1-warnings.py FOLDER 2027-08-01 2027-08-28   # then 2-readings.py, 3-forecasts.py and 4-judge.py, each with FOLDER
```
