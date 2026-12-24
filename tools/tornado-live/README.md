# A hidden live run for path 1

An experiment, not a warning. **It isn't switched on**, and it refuses to start before the first day in `registration.json`, or with any other version than the one named there. The keeper of the proof gives that day (`../tornado-proof/LIVE.md`), and nothing runs without the owner's yes.

One process follows the weather as it comes. After every ProbSevere file it writes down what path 1 says about every storm, as one file, chained to the one before. Nobody compares them with tornadoes before the keeper counts them, months later, against NOAA's Storm Events.

## What is what
| File | What it does |
|---|---|
| `window.py` | Path 1's own code on the last hours: only what is known at this minute |
| `feeds.py` | Where the files come from: `Live` from the live stores, `Replay` from the archives by their upload times |
| `loop.py` | The loop itself, for both |
| `marks.py` | The book: a file for each calculation, with the SHA-256 of the one before and a number, so one published hash fixes everything up to it |
| `same.py` | Check: the moving window against path 1's whole-day tables |
| `compare.py` | Check: a replay against path 1's published rows |
| `again.py` | Check: a start in the middle of the day against a run that went on |
| `test_live.py` | Tests of the book, of the lock on the days, and of the live feed on made-up stores |

The learned files aren't in here. `config.json` names them with their SHA-256; the loop stops if one differs.

## Against the keeper's rules (LIVE.md, 2026-12-24)
| Wanted | State |
|---|---|
| A file for each calculation, also without a storm or without a source, chained and numbered | done, 3.8 KB in the middle of the biggest day, at most 12 |
| In it: the version, begin and end, how far the clock is off, every source file with size, checksum, upload time and when it was read | done; the storm lists have no upload time, only when they were read |
| Every storm from a first chance of 0.004 on, with first chance, ProbTor, the network's values and second chance | done |
| The marks that begin, for both levels | not written: they follow from the storms, and the levels aren't frozen |
| Refuses every version but the registered one, and every day before the first | done |
| Files go at once to a locked bucket whose provider sets the time | **missing**, needs an account |
| Two stamps an hour of the last hash by outside time-stamping services; once a day the hash into the public branch `tornado-live-seals` | **missing**, comes with the server |

The smallest version is path 1 alone, the two lowest tilts, one process. ProbTor is written beside each storm, but counts from NOAA's archive.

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

## Not known yet
- Whether a replay gives path 1's own chances: that needs its learned files (`compare.py`).
- How late Iowa State's storm lists come in real life. Tests assume 7.5 minutes; live, a list counts from when it was read.
- The live stores haven't been tried on real weather, because every day they hold is closed.
