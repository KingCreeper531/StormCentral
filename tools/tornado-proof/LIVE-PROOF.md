# The live proof: the rules, fixed before the first scan

Written 2026-12-28, 23:45 UTC, by the keeper. **Nothing is running yet.** There is a server for it now, and the parent session passed on the owner's yes to a quiet run there. The rules may still be changed until a version is registered (part 2), each change with its date at the end of this page. After that nothing is changed.

## In plain words
Two frozen tornado models judge real storms as they happen, every 2 minutes, from February to the end of June 2027. They show nothing to anybody. Each answer is written down at once, in a way that can't be changed later without it showing. In October 2027, when NOAA's records are complete, the answers are laid beside the tornadoes once.

**What it can show, and what it can't.** The same models have passed on 170 secret days, and the same spring is counted from NOAA's archives anyway (`UNSEEN.md`). New is only this: **that the marks were really there in time,** with real delays, real failures and a real server, before anybody could know what came. It doesn't show that people are helped by them, nor which of the two is better; that is the archives' count.

## 1. Which versions
Both, as they are frozen, each judged by itself:

| Version | frozen.json, SHA-256 | Levels, strong and weaker |
|---|---|---|
| 1 | 8557051497ab7ed2eb243f4b9f3fa6863e551d6444d0614406bf54b72d5fd472 | 0.25, 0.189 |
| 2 | ce794689260de01c43a58e500f8b455e61d37de448c0c73b3558dd8c58c18bc1 | 0.279, 0.214 |

**If the server has room for only one, version 1 runs alone,** and its proof is as good as with two: each is judged by itself, and nothing here compares them. That is decided by January 25, 2027, by the measured memory and nothing else, and said in public before the first day. If memory gets tight later on, version 2 is stopped, not version 1; its hours from then on count as missed.

No third one joins. Both are reported, whatever comes out, each always together with its result from the archives.

## 2. When it begins and ends
- **First day: February 1, 2027** (12 UTC) for both. **Last day: June 30, 2027** (it ends on July 1, 12 UTC). That is 150 days.
- **To begin, a version needs:** its replays of three open days on that server, one of them very stormy, which pass as written below; seven days of trial on real weather in which only times, sizes and errors are kept, no storm, chance or mark; and its registration in public (`live/registration.json`: the checksums of the model and of the running program, first day, last day) at least 24 hours before its first day.
- **When a replay passes** (fixed before the replays of the finished program were seen by the keeper):
  - *Which days:* 2023-03-31, 2024-05-26 and 2025-04-17, the three the joining session works with; they aren't exchanged.
  - *Which rows:* all rows inside the day's 24 hours whose chance is 0.02 or more on at least one side; below that nothing comes near a mark. A row belongs to the one with the same path, the same scan or step, and a place within 1 km. A row that only one side has is unequal.
  - *Equal:* the chances differ by at most 0.001 (for version 2 the joined chance).
  - *Clean hours, version 2:* NOAA's grids sometimes come late or never. The frozen program works from the archive and knows afterwards which ones still come; a live one can't. So the rows at steps with such a grid, and in the 44 minutes after it, stand apart. `late_grids.py` finds them from names and upload times alone. The live program waits at most 6 minutes for a grid, or until the next one of its kind is there. Version 2's rows from path 1 stand apart when the newest step by then does, because path 2's word is in their chance. Two grids for the same time are no reason to stand apart.
  - **At least 99 of 100 equal,** the clean rows of the three days together. For version 1 all rows are clean, also where a radar falls silent.
  - **At least 95 of 100 strong marks,** over the whole of the three days, late hours included and both ways: each mark has one on the other side within 10 km that begins at most 5 minutes apart.
  - The late rows are told beside it, with their share and the largest difference. If a replay fails, the reason is looked for and the program repaired; these numbers aren't changed.
  - *A replay* takes each file at the time it was uploaded, as fast as the machine can. **A run at real speed is no replay and has no limit here:** there the program reads a file some seconds after its upload and works with the scans it has by then, so a part of the marks differs. That belongs to being live, and point 2 of part 6 is where it counts. Such runs are told.
