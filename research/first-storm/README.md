# First storm of the day
Does yesterday's rain decide where the first storm forms? `KNOWN.md` (what others found), `PLAN.md` (the rules), **`RESULT.md` (the answer)**, `days.csv` (open and closed days).

Run again: `pip install numpy scipy requests imagecodecs eccodes eccodeslib scikit-learn`, set `FS_RAW` to a folder, then in `scripts/`:
`fetch.py $FS_RAW/rain rain`, `fetch.py $FS_RAW/open open`, `fronts.py $FS_RAW/fronts.json`, `static.py`, `prepare.py`, `simulate.py nothing 8 2`, `events.py open`, `features.py open`, `analyze.py open`, `afterwards.py`, `world.py`, `soil.py`, `power.py 1.25 36 200`. The closed days are locked, see the end of `RESULT.md`.
