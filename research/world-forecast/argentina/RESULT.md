# Argentina with southern Brazil: the small trial, opened once

29 December 2026. Days 1 to 20 December 2026, 20 stations (13 in Argentina, 7 in Brazil) whose own measurements were never used. Recipe and safeguard were committed before (`RECIPE.md`, commit fc1a66acc). **All points of the rule are met. The final word falls on 11 January to 7 February.**

With the safeguard, which is the version that decides:

| | Best match, average error | Ours | Smaller by (95 % range) |
|---|---|---|---|
| Highs, day 1 | 1.54 °C | 1.17 °C | 24 % (20 to 29) |
| day 3 | 1.74 | 1.27 | 27 % (25 to 30) |
| day 5 | 2.11 | 1.63 | 23 % (19 to 27) |
| day 7 | 2.70 | 2.25 | 16 % (8 to 25) |
| Lows, day 1 | 1.49 | 1.28 | 14 % (12 to 16) |
| day 3 | 1.57 | 1.35 | 14 % (11 to 17) |
| day 5 | 1.76 | 1.55 | 12 % (10 to 15) |
| day 7 | 2.20 | 1.92 | 12 % (9 to 17) |

Days 1 to 5 together: highs 25 % (23 to 28), lows 14 % (12 to 16). Better at 20 of 20 stations for highs, at 18 for lows.

**The safeguard did what it is for, by the measure set before, but on tiny numbers:** no station result of 40 is worse by more than 5 %; without it 2 were (lows in Mar del Plata 7 %, in Porto Alegre 5 %). Its price: lows days 1 to 5 gain 14 instead of 17 %. Two results fewer can be chance. It hasn't been shown that it would have helped Mumbai or Bhopal; India's stations weren't used again, as the rule says.

**Not shown:** homes; rain and wind (unchanged); the southern winter; the Andes above 2,500 m; Uruguay and Paraguay on their own (their stations were only learned from); best match with its fresher runs.

## The final word

Once, on 10 February 2027 or later and before 17 February, with this folder as it is at the commit that added this file, in it (`safe.py` needs `static/ecmwf_aifs025_single.om`: `https://openmeteo.s3.amazonaws.com/data/ecmwf_aifs025_single/static/HSURF.om`):

```
python ar/fetch.py   2026-11-15 2027-02-06
python ar/reports.py 2026-11-13 2026 2027
python ar/daily.py   2026-11-15 2027-02-06 2027-02-07 ar/final.npz
python ar/trial.py   ar/final.npz 2027-01-11 2027-02-07
```

The part "with the safeguard" decides.

**How it is run:** `../second/setup.sh` makes this count together with the second recipe's, without reading wind, which it never used, and within the limit of requests a day (`../CALLS.md`). The count itself, its stations, days and recipe are unchanged.
