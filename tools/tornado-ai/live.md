# How version 1 would run in the app

A plan on paper, 2026-12-25. Nothing is built or switched on, and nothing about it is decided. Corrected the same day: the server and the way to the phone as they are on `main` (this branch has an older copy of the app). The model is `both-places/`, frozen; the loop is tornado-together's (`tools/tornado-live`), which was replayed over whole past days. What a measurement is and what a calculation is, is said each time.

## One round
Every 2 minutes, when NOAA's new ProbSevere file is there: read it, read the storm lists, put the storms in order, look at the radar scans that have come in, say each storm's chance.

| on a busy evening, one core | |
|---|---|
| the storms and their chances | 1.6 seconds (measured, whole of 2023-03-31), at most 3.7 |
| one radar scan | about 2 seconds (measured: fetching 0.5, unpacking 0.8, decoding 0.4, network 0.4, rotation 0.04) |
| **a round as it was on 2023-03-31** | **6 seconds in the middle of the day's rounds with everything, 24 at most** (measured, other programs running beside it) |
| a round with 10 radars at once | about 22 seconds (calculated) |
| a round with 20 radars at once | about 42 seconds (calculated) |
| memory | 0.95 GB at most over that day (1.05 as a simple sum), hardly depending on the number of radars, because one scan is worked on at a time |
| download | 5.6 MB a scan and about 0.5 MB for its small files; 6.9 GB on that day |

**10 to 20 radars in one round never happened.** On the 420 open days a 2-minute round had at most 9 scans, 6 or fewer in 99.9 of 100 rounds with any, and at most 13 radars were busy in the same 5 minutes. So 20 at once is twice the worst case seen, and it still fits into a third of the 2 minutes.

## How old is a mark when it reaches the phone?
The moment a storm first passes the strong level, counted on 560 open days with the lists' real times:

| what it rests on | age then (middle; 5 to 95 of 100) |
|---|---|
| ProbSevere's picture of the storm | 1.7 minutes (1.2 to 2.0; the last number is 90 of 100) |
| the radar scan the network saw, from the scan's start | 4.0 minutes (2.5 to 8.2; the last number is 90 of 100) |
| the storm list (place, motion, rotation rank), from the scan's start | 7 minutes when first read, 13 just before the next one comes (90 of 100 under 18) |

The place is moved on with the storm's motion to the present, so it isn't 7 minutes behind on the map; the information is.

On top comes, from the ProbSevere file being there:
- 0 to 2 minutes until the loop asks, if it only looks every 2 minutes; asking for the file every 10 seconds makes it a few seconds and costs nothing
- the round: 2 seconds if the storms go first and the scans after them, up to 24 if one waits for the scans
- **the app's own checking, which is on the device and not on the server** (`ARCHITECTURE.md`, `AlertsWorker.java`): with the app open, warnings every 2 minutes; **with the app closed, Android runs it about every 15 minutes**
- **a push from the server exists on `main`, switched off** (`src/lib/server/push`, `PUSH_WATCH` in `vps/setup.sh`): built for the official warnings, it asks for them every 5 seconds and wakes the phones near one. It waits for the owner's trial. How long a push takes to a real phone isn't measured yet; its `record` setting writes down how late the warnings come

**What a delay costs.** Of the 652 right marks on the 560 open days (strong level, lists as the live loop reads them), 333 have a tornado still to come, in the middle 11.4 minutes later. If the notice reaches the phone so much later:

| later by | still before a tornado touches down | before one or while it's on the ground |
|---|---|---|
| nothing | 333 | 569 |
| 2 minutes | 300 | 544 |
| 4 minutes | 265 | 499 |
| 8 minutes | 214 | 430 |
| **15 minutes** (app closed, as it is today, at worst) | **128** | 309 |

**So the way to the phone matters more than the computer.** With the app open and the loop asking often, a mark is 0 to 2 minutes old on the screen, and the newest radar scan behind it about 4 to 7. With the app closed and the push off, up to 15 minutes more, and more than half of the marks that were ahead of a tornado would come too late. **The push is there and has to be tried, first with the official warnings.** Marks would then need a kind of message of their own in it; that part isn't written. All counts so far allow 30 seconds for all of this.

