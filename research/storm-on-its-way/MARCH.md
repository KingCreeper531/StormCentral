# The count of March 2027, for whoever does it

**When:** from March 17, 2027 on (the days end on March 15). **What:** two counts on the same new days, opened once, pushed as they come out.

1. **The rule for the cold** (RESULT.md, "A rule for the cold", with its bounds).
2. **Silent first, then a ring** (PLAN.md, last part, with its bounds: 10, 15, and half of the rings 10 minutes ahead).

If a bound is missed, the app stays as it is: below 50 °F every notification comes. Fewer than 50 real ones below 50 °F: can't be judged, says so.

## What has to be written first, and pushed before any day is loaded

The programs were made for 2021, 2022 and 2026. None of this is done yet, and nothing of it has been tried:

- `get.py`, `days`: a third half `march`: every day of December 29, 2026 to March 15, 2027 (seed 20270316), one block of two hours a day drawn as there (`r.integers(2, 88) * 15` minutes after midnight UTC). The named storms of that winter are `named`, with blocks at 06 and 18 UTC; which days those are is written down before loading.
- `get.py`, `hrrr`, what was missed the last time: blocks that begin at half past need the temperature of one hour more. `temps.py` shows it. After loading, no case may lack its temperature.
- `../storm-over-you/get.py` and `judge.py`: warnings of 2026 (its file ended on December 23) and 2027.
- `judge.py`: the new rule as a limit: flash within 50 miles of the place in the last 30 minutes, thunder at an airport within 50 miles in the last 30 minutes, only below 50 °F. The lightning files begin 20 minutes before the block, so they have to begin 35 before; the airports are asked for 10 miles around the places, so 50 for this.
- `later.py`: the half `march` in place of `learn` and `test`.
- The satellites: goes19 and goes18, if they are still the ones in use.
- Tests on made-up data for each, as in `test_judge.py` and `test_later.py`.

## The order

`F` is an empty folder for this count, `G` another for the shared data (`airports.csv` and `moments.json` from here go into it; the places come from the Census Bureau's `cenbg.txt`, as `../storm-over-you/get.py` loads it). Raw data stays out of the repository.

```
# the app's code, with esbuild, from a checkout of the app; tsconfig maps @/* to its src
esbuild way.ts   --bundle --platform=node --format=esm --tsconfig=tsconfig.json --outfile=way.mjs
esbuild later.ts --bundle --platform=node --format=esm --tsconfig=tsconfig.json --outfile=later.mjs

python3 get.py F G days
python3 get.py F G iem              # Iowa State: one at a time, with pauses; on 429 wait
python3 way.py F G way.mjs march    # what the app would have said
python3 get.py F G airports march
python3 get.py F G glm              # Amazon, 4 at a time; about 2 blocks a minute
python3 get.py F G hrrr
python3 judge.py F G cases march
python3 judge.py F G march "<page's limit>" "<the new rule>" > march.txt      # once
python3 later.py F G later.mjs > later-march.txt                              # once
```

`way.ts` runs the app's own code of that day. The marks `quiet` and `echo` come from the server and aren't in it, so it says every notification as before: that's meant.

The blocks used so far are in `blocks.json`.
