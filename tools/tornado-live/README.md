# A hidden live run for path 1

An experiment, not a warning. **It isn't switched on**, and it refuses to start before the first day in `registration.json`, or with any other version than the one named there. The keeper of the proof gives that day (`../tornado-proof/LIVE.md`), and nothing runs without the owner's yes.

One process follows the weather as it comes. After every ProbSevere file it writes down what path 1 says about every storm, as one file, chained to the one before. Nobody compares them with tornadoes before the keeper counts them, months later, against NOAA's Storm Events.

**This branch** is the runner for the frozen version 1 (`../tornado-ai/both-places`, idea 6). It was built on the loop of the branch tornado-together. How to start it: **`START.md`**. The sections from "Against the keeper's rules" on are that branch's own notes about its loop before the changes here.

## What is new here
- **Marks when made** (`made.py`): one line a mark in `marks/<version>/<day>.jsonl`, with the time the calculation ended. The judge's rule, both levels. When the day is over (12 UTC) `<day>.sha256` is written, which may be published at once.
- **Goes on after a restart:** its state is saved every round, at most about 20 seconds old.
- **Says when it falls behind:** in every file of the book and in `status.json`: seconds for the calculation, age of the newest source, scans waiting, scans left out.
- **Storms are linked as in the whole-day version** (a cell keeps the storm it was given). Before, 4 of 100 first chances differed on the most crowded day. It also needs a quarter of the time.
- `loop.py as-if-live`: the live loop itself on an old day, with a clock that only skips the waiting. `SLOW=4`: as if the computer were four times slower.

## Tested on two used-up storm days, 24 hours each (2026-12-25)
**1. Same marks?** With the times the tests assume, against the whole-day version (`against.py`):

| Day | Strong: run, whole day, the same | Weaker | Chances the same to 0.001 | Largest difference |
|---|---|---|---|---|
| 2023-03-31 | 119, 119, **119** | 159, 159, **159** | 99.7 of 100 | 0.048 |
| 2025-04-02 | 145, 144, **144** | 202, 202, **202** | 97.5 of 100 | 0.080 |

- The one mark more, and one of the 202 that comes 1.5 minutes later, are the same storm in the day's first minute: the whole-day version had marked it just before 12 UTC, when the run wasn't speaking yet.
- **Why a few chances differed** (found afterwards; the shares in the table were too high, because storms at almost the same spot had been paired wrongly: really 0.3 and 0.6 of 100 chances, at most 0.048):
  - the loop looked at a scan that began exactly 240 seconds after a storm was last worth a look, the whole-day version doesn't: put right.
  - one scan's files came 13 minutes late and the loop had let it go after 15 without a calculation in between: they now count up to 30 minutes, as there.
  - at two places in the two days the whole-day version looked because the storm was worth it again *later*. A live run can't know that, so this stays.
  - the first minutes after 12 UTC, where the two begin differently.
  After the change every cut-out of both days was compared again, without the network: inside the day only those two differ. The two whole replays with the network were not repeated to the end (the first 5 and 2.5 hours: no difference but in the first minutes).

**2. As if live:** real arrival times of the storm lists plus a minute, looks as soon as they are done, real computing time:

| Day | Strong: run, whole day, pairs | Weaker | Pairs within 3 minutes (strong, weaker) | Minutes from the scan's end to the mark: middle, 10 to 90 of 100, most |
|---|---|---|---|---|
| 2023-03-31 | 118, 119, 110 | 156, 159, 149 | 86, 120 | 2.5, 1.1 to 6.7, 9.6 |
| 2025-04-02 | 134, 144, 125 | 192, 202, 175 | 89, 135 | 3.0, 1.1 to 7.1, 9.4 |

So about 9 of 10 marks have a partner, and the middle one comes some 20 seconds sooner. Every mark that differs is in `differences/`, with the other one's chance there. The reasons:
- **The other one's chance stayed under the level** (54 of the 106 marks without a partner, both days and levels): lists come later and looks sooner than assumed, so a storm that is just over the level for a moment in one isn't in the other.
- **Both had it over the level, but another mark still held there** (49): a mark that begins some minutes earlier or later blocks others for 30 minutes.
- **No storm there** (3): its list was too late.

Whether that is better or worse was not compared with tornadoes here. Counted before on 560 days, with real list delays: at most half a mark in 100.
"Scan's end" is the last ray used of the newest scan behind the mark. A few marks (3 a day) have none, because the network hadn't looked yet.

**3. What it needs**, one core, loop and decoder together:

