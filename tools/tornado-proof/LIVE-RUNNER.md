# What the live proof needs from the server

For whoever sets the server up. Written 2026-12-28, 23:45 UTC, by the keeper. The rules are in [`LIVE-PROOF.md`](LIVE-PROOF.md). **Nothing starts on real weather yet:** the program for version 2 is still being built and tested by the joining session.

**You don't need to know anything about tornado marks for this, and please don't look at any.** Whoever has worked on a tornado model gets no access to this server, also not to repair something.

## What it takes

| | Both versions | Version 1 alone |
|---|---|---|
| Memory | at most 2.05 GB together, on a very stormy open day (measured 2026-12-29 by the joining session, on its machine): **limit 3 GB** | up to 1.3 GB: limit 2 GB |
| Processor | about 3 minutes an hour on a stormy one, at worst 5; one core at a time, but at once when a file comes | about the same |
| Download | about 90 MB in a quiet hour, 550 in a stormy one, 900 at worst; **65 to 75 GB a month** | much less in winter, up to 7 GB on the biggest day |
| Disk | a few MB a day to keep, about 5 GB to work with: **set 20 GB aside** | 10 GB |

- **The memory isn't promised yet.** The app's work comes first on that server. It is decided by January 25, 2027, with numbers from the trial week. If there isn't room for both, version 1 runs alone. The replays on the server run under the same limit as later the live run, so that it is tried before it counts. If the limit is hit once, in a replay or in the trial week, it is set anew before the first day.
- **If the app's own server fails,** this one stands in for it: stop the runner at once, start it again afterwards. Nobody has to ask.
- The program uses `/dev/shm` for files that live for seconds. They count as memory; 1 GB is enough.
- *Not known yet:* how fast the American stores answer from Europe. The replays and the trial week will show it. A calculation should be done within 30 seconds, also on a stormy day.

## How it is set up
1. **A user of its own** (such as `tornado`), without a login, without sudo, not in any group of the other services. Its home is `0700`, its files are written with `umask 077`.
2. **No open port, no web server, no key or password of ours on it.** Outgoing only, by HTTPS except where noted: NOAA's and Unidata's public stores at Amazon (`noaa-mrms-pds`, `noaa-hrrr-bdp-pds`, `unidata-nexrad-level2`, `unidata-nexrad-level2-chunks`, `unidata-nexrad-level3`), `mesonet.agron.iastate.edu` (one request every 2 minutes), two time-stamping services (named by the joining session, perhaps plain HTTP), and time servers.
3. **The clock** by `chrony`, against at least four servers. It has to stay within 2 seconds, better 0.05.
4. **Python 3.13 and Node 22** in the user's own folder, with the package versions of the joining session's list. The system's own Python stays as it is.
5. **The code comes as one archive with a SHA-256** that stands in the public registration. Unpack it, compare the checksum, change nothing in it.

## How it is started
A systemd service with about this:
```
User=tornado
UMask=0077
Environment=OMP_NUM_THREADS=1 MALLOC_ARENA_MAX=1
MemoryHigh=2700M
MemoryMax=3G
MemorySwapMax=0
CPUQuota=200%
Restart=always
RestartSec=15
StartLimitIntervalSec=0
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=tmpfs, with only its own folder let in
After=network-online.target time-sync.target
```
(`StartLimitIntervalSec` and `After` belong under `[Unit]`.) It starts by itself after a reboot, reads back the last two hours and goes on. Missed time is never made up: **a missed hour counts against the models,** so a quick restart matters more than a clean one.

**Work on the server that needs a restart:** Tuesdays between 13 and 16 UTC, from the registration on. Urgent security updates at any time. Never moved because of the weather, and please don't check the weather for it. Automatic restarts for security updates may stay, at a fixed time (09:30 UTC at the earliest); write the time down and don't move it afterwards.

## What you may see, and what not

| Open to you | Closed until October 2027, also to the owner |
|---|---|
| `health.json`, readable for all: running since when, time of the last calculation, sources that are missing, the clock's error, free disk, whether a limit was hit | everything under the user's `said/` folder: the answers themselves |
| `heads.csv`: per day and version the number of files and the last checksum | the stamps' folder (harmless, but it lies beside them) |
| in the journal: started, stopped, the kind of an error | |

- **File sizes and calculation times are closed too:** they show how stormy it is. So please no graph of this service's processor, memory or traffic hour by hour. Its highest memory in a week is fine.
- As root you could read everything. Please don't, and write it down if it happens by mistake. That isn't a disaster, but it has to be said.

**Alarm:** if `health.json` is older than 15 minutes, you should hear of it, by day and night if that can be done without trouble for anybody. The first thing to try is a restart. If it fails twice, send the joining session the error's text without places, times of storms or numbers of marks.

## What has to be kept
- **Once a day, at 15 UTC,** pack the day that has ended and copy it to another machine, unopened, readable only for root there. The server's disk is otherwise the only place.
- **Once a week** send the keeper the new lines of `heads.csv`. They go into the public branch. Nothing else is sent.
- Delete nothing before the keeper says so (about the end of 2027).

## The order
1. You: the user, clock and packages; the memory limit once it is decided.
2. The joining session: the archive with its checksum. They get no access; you run what they send.
3. **Replays** of three open days on this server, for both versions together. Their output may be read and goes to the joining session and the keeper.
4. **Seven days of trial** on real weather, done by January 25, 2027, so that the memory can be decided. The program keeps only times, sizes and errors, and those are deleted before the first day.
5. The keeper publishes the registration, at least 24 hours before the first day: **February 1, 2027, 12 UTC.**
