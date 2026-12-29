# India and its neighbours: the small trial, opened once

29 December 2026. Days 1 to 20 December 2026, 20 stations whose own measurements were never used. The recipe was committed before (`RECIPE.md`, commit c0201fb89). **All points of the rule are met. It is still not proven:** 20 days are few, and the final word falls on days that haven't happened yet.

| | Best match, average error | Ours | Smaller by (95 % range) |
|---|---|---|---|
| Highs, day 1 | 1.37 °C | 1.12 °C | 18 % (9 to 27) |
| day 3 | 1.39 | 1.20 | 14 % (5 to 22) |
| day 5 | 1.44 | 1.29 | 11 % (2 to 19) |
| day 7 | 1.95 | 1.44 | 26 % (15 to 35) |
| Lows, day 1 | 1.54 | 1.37 | 11 % (8 to 15) |
| day 3 | 1.67 | 1.42 | 15 % (11 to 19) |
| day 5 | 1.75 | 1.49 | 14 % (9 to 20) |
| day 7 | 1.78 | 1.60 | 10 % (2 to 18) |

Days 1 to 5 together: highs 14 % (5 to 22), lows 14 % (10 to 18). The rule asks for 5. In India alone, 16 stations: 17 and 12 %.

**In plain numbers,** days 1 to 3: the high is within 1 °C in 52 of 100 cases instead of 46, the low in 49 instead of 38. A high off by more than 3 °C comes in 5 of 100 instead of 9, a low in 9 instead of 12.

**It doesn't help everywhere.** Highs were better at 15 of 20 stations, lows at 16. Worst: highs in Bhopal, 53 % larger errors, Surat 12 %; lows at Mumbai's airport 36 % larger, Surat 22 %. Coast cities whose neighbors for learning lie inland are the weak point: Mumbai's next learning station is 363 km away.

**What does it** (looked at afterwards, highs and lows, days 1 to 5): a plain mean of the four models 4 and 2 %, the 9 km model corrected alone 8 and 7 %, both together 14 and 14 %.

**Checked:** the count was done again from newly loaded station files, with the same result to the last digit.

## Not shown

- Homes. Every check is at an airport or a weather station. Airports are open ground; a part of "highs too cool" may belong to them.
- Rain and wind: unchanged, so neither better nor worse.
- The monsoon, the hot months, mountains (highest kept-away station: see `in/places.json`), Pakistan (no good station) and Nepal, Sri Lanka and Bangladesh each on its own.
- Best match with its fresher runs during the day. Both sides here have the 00 UTC run only.

## The final word

Days forecast 11 January to 7 February 2027, counted once, on 10 February or later, with exactly the files of this folder at the commit that added this one:

```
python in/fetch.py   2026-11-15 2027-02-06
python in/reports.py 2026-11-13 2026 2027
python in/daily.py   2026-11-15 2027-02-06 2027-02-07 in/final.npz
python in/trial.py   in/final.npz 2027-01-11 2027-02-07
```

Needed: Python with numpy, scipy, pandas, pyarrow, requests, s3fs, omfiles. The stored runs are kept for about 95 days, so not after 17 February. "WON" at the end, and it may become the default in these countries; "NOT WON", and best match stays. Whatever it says is reported.

**How it is run:** `../second/setup.sh` makes this count together with the second recipe's, without reading wind, which it never used, and within the limit of requests a day (`../CALLS.md`). The count itself, its stations, days and recipe are unchanged.