| | 2023-03-31 | 2025-04-02 |
|---|---|---|
| Storms judged at once, most | 37 | 55 |
| Scans looked at | 1,078 | 1,473 |
| Memory, most | 0.84 GB (as a simple sum 0.96) | 0.86 GB (0.97); 1.03 (1.11) at full speed |
| Loaded, most in an hour | 702 MB | 618 MB |
| Loaded in the day | 6.8 GB | 9.4 GB |
| One calculation, most | 1.2 s | 1.5 s |
| Radar scans that came too late or were left out | 0 | 0, but for 5 at the cold start |
| Requests for lists of files, most in an hour (their size isn't in the MB) | about 3,900 | about 4,000 |

**4. A slower computer** (2025-04-02, the busiest hours). Four times slower, 22 to 24 UTC: it kept up, 1 scan left out. Fifteen times slower, 23 to 0:30 UTC: behind in 27 of 29 rounds, 33 scans left out, and it says so every time. Both were run before the faster linking.

**5. Restart:** killed hard three times between 21 and 24 UTC on 2025-04-02 and started again after 1, 4 and 12 minutes. **No storm marked twice.** The first calculation comes 0.5 to 1.7 minutes after the start. Compared with the run that wasn't stopped: 24 of 27 strong marks the same, 33 of 38 weaker ones.

**Not tested:** the real live stores with this version (every day since 2026-12-24 is closed; tornado-together's six-hour try was with the loop before), a small computer at home, a run of more than 24 hours, a machine without network for longer.

## What is what
| File | What it does |
|---|---|
| `window.py` | Path 1's own code on the last hours: only what is known at this minute |
| `feeds.py` | Where the files come from: `Live` from the live stores, `Replay` from the archives by their upload times |
| `loop.py` | The loop itself, for both |
| `made.py` | The marks, written when they are made, and the day's hash |
| `against.py` | Check: a run's marks against the whole-day version's, one by one |
| `marks.py` | The book: a file for each calculation, with the SHA-256 of the one before and a number, so one published hash fixes everything up to it |
| `same.py` | Check: the moving window against path 1's whole-day tables |
| `compare.py` | Check: a replay against path 1's published rows |
| `again.py` | Check: a start in the middle of the day against a run that went on |
| `try_live.py`, `TRY.md`, `try-lists.csv` | One try on the live stores: program, plan with result, the delays of the storm lists |
| `test_live.py` | Tests of the book, of the lock on the days, and of the live feed on made-up stores |

The learned files aren't in here. `config.json` names them with their SHA-256; the loop stops if one differs.

## Against the keeper's rules (LIVE.md, 2026-12-24)
| Wanted | State |
|---|---|
| A file for each calculation, also without a storm or without a source, chained and numbered | done, 3.8 KB in the middle of the biggest day, at most 12 |
| In it: the version, begin and end, how far the clock is off, every source file with size, checksum, upload time and when it was read | done; the storm lists have no upload time, only when they were read |
| Every storm from a first chance of 0.004 on, with first chance, ProbTor, the network's values and second chance | done |
| The marks that begin, for both levels | done here (`made.py`) |
| Refuses every version but the registered one, and every day before the first | done |
| Files go at once to a locked bucket whose provider sets the time | **missing**, needs an account |
| Two stamps an hour of the last hash by outside time-stamping services; once a day the hash into the public branch `tornado-live-seals` | **missing**, comes with the server |

The smallest version is path 1 alone, the two lowest tilts, one process. ProbTor is written beside each storm, but counts from NOAA's archive.

## Does it say what path 1 says? (2026-12-25, 00:10 UTC)
Whole days replayed as if live with path 1's own learned files (tornado-tables, `storms/models/`), against the rows its whole-day script (`../tornado-ai/net-line/marks.py`) made with the same files:

| Day | Rows of path 1 inside the day | Live | Final chance the same to 0.001 | Largest difference |
|---|---|---|---|---|
| 2023-03-31, the biggest of its 140 days | 10,346 | 10,346 | 99.6 of 100 | 0.225 |
| 2023-07-08, a middle one | 1,151 | 1,151 | 100 | 0.000 |
| 2023-01-26, a quiet one | 0 | 0 | | |

- The biggest day was replayed in two parts, from 12 to 21 and from 21 to 12 UTC. 40 rows differ, 12 of them in the first hour of the second part. The other 28 aren't explained.
- The first replay was worse (84 of 100 on the biggest day): the loop chose some radars by where a storm would be by now, not by where it was at the scan, and it used scans that had begun long before the storm was worth a look. It now follows path 1's rule, with what was known by then. On the middle day 136 of 137 scans are the same; the last one lies at the day's edge.
- Hours without a rotating storm stopped the first version. Fixed, with a test.
- Path 1's file has 44 rows more, all of them outside the 24 hours.
- The older shared table (`net`) differs from both for about a third of the looks. Path 1 says that it picked its scans with other tables; not checked here.

**The candidate, idea 6** (`both-places.json`: map at both places, measured rotation, trees), the same three days, the biggest one in one piece, against `../tornado-ai/both-places/three-days/final-model.csv.gz`:

| Day | Rows of path 1 inside the day | Live | Final chance the same to 0.001 | Largest difference |
|---|---|---|---|---|
| 2023-03-31 | 10,673 | 10,673 | 99.6 of 100 | 0.048 |
| 2023-07-08 | 1,195 | 1,195 | 99.4 of 100 | 0.007 |
| 2023-01-26 | 0 | 0 | | |

- On the biggest day 1 of about 1,020 rows lies on the other side of the strong level (0.25), none at the weaker one (0.189).
- 39 rows differ there, nearly all at seven storms within 40 minutes after midnight UTC. Both sides chose the same 1,098 scans and the same Level III files for them, so it isn't the date. Unexplained; perhaps which of two storms close together a cut-out is centred on.
- **Memory together: at most 0.80 GB** (0.90 as a simple sum), measured by path 1's session on its machine at full speed, 20 to 2 UTC, 610 scans; it doesn't grow (`../tornado-ai/server.md` on tornado-ai-2). Here the single peaks, which needn't coincide, were 791 MB for the loop and 468 MB for the decoder. 6.9 GB over the line, 3.4 seconds a file, at most 14.2.
- net-line replayed again with this version of the loop: as before, all 1,151 rows of the middle day the same.

## A replay on another machine
```
pip install numpy pandas pyarrow lightgbm onnxruntime shapely orjson requests scikit-learn
mkdir -p run/model run/lists && echo 2023-03-31 > run/day.txt
cp tools/tornado-ai/both-places/{first,second}-final.txt <folder with decode.cjs and more.onnx>/{decode.cjs,more.onnx} run/model/
cp tools/tornado-live/both-places.json run/model/config.json
python tools/tornado-look/v2/lists.py run/lists run/day.txt
MALLOC_ARENA_MAX=1 PACE=1 python tools/tornado-live/loop.py replay run/model/config.json 2023-03-31 run/lists/2023-03-31.parquet run/said 8 14
```
From 20 to 2 UTC (hours after 12 UTC) at real speed, after 90 minutes of the day at full speed to warm up. At the end it prints times, traffic and peak memory. `PACE` left out: as fast as it goes. It needs Node and a folder `/dev/shm`.

## What it takes
Whole days, one process with one thread of arithmetic, on this machine:

| | 2023-03-31, the biggest | 2023-07-08, a middle one | 2023-01-26, a quiet one |
|---|---|---|---|
| Scans looked at, storms in them (first replay) | 1,161, 2,920 | 148, 221 | 0 |
| Broken scans | 0 | 0 | 0 |
| Seconds for each ProbSevere file (one every 2 minutes), fetching included | 3.6, at most 17.1 | 0.9, at most 6.6 | 0.1, at most 0.6 |
| Peak memory, loop and decoder | 760 + 508 MB | 717 + 369 MB | 373 + 36 MB |
| Over the line, without the storm lists and the lists of files | 7.3 GB | 1.35 GB | 0.01 GB |

So one core is enough, and about 1.3 GB of memory. 2025-04-02 is bigger than all of these: 2 GB in its 2.5 busiest hours.

**The window against the whole-day tables** (`same.py`): the same rows on all three days. 2023-12-23: no difference. 2023-01-22: 4 of 1,557 rows differ in one column. 2025-04-02: up to 60 of about 4,000 in a few columns; that check pairs some storms twice, so part of it may not be real.

## When it stops or falls behind
- **Started again in the middle of a storm day** (measured, `COLD=1` and `again.py`, stand-in models, 2025-04-02 from 22 UTC, the busiest hours): it reads the last two hours once more, which took 72 seconds, and goes on. From the first file the storms, the first chance and the network's newest word were the same as in a run that hadn't stopped (1,629 rows). The second chance, which also looks at the network's last half hour, was the same for 86 of 100 rows in the first 5 minutes, 92 after 10 to 20 minutes, all after 30. No line is made up for the time it was off: that stays a gap, and the start is written down.
- **Falling behind** (built so, not measured): the storms go first. After every file it looks at scans for at most 45 seconds, then the next file has its turn; a scan older than 15 minutes is left out. If several files wait, only the newest one gets lines.
- **A failure of a source** is written into the book, and the loop tries again. Nothing starts it again yet after a crash of the machine; that belongs to the server it will run on.

**Disk:** a file for each calculation, 0.1 MB in the biggest hour, so a few MB a day at the most. Nothing else is kept.

## The bucket: Cloudflare R2 (documents read 2026-12-24, 22:17 UTC; nothing set up)
| Wanted (LIVE.md, part 3) | What the documents say |
|---|---|
| Nothing overwritten or deleted for a year | [Bucket locks](https://developers.cloudflare.com/r2/buckets/bucket-locks/) prevent both, for a number of days, until a date or without end, also for one folder only |
| Written only if the name isn't there | [`If-None-Match: *`](https://developers.cloudflare.com/r2/api/s3/conditional-operations/) does that |
| A key for this bucket and nothing else | ["Object Read & Write" for chosen buckets](https://developers.cloudflare.com/r2/api/tokens/). There is no key that may only write. That such a key can't change the lock follows from its description, but isn't said outright |
| The provider sets the upload time | `uploaded` is "the time the object was uploaded", and no field to set it is listed. That it can never be set isn't said outright: to be tried once |
| Nobody can lift the lock | **Not given.** A rule can be removed again, and no kind of lock is described that the account's owner can't lift |
| Cost | [Free up to](https://developers.cloudflare.com/r2/pricing/) 10 GB, 1 million writes and 10 million reads a month, for the whole account. This run needs about 22,000 writes and well under 1 GB a month |

So the lock alone isn't the proof. If someone lifted it, the chain, the outside time stamps and the daily public hash would show a file that was changed or is gone.

**The keeper's answer (22:19 UTC): R2 is enough,** with these conditions (LIVE.md, part 3): each file goes up in one piece, never in parts; the lock covers the whole bucket until at least a year after the last day and is set before the first file that counts; two outside stamps an hour; a key for the keeper that may only read, and once a day the hash of the list of all files goes public.

**To try once with made-up files, before the registration and only with the owner's yes:**
1. Does the upload time follow R2's clock for a plain upload, for a copy, and for an upload in parts that ends ten minutes after it began?
2. Does the lock stop overwriting and deleting?
3. Is the server's key refused when it tries to change the lock?

## The storm list without Iowa State (tried 2026-12-25, not built)
The radars put the same table into their own files (Level III, `NCR`). On 2025-04-02, 19 to 23 UTC, four radars: 184 scans, 4,876 storms in each source, with the same place, rotation rank and TVS every time (`own_table.py`; hail, VIL, height and motion not compared). It would save Iowa State's own delay and one place that can be down, and cost up to 145 small file lists a round. It waits until after the freeze, and then needs the three replays again.

## Tried once on the live stores (2026-12-24 to 25, six hours, `TRY.md`)
With stand-in models, and only times, sizes and errors kept. No errors in 145 scans, at most 641 + 377 MB, looks never later than the tests assume. **But about a quarter of the storm lists were read later than the 7.5 minutes the tests assume,** 15 of 100 later than 8 minutes and 0.3 later than 10. That is our asking only every 2 minutes, not Iowa State: the radars' own files would have been later than 7.5 minutes in 5 of 100. The longest gap between two calculations was 300 seconds, probably because a ProbSevere file came late.

## Not known yet
- How it goes on a big storm day on the live stores, and on other days than this one.
- Whether asking for the lists more often helps on real days (calculated below, not tried). The version that is frozen must be tested with the delays it will really have.

## Would asking every minute help? (2026-12-25, calculated from the try's delays, nothing changed)
| Asked every | Middle delay | Later than 7.5 minutes, of 100 | Later than 8 |
|---|---|---|---|
| 2 minutes, as now (measured: 384 s, 23, 15) | 383 s | 25 | 15 |
| 1 minute | 356 s | 13 | 6 |
| 30 seconds | 341 s | 8 | 4 |

- **What it would bring for the marks: next to nothing.** The keeper counted path 1 with every list one minute after the radar's own file: 33.1 of 100 right and 30.1 found on the 560 open days, against 33.4 and 30.3 as tested before; with three minutes 33.9 and 29.4. Half a minute less can't matter much.
- A chance is only calculated when a ProbSevere file comes, about every 2 minutes. So a list read in between waits for the next one anyway. The better change would be to ask right before each calculation, with no more requests than now.
- **Cost of every minute:** twice the requests to a university's server, about 0.4 MB each on that night, so some 11 MB an hour more, or half of that if each asks for a shorter stretch. On a big storm day the answers are larger; not measured. Memory shouldn't change, since the same hours are kept.
- So the loop stays as it is. Asking before each calculation is worth a try after the freeze, with the three replays again.
