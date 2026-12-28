# What the candidate needs on a small server

The candidate is `both-places/` (idea 6).
Measured on 2023-03-31, the second biggest of the 420 newer days (1,103 to 1,161 scans, depending on the picks). "Live" is tornado-together's replay of that whole day in one process, with "net-line" (`tools/tornado-live` on its branch); the rest is measured here.

| | |
|---|---|
| memory, live loop | Python at most 0.76 GB, the radar decoder (Node) at most 0.51 GB; both peaks together 1.27 GB |
| memory, only the part that looks at scans | 1.05 GB as it is; 0.90 GB without fetching ahead; 0.67 GB with the decoder held down as well (`NODE_OPTIONS="--max-old-space-size=128 --max-semi-space-size=2"`, `MALLOC_ARENA_MAX=1`), the answers of 60 scans exactly the same |
| 2.2 GB | is `marks.py` with two processes over whole days, not a live run |
| a scan | about 2 seconds of one core, fetching included; 0.6 seconds of that fetching when live (there at most 4.0 for decoding and network together) |
| download | 6 to 7 MB a scan; 7.3 GB on that day, 1.4 GB on a middle one |
| one round for a ProbSevere file (every 2 minutes) | 0.7 seconds, 3.6 with the scans in it, at most 17 |
| scans at once | most in one minute 6, in two minutes 9, in five minutes 13, in one hour 115; at most 12 radars in the same five minutes, 4 in the middle |
| on the other biggest days | 2025-04-02 (1,540 scans): 6 in a minute, 109 in an hour; 2023-06-15: 7 and 90 |
| an ordinary day | 39 scans in the middle of 420 days, under 500 on 95 of 100 |

**One worker is enough.** Played through with the real times of the three biggest days: at 2 seconds a scan 95 of 100 answers are there after 2 seconds, the latest after 5; at 3 seconds the latest after 8.

**What idea 6 adds to "net-line":** the rotation, about 0.02 seconds a storm (timed on 8 storms; already in the 2 seconds above, not in the live numbers), the second reading of the same maps, and the trees (milliseconds).

**The whole live loop, measured here (2026-12-25).** tornado-together's loop with idea 6 on 2023-03-31, one core, decoder held down, `MALLOC_ARENA_MAX=1`, memory of all its processes together every 2 seconds:

| | scans | all together, shared parts once | simple sum | loop, decoder alone |
|---|---|---|---|---|
| **the whole day, at full speed (73 minutes)** | 1,098 | **0.95 GB** | 1.05 GB | 0.75, 0.43 GB |
| its six busiest hours, at full speed | 610 | 0.80 GB | 0.90 GB | 0.60, 0.43 GB |
| 22:30 to 24 UTC, at real speed | | 0.76 GB | 0.85 GB | 0.60, 0.42 GB |

The two peaks don't meet, so the sum stays under them added up (1.18 GB). In the quarters of an hour of the whole day the most was 0.79, 0.86, 0.87, 0.95 and 0.93 GB: it grows for about an hour of calculation and then stays about level. More than one day on end hasn't been run, and on tornado-together's machine loop and decoder took 40 MB more each.

**So: plan 1.5 GB of memory of its own and one core.** 1 GB is too tight. It doesn't need a graphics card.

**Time on that day:** every 2 minutes 1.5 seconds for the storms, 6.0 with the scans, 24 at most; other programs ran beside it.

**What may cost quality live:** in tornado-together's first two hours of live files (winter, few storms) the scans were ready 25 seconds earlier than assumed here, but 26 of 100 storm lists came later than the 7.5 minutes assumed (90 of 100 within 7.8).
