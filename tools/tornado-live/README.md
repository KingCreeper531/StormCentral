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
| `again.py` | Check: a start in the middle of the day against a run that went on |
| `test_live.py` | Tests of the book, of the lock on closed days, and of the live feed on made-up stores |

The learned files aren't in here. `config.json` names them with their SHA-256; the loop stops if one differs.

## The smallest run that still counts as proof
1. **Frozen first:** the learned files, `config.json` with the level, and the commit of this folder, before the first day.
2. **Path 1 alone,** the two lowest tilts, one process.
3. **The seal goes out every hour:** only the last seal and the number of lines, to a public place that keeps its own time of receipt. Never a mark.
4. **ProbTor isn't written down:** it can be counted later from NOAA's archive, which keeps the upload times, for the same minutes.
5. **Gaps stay in the book.** Every file leaves a line, also without a storm. Time without lines counts as time without marks.
6. **The keeper alone counts,** once, on a date fixed beforehand. No builder looks at the marks before.

## What it takes
Measured on replays with stand-in models (the network's real shape with random numbers, so the time and the memory count, the marks don't), one process with one thread of arithmetic, on this machine:

| | 2025-04-02, 20:30 to 23 UTC, the biggest of the 420 days | 2023-12-23, 19:30 to 3 UTC, a quiet day |
|---|---|---|
| Scans looked at, storms in them | 328, 852 | 191, 339 |
| Broken scans | 0 | 0 |
| Seconds for each ProbSevere file (one every 2 minutes), fetching included | 8.5, at most 17.3 | 1.5, at most 7.7 |
| Peak memory, loop and decoder | 654 + 494 MB | 562 + 341 MB |
| Over the line | 1.95 GB in 2.5 hours | 1.17 GB in 7.5 hours |

So one core is enough, and about 1.2 GB of memory at the very most. The lists of files that a live run asks for aren't in there. The first 5.6 MB of every scan are read; stopping when both tilts are there would save part of that.

**The window against the whole-day tables** (`same.py`): the same rows on all three days. 2023-12-23: no difference. 2023-01-22: 4 of 1,557 rows differ in one column. 2025-04-02: up to 60 of about 4,000 in a few columns; that check pairs some storms twice, so part of it may not be real.

## When it stops or falls behind
- **Started again in the middle of a storm day** (measured, `COLD=1` and `again.py`, stand-in models, 2025-04-02 from 22 UTC, the busiest hours): it reads the last two hours once more, which took 72 seconds, and goes on. From the first file the storms, the first chance and the network's newest word were the same as in a run that hadn't stopped (1,629 rows). The second chance, which also looks at the network's last half hour, was the same for 86 of 100 rows in the first 5 minutes, 92 after 10 to 20 minutes, all after 30. No line is made up for the time it was off: that stays a gap in the book, and the start is written down.
- **Falling behind** (built so, not measured): the storms go first. After every file it looks at scans for at most 45 seconds, then the next file has its turn; a scan older than 15 minutes is left out. If several files wait, only the newest one gets lines.
- **A failure of a source** is written into the book, and the loop tries again. Nothing starts it again yet after a crash of the machine; that belongs to the server it will run on.

**The seal** goes to a public branch of its own, `tornado-live-seals`: one line an hour, the last seal and the number of lines, nothing else. Not built before there is a server.

**Disk:** the book grew by 0.2 MB in the biggest hour. Nothing else is kept.

## Not known yet
- Whether a replay gives path 1's own chances: that needs its learned files (`compare.py`).
- How late Iowa State's storm lists come in real life. Tests assume 7.5 minutes; live, a list counts from when it was read.
- The live stores haven't been tried on real weather, because every day they hold is closed.