- **If a version isn't ready by then,** its first day is the first 12 UTC at least 24 hours after its registration, at the latest March 1, and its last day is its 150th. Not ready by March 1: it isn't in this proof, and that is said.
- **Nobody moves the last day,** whatever the weather or the marks do. The program goes on recording until the count. Later days are used only if NOAA's final record has fewer than 300 tornadoes in the 150 days: then days are added in order until there are 300.
- If NOAA replaces a source on the way, `UNSEEN.md`, "If NOAA changes its files on the way", holds here too.

## 3. What is written down
One file for each calculation and version, also when there is no storm and when a source is missing, as in `LIVE.md`, part 2: chained, numbered, with every storm from a first chance of 0.004 on, the files used and the clock's error.
- **An outside clock.** Every 10 minutes, always at the same rhythm, the newest checksum of both chains goes to a public time-stamping service (RFC 3161), to two different ones in turn, so each is asked every 20 minutes. If one refuses or is silent, that is noted, and the other isn't asked more often. If only one can be used from the start, it is asked every 20 minutes. Which ones they are stands in the registration, with their certificates. The signed answers are kept beside the files. The rhythm never follows the weather or a mark, so the stamps tell nothing.
- **Once a week the daily checksums go public** (`live/heads.csv`: day, version, number of files, last checksum). The number of files only shows how long it was running. GitHub's own record of when that arrived is a third, coarse clock.
- **Once a day a packed copy** goes to a second machine, unopened.
- This takes the place of the locked bucket in `LIVE.md`, part 3. It needs no new account. What it can't exclude is a change in the 10 or 20 minutes before the next stamp; part 4 shows how much could hang on that.

## 4. What counts
- **The judge is the one of the exam and the block:** the same `judge.py`, the same 30 minutes, the strong level for the limits.
- **A mark begins when its file is written,** by the server's clock. That needs the clock to be less than 2 seconds off and a stamp within 25 minutes after it. Otherwise it begins at the next stamp that covers it. Beside the result the same count is shown with every mark beginning at its stamp.
- **Right:** a tornado of NOAA's Storm Events within 10 km of the moved mark, from 5 minutes before to 30 minutes after it begins. All tornadoes in the 48 states on the counted days count, seen by the program or not.
- ProbTor, TVS and the warnings come from the public archives as always.
- Nothing is calculated again, filled in or left out later.

## 5. When the server or a source is down
- **A missed hour counts against us.** There are no marks in it, and every tornado in it is missed. ProbTor, TVS and the warnings go on counting.
- That holds for every reason: a crash, a power cut, an update, a source that is down, our own mistake. **Also when the server is needed for something else:** if the app's own server fails, this one stands in for it, and the runner is stopped for that time. The app comes first; the hours count as missed.
- **If one source is missing,** the program does what the frozen one does without it and writes that down.
- **After a restart** the program reads back what it needs. What it writes from then on counts, even if it isn't quite warm yet.
- **Planned work on the server** is done on Tuesdays between 13 and 16 UTC, or at any time if it is urgent for safety. Its security updates may restart it by themselves, at 09:30 UTC at the earliest, for a few minutes. None of it is ever moved because of the weather, in neither direction, and all of it counts as missed time.
- Beside the result stands a second count of only the hours in which it was running, with the share of time it ran. **It decides nothing.**

## 6. What makes a version pass
All of this, for each version by itself, strong level:
1. **The four limits of `RULES.md`, with the live marks:** at least 25 of 100 right with the low end at 18 or more; at least 20 of 100 tornadoes and 40 of 100 of EF2 and stronger found; more right marks than ProbTor (both ways) and TVS at the same number of marks, whole range above zero; at least a tenth of its right marks before a warning or without one.
2. **At least 90 of 100 as many right marks as the frozen program has on the same days from the archives,** outages and late grids included, although the archive knows a little more than anybody could live. This is the point the live run is for.
3. **The book is whole:** no break in the chain, the public checksums fit, and at least 95 of 100 calculations are covered by a stamp within 25 minutes.

