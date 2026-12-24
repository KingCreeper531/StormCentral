# A hidden live run for path 1

An experiment, not a warning. **It isn't switched on**, and it refuses to start on a day that nobody has released (`from` in `config.json`): all days from 2026 on are closed until the keeper of the proof rules on them.

One process follows the weather as it comes. For every storm it writes what path 1 would say, with the time, into a sealed book. Nobody reads the marks before the keeper counts them, months later, against NOAA's Storm Events.

## What is what
| File | What it does |
|---|---|
| `window.py` | Path 1's own code on the last hours: only what is known at this minute |
| `feeds.py` | Where the files come from: `Live` from the live stores, `Replay` from the archives by their upload times |
| `loop.py` | The loop itself, for both |
| `marks.py` | The book. Each line is sealed with the one before, so one published seal fixes everything up to it |
| `same.py` | Check: the moving window against path 1's whole-day tables |
| `compare.py` | Check: a replay against path 1's published rows |
| `test_live.py` | Tests of the book, of the lock on closed days, and of the live feed on made-up stores |

The learned files aren't in here. `config.json` names them with their SHA-256; the loop stops if one differs.

## The smallest run that still counts as proof
1. **Frozen first:** the learned files, `config.json` with the level, and the commit of this folder, before the first day.
2. **Path 1 alone,** the two lowest tilts, one process.
3. **The seal goes out every hour:** only the last seal and the number of lines, to a public place that keeps its own time of receipt. Never a mark.
4. **ProbTor isn't written down:** it can be counted later from NOAA's archive, which keeps the upload times, for the same minutes.
5. **Gaps stay in the book.** Every file leaves a line, also without a storm. Time without lines counts as time without marks.
6. **The keeper alone counts,** once, on a date fixed beforehand. No builder looks at the marks before.

## Not known yet
- How late Iowa State's storm lists come in real life. Tests assume 7.5 minutes; live, a list counts from when it was read.
- The live stores haven't been tried on real weather, because every day they hold is closed.
