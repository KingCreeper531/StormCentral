# The numbers for rain chance and for US highs and lows on the Discoveries page, counted again

`python3 discoveries/count.py` prints `result.txt` from `given/`, `app/` and `stations.csv` of this branch and `measured.csv` here. It needs nothing but Python 3.9 or newer. Counted on December 24, 2026, after the page was written, so this is a second count and not the first one's script.

- 31 issue times (`proof_2_final_code` in `days.csv`, December 12, 2025 to December 7, 2026) that weren't used for fitting. Contiguous US, airports with a report.
- `measured.csv`: high and low (°F) and rain (inches) of the place's own day, from the airports' reports as kept by the Iowa Environmental Mesonet (`getobs.py`, `truth.py`; `obs.py` wrote the file from what those made).
- "30%" is 25 to 34%, rain is 0.01 inch or more. Ranges: 95%, by drawing whole issue times again 10,000 times.

| | On the page | Here |
|---|---|---|
| Tomorrow, wettest hour 30% | 63 of 100 (57 to 68), 322 times | 62.7 (56 to 68), 322 times |
| Tomorrow, from all hours 30% | 30 (24 to 36) | 30.0 (24 to 36), 260 times |
| Day after, wettest hour 30% | 47 (42 to 52) | 46.9 (42 to 52), 324 times |
| Day after, from all hours 30% | 35 (29 to 41) | 34.8 (29 to 40), 316 times |
| Tomorrow's high: best match, Blend, mix | 2.7, 2.6, 2.1 °F | 2.74, 2.63, 2.14 |
| Tomorrow's low: best match, Blend, corrected | 3.3, 2.8, 2.5 °F | 3.34, 2.82, 2.46 |
| High closer than the Blend by | 0.5 (0.4 to 0.6) | 0.48 (0.37 to 0.59) |
| Low closer than the Blend by | 0.4 (0.3 to 0.5) | 0.36 (0.25 to 0.47) |

**Which hours are a day's.** An hour's chance stands at its end. The page counted the chances standing at midnight to 11 PM, as Open-Meteo's daily figure and apps that show it do; so its first one is the last hour of the day before. With the day's own hours (1 AM to midnight) the wettest hour's 30% meant 61.3 of 100 (55 to 67) tomorrow and 45.4 (40 to 51) the day after. The app's own figure, from all hours, isn't touched by this.

169 airports have a case here; the page says 168.