**The first point is expected to be met, and proves little by itself:** February to June has many tornadoes, and in stormy times version 1 meets the four limits in about 99 of 100 made-up blocks (`LEDGER.md`). A miss there would be a surprise and is told as one.

| | From the archives: limits met | missed |
|---|---|---|
| **Live: passed** | "It held on a whole spring, and the marks were there in time." | Both are told; no claim |
| **Live: missed** | "It held from the archives, but not live", with the reason. It isn't shown to anybody as proven | "It didn't hold" |

**Counted once,** by the keeper, when Storm Events is complete for the last day, about October 2027. No provisional count.

## 7. If something breaks on the way
- **The models, the levels and the formulas never change.** A version that is changed there is another one and not in this proof.
- **The program around them may be repaired** if it crashes, hangs or reads a source wrongly. Before it goes on, a replay of an open day has to give the same chances as before, and its new checksum and the reason go public. What was written before stays as it is. The reason is never how the marks look, and nobody looks at them to find it.
- Whoever repairs gets the error's text without place, storm, time of the storm, or number of marks.

## 8. Nobody looks
- Until the count nobody opens the marks: not the owner, not the parent session, not who builds, joins or decides, not who keeps the server, not the keeper. There is no page, no message, and no log line that tells of a mark or a storm.
- **It can't be locked against the one who owns the server,** so this rests on their word. The checksums show whether something was changed, not whether somebody looked. If it happens, the day is written into the ledger and the result says so. The frozen versions can't be bent by it, but "nobody had looked" would no longer be true.
- **The models are public,** so anybody could work out the season's marks for themselves. Those named above don't do that either, and don't read it if somebody publishes it.
- Allowed at any time: whether it runs, since when, whether a source is missing, how far the clock is off, and whether disk and memory are enough.
- Nothing goes into the app from this run, and it isn't used for warnings, notifications or 3D tracking.

## 9. Afterwards
Every file, stamp, mark and tornado is published with the result, right or wrong, so that anybody can count again.

---
*Changes:*
- 2026-12-28 23:51 UTC: part 2 says when a replay passes, and part 6 that late grids are no excuse. Asked for by the joining session, before the keeper had seen a replay of the finished program. Known by then: with an unfinished one 97 (path 1's rows) and 89 of 100 (path 2's) were equal on 2023-03-31, a day with many late grids, and 96 to 100 on two others.
- 2026-12-28 23:52 UTC: part 5 names two more reasons that count as missed time, the app's right of way on the server and restarts for security updates. Asked for by the parent session.
- 2026-12-29 00:12 UTC: part 1 says what happens if there is room for one version only.
- 2026-12-29 00:33 UTC: a stamp counts within 25 minutes instead of 15, because with one of the two services down there is one only every 20 minutes. Known by then: nothing about any live run. Part 2 says which of path 1's rows stand apart, as the joining session read it, and that double grids don't. Known by then: replays of the program before it was finished met the rule (99.4 of 100 rows, 98 and 99 of 100 marks); only the finished one counts.
- 2026-12-29 09:01 UTC: part 2 says what a replay is. Known by then: the finished program's replays of the three days passed on the joining session's machine (99.5 of 100 rows for version 1, 99.4 for version 2, 98 to 100 of 100 marks), and six hours at real speed of 2023-03-31 had 93 and 92 of 100 strong marks of version 2 with a partner, without a lean to either side. The replays that count are the ones on the server.
- 2026-12-29 09:08 UTC: part 8 says that the models are public and what follows from it. The files for building the runner may be public as well; none of their three days is on a secret list.
