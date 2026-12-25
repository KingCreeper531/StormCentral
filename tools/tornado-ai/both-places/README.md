# The candidate "both places" (idea 6, "2net-turn"; prepared, not frozen)

Marks at storms with strong rotation that may bring a tornado within half an hour. Nothing here is in the app. Since 2026-12-25 it is the only candidate, one model for both levels (decided by the parent session; the keeper has nothing against it). `../net-line/` stays as the version before.

**How it decides**
1. Storms of the radars' storm lists with rotation rank 3 or more, or a TVS, followed by their motion.
2. `first-….txt`: trees on what the list and NOAA's ProbSevere say about the storm and its last half hour. Learned on 2020 to 2022, towards "right" where the storm's tornado usually is.
3. Where that chance is 0.0112 or more, the TorNet network (MIT license, finished, not learned further here) looks at the two lowest tilts of the nearest radar within 150 km. The rotation is measured in the same tilts.
4. The network's map and the rotation are read twice: at the storm list's place, the middle of the rain, and where the storm's tornado usually is, 5 km behind it and 3.7 km to the right (the common judge's `at_tornado`).
5. `second-….txt`: trees that put it all together, the first chance and ProbTor within 10 km included. No warning, report or outcome is read.
6. The mark stands at `at_tornado`'s place.

**How it was chosen, plainly**
- It is the best of twelve versions compared on 140 days (203 right marks at 2.7 a day there, "net-line" 177).
- **Its named count said no:** on 280 other days 287 right marks at 2.7 a day to "net-line"'s 285 (99% range of the difference -34 to 34). On the 420 days that chose nothing, counted by the keeper, it has 367 right marks to 343 at 2.7 a day (+24, 99.5% range -19 to 68): not a proven gain either.
- **Its early marks passed:** on 140 more days 35 early right marks at 5 a day to 23 (difference 90% range 6 to 19), named beforehand.
- It is nowhere worse, and one model for both levels is simpler. That is a choice, not a proven gain. **It isn't sent as "better than net-line", but judged against ProbTor and the fixed limits.**

**The levels** (`levels.json`): the strong one was moved because the first one, 2.7 marks a day, found too few tornadoes on calmer days. The keeper's rule: the score that meets the four limits most often in made-up proof blocks of 170 days, from open days in folds (`tools/tornado-proof/made_up_blocks.py`, counted by the keeper with its own tables, and again here with the tables of this folder: the same).

| strong level | of 100 blocks from the 420 days that chose nothing | from all 560 open days |
|---|---|---|
| 0.275 | 81 | 91 |
| **0.25** | 88 | 93 |
| 0.23 | 80 (here 81) | 88 (here 89) |

0.25 makes 2.9 to 3.6 marks a day. The weaker level, 0.189, makes 5 a day on the 560 days. These are the days the level was chosen by, so the figures are a little too good; they know nothing of 2026, and only 74 of the days have ProbSevere's new version (since August 2025).

**Files**

| file | what it is |
|---|---|
| `marks.py` | days in, rows out; see its head |
| `first-exam.txt`, `second-exam.txt` | for the exam: 731 days of 2020 to 2022 and 366 of the 420 newer days, none within 3 days of an exam day |
| `first-final.txt`, `second-final.txt` | for a proof block: all 733 and all 420 days |
| `levels.json` | the strong and the weaker level |
| `files.json` | SHA-256 of the two files that aren't in the repository: `decode.cjs` and `more.onnx` (both on branch `tornado-tables`, `storms/models/`) |
| `learn.py` | writes the models |
| `freeze.py` | SHA-256 of everything it runs on |
| `three-days/` | output of both models for three free days (a quiet one without a row, a middle one, the biggest of 140) |
| `packages.txt` | Python packages; besides them Node 20 or newer |

The five models of the folds it was counted with: branch `tornado-tables`, `storms/models/both-places-second-fold0.txt` to `4`, on the scores of `first-final.txt`.

**One difference to what was counted.** The counted version looked at the scans that an older first step had picked. This one picks its own, with 0.0112 instead of 0.01, so that it looks at as many rows on the 420 days (221,007); 88 of 100 are the same ones. On the biggest of the three days that gives 119 marks, 69 of them right, at the strong level, where the counted tables give 124 and 70 (scores agree with 0.986); on the middle day the same single mark. The keeper's run on 40 days will say more.

**Time and memory:** the three days took 13 minutes on 4 cores with all downloads (about 1,250 scans); on 2 cores see `../net-line/README.md`, the work for a scan is the same.

**The time of a row** is the ProbSevere file's arrival plus 30 seconds of calculation; a look of the network is used 40 seconds after its last piece has arrived.

**The tables weren't made anew,** so two small looks ahead stay in, both harmless by the keeper's count (0.09 of 100 cells): `chains.eligible` and `scan.day_jobs` take a radar as working when it has a scan up to 20 minutes later. A live run has to decide by earlier scans only.

**The final model learned from the 420 newer days,** not from the 140 beside the exam days: more days bring next to nothing, and so it stays the model that was counted.

**Open before it's frozen:** the keeper's run from the raw files, the joined version's count.

## What it needs on a small server
Measured on 2023-03-31, the second biggest of the 420 newer days (1,103 to 1,161 scans, depending on the picks). "Live" is tornado-together's replay of that whole day in one process, with "net-line" (`tools/tornado-live` on its branch); the rest is measured here.

| | |
|---|---|
| memory, live loop | Python at most 0.76 GB, the radar decoder (Node) at most 0.51 GB; both peaks together 1.27 GB |
| memory, only the part that looks at scans | 1.05 GB as it is; 0.90 GB without fetching ahead; 0.67 GB with the decoder held down as well (`NODE_OPTIONS="--max-old-space-size=128 --max-semi-space-size=2"`, `MALLOC_ARENA_MAX=1`), the answers of 60 scans exactly the same |
| 2.2 GB | is `marks.py` with two processes over whole days, not a live run |
| a scan | about 2 seconds of one core, fetching included; 0.6 seconds of that fetching when live (there at most 3.4 for decoding and network together) |
| download | 6 to 7 MB a scan; 7.3 GB on that day, 1.4 GB on a middle one |
| one round for a ProbSevere file (every 2 minutes) | 0.7 seconds, 3.6 with the scans in it, at most 17 |
| scans at once | most in one minute 6, in two minutes 9, in five minutes 13, in one hour 115; at most 12 radars in the same five minutes, 4 in the middle |
| on the other biggest days | 2025-04-02 (1,540 scans): 6 in a minute, 109 in an hour; 2023-06-15: 7 and 90 |
| an ordinary day | 39 scans in the middle of 420 days, under 500 on 95 of 100 |

**One worker is enough.** Played through with the real times of the three biggest days: at 2 seconds a scan 95 of 100 answers are there after 2 seconds, the latest after 5; at 3 seconds the latest after 8.

**What idea 6 adds to "net-line":** the rotation, about 0.02 seconds a storm (timed on 8 storms; already in the 2 seconds above, not in the live numbers), the second reading of the same maps, and the trees (milliseconds).

**So:** one core and about 1 to 1.3 GB of memory of its own, or somewhat under 1 GB with the decoder held down; that last figure isn't measured for the whole loop. It doesn't need a graphics card.

**What may cost quality live:** in tornado-together's first two hours of live files (winter, few storms) the scans were ready 25 seconds earlier than assumed here, but 26 of 100 storm lists came later than the 7.5 minutes assumed (90 of 100 within 7.8).
