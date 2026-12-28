# The reader for RADAR-ONLY.md

From a day's raw radar and storm lists to one table of storms and scans, for the days of 2015 to 2022. The rule is `../tornado-proof/RADAR-ONLY.md`; nothing here reads what happened, except `stand_in.py`, and that only for `teach`.

| | |
|---|---|
| `which_days.py` | the lock: held days are refused, second ones too unless asked for, tornadoes for everything but `teach` |
| `files.py` | raw volumes of any year as one thing (whole .gz files until about 2016, bzip2 records since) |
| `get_lists.py`, `rows.py` | the radars' storm lists; every storm and even minute, with what was known then |
| `zero.py` | the melting level from the hourly model's temperatures, the same way for all years |
| `decode.ts` | the app's decoder with its newer unfolding (`unfoldSweep`, main 00ffd582), as NOAA's unfolded velocity is missing before March 31, 2020 |
| `read.py` | the reader itself; what it measures stands at its top |
| `stand_in.py` | a throwaway first step for the trial, so that about the right storms are looked at |

Folders `tornado-volume`, `tornado-scans`, `tornado-moves`, `tornado-ahead`, `tornado-warned`, `tornado-so-far` are copies of those branches, unchanged: their measuring code is used as it is.

Build the decoder on a checkout of main: `esbuild tools/radar-only/decode.ts --bundle --platform=node --format=cjs --alias:@=<main>/src --outfile=decode-one.cjs`