## When the server falls behind
Built into the loop (replayed, but falling behind itself never happened there):
- The storms go first; a round looks at scans for at most 45 seconds, then the next file has its turn. If several files wait, only the newest is said.
- A scan older than 15 minutes is left out. Without a fresh scan a storm still gets a chance, from the lists and ProbSevere alone; it is weaker and mostly lower, so marks would come later or not at all, not wrongly.
- Started again in the middle of a storm day, it reads the last two hours once more (72 seconds) and goes on.

Calculated with the real arrival times of the 12 busiest open days, one worker, 1.7 seconds for the storms in each round:

| load | at 2 seconds a scan: 95 of 100 answers after | latest | scans left out |
|---|---|---|---|
| as it was | 2 seconds | 7 seconds | none |
| twice | 5 | 12 | none |
| four times | 11 | 28 | none |
| six times | 18 | 45 | none |

It would have to be six times as busy as the worst days, or the core six times as slow, before anybody noticed. **Processor time isn't the problem; memory is.**

**What must be told on the screen:** if no round has come for 5 minutes, or a source is missing (no lists, no ProbSevere), the marks have to disappear with a line that says so. An old mark that stays is worse than none. That is the app's part and isn't built.

## Does it fit on today's server (2 cores, 3.7 GB)?
It needs one core for a few seconds in every 2 minutes and **1.5 GB set aside** (0.95 to 1.05 used at most, on one day; several days on end weren't tried).

The live stream and the local AI that worded it are gone from that server (`main`). What is left beside the app is the Pro data server and the builds of a new version. The parent session puts the free memory at **about 2.5 GB on a quiet night.** There is a swap file.

- **By that it fits today:** 1.5 GB of 2.5. What isn't known is the free memory at the worst moment, a busy evening with many visitors while a new version is being built; `free -m` then answers it. It should be 2 GB or more.
- Give the loop a limit of its own (`MemoryMax=1500M` and a lower priority), so that if memory runs out it is this one that stops and never the app.
- If less is free at that moment: a second small server with 2 GB, only for this, is cleaner than one bigger server, because neither notices when the other fails.
- Its traffic counts as well: about 7 GB on the biggest days, 1.4 GB on a middle one. A month with many storms could be 50 to 100 GB (estimated).
- No graphics card either way.

## Cheaper without changing a single number
**Tried, exactly the same answers:** the decoder's memory held down (`--max-old-space-size=128`, `MALLOC_ARENA_MAX=1`): 0.90 to 0.67 GB for the part that looks at scans, a tenth slower. Already in the figures above.

**Should give the same numbers, not tried:**
- Fetch only as much of a scan as is needed, in smaller pieces: 5.0 of the 5.6 MB are used on average, so a tenth less traffic at most. Little.
- Look at a scan only once if the app has already fetched it for its own radar picture: saves the download, not the processor time.
- Ask for nothing while no storm has a chance of 0.0112: already so. On quiet days it uses 0.4 GB and almost no time.
- Leave out the libraries that only the past-day scripts need (pandas, pyarrow; about 0.1 GB at start) by writing the storm step anew. That is a rewrite with its own risk, and every number would have to be checked again.

**Would change numbers, so not for version 1:** a smaller or rounded network, fewer looks, one place instead of two, longer rounds.

**Any of these is a new version if a file in `both-places/` or one it runs on changes.** For the live loop the check is a whole day against `both-places/three-days/`: so far 99.6 of 100 chances are the same to 0.001 on the biggest day, the largest difference is 0.048.

## What the owner needs to know
1. **Probably no bigger server is needed,** neither for the processor nor, with about 2.5 GB free, for the memory. One look at `free -m` on a busy evening during a build makes sure; under 2 GB free, a second small server with 2 GB is the clean answer.
2. **The push from the server has to be tried first,** with the official warnings it was built for. Without it a closed phone could hear of a mark up to 15 minutes later, and more than half of those that were ahead of the tornado would come too late.
3. A mark rests on a radar scan about 4 to 7 minutes old when it appears. Nothing here is faster than the radar.
4. Before anything of this is built: exam, TORP and a proof block. Until then nobody should see a mark.
