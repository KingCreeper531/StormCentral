# The proof for tornado candidates

Written 2026-12-24, before any candidate was judged. Every candidate for a tornado mark in Storm Central is judged by the same code, on days that nobody who builds one has seen.

## Days
All days run from 12 to 12 UTC and are named after the day they begin on.

- **Off limits** (`off-limits.json`): everything from 2026-01-01 on, and eighteen spans of two weeks in 2023 to 2025. Not for learning, choosing or looking, whatever the source. Two more days on both sides stay clear.
  - *One exception (2026-12-25 13:03 UTC):* airports' daily highs and lows and the forecasts of them say nothing about storms. The session on `question-days-ahead`, which builds no storm model, may read these for January to November 2026, all days or none, for one test of its own. No rain, wind, thunder, warnings, reports or radar. The days stay off limits for everything else.
- **2013 to October 2020** (`RADAR-ONLY.md`, 2026-12-28): no idea for our tornado marks was found or judged on them. 1,396 days are opened once for all radar-only ideas together, 1,444 are held back (`radar-only-days/`). Nobody who builds loads a tornado record, report or warning for them.
- **The app's "past tornadoes" page and layer** (`public/tornadoes`, first on the branch `past-tornadoes-2`, on main since 2026-12-28 17:51 UTC; written here 2026-12-28 11:17 UTC on the parent session's request). Its files are made from NOAA's public record up to the present, so they hold the tornadoes of sealed days. **They are closed to everybody who builds, joins or keeps a tornado model,** and so are the page, its layer and its pictures, on every branch. Git may copy the folder, but nobody of these opens, searches or counts it, and a search through the whole repository leaves it out. Main isn't merged into a research branch. The keeper doesn't open it either: the truth for a count comes only from NOAA's record, through the frozen programs.
- **Free** (`free-days.txt`): 1,552 days from 2020-10-14 to 2025-12-11 for learning and choosing. Version 1's 60 proof days are not among them.
- **Compare days** (`compare-days.txt`): 200 of the free days, the same for every candidate: version 1's 72 choice days and 128 random ones of 2023 to 2025. The number to compare candidates by comes from `judge.py` on these days, each scored by a model that hasn't learned from that day or the 2 days on either side.
- **Proof blocks** (`blocks.json`): three blocks of 170 secret days each, 104 of 2026 and 66 of the closed weeks before, with every season in each. Only their SHA-256 is published. Not every day of the closed time is in a block.
- **The unseen block** (how a frozen version is tested there: `UNSEEN.md`): every day from 2026-12-24 on. It needs no secret, because it hasn't happened yet. It is used last, with at least 150 days. A hidden live run from January 2027 on would use the same days: `LIVE.md` says what it has to store.
- **Drawn twice.** The first hashes (commit a48d24d) were replaced on 2026-12-24 at 02:00 UTC with a new key, before anything was opened: the key had been written into a log that others could have read. The new one is written nowhere. If it is ever lost with the machine it is on, the block is drawn again from the closed days after the candidate is frozen, and the result says so.
- **The blocks are used in the order of their numbers,** the first candidate gets block 1. The keeper knows the lists and may not pick. How likely version 1 is to pass, and what speaks against it, stands in `LEDGER.md` ("Will version 1 pass its block?"); neither is to be quoted without the other.
- *Exception for block 1, 2026-12-28 09:51 UTC, before anything was opened:* version 2 may speak on it beside version 1 if all of it is frozen and checked before the opening (`VERSION-2.md`). Then it is used up for both.
- **Block 2 belongs to nobody again** (2026-12-31 20:26 UTC). It had been kept for version 3, which ended before it was opened (`VERSION-3.md`). It stays shut until the parent session names a candidate with a rule of its own. Block 3 stays shut too.
- **One candidate, one block, once.** After that the block's list is published with its salt, and `draw_blocks.py check` shows that it wasn't changed.

**What isn't untouched.** Version 1 drew 800 tornadoes on 332 days for its proof, and some of those days are in the blocks. Leaving them out would have left one tornado in six and not a single big day. On them version 1 only looked at the storms those tornadoes passed, and no builder has seen more than the totals.

## Hail and wind (2026-12-24)
A session for hail and damaging wind has its own days, so that neither takes from the other.
- **Learning and choosing:** the free days, without the compare days and without the builders' 120 closed days.
- **Its test, once, with a frozen version:** 56 secret days (`hail and wind 1` in `blocks.json`). They are all the closed days since ProbSevere's version 3 (August 5, 2025) that are in no block, plus version 1's random proof days since then, which were only ever used for tornadoes. 42 of them are in 2026, 30 between March and September. No free day is among them.
- **The keeper runs it** and gives back totals only. The list would show which closed days are in a block, so it is published after the three blocks are used.
- Nothing learned from this test goes to a tornado path before the blocks are used.

## Truth
NOAA Storm Events tornadoes in the 48 states, joined over county lines; reports for the months it doesn't have yet. The newest files at the time of the proof, named in the result. As in `../tornado-look/RULES.md`.

## Marks
- A mark begins when a candidate's score for a storm reaches the level, and holds 30 minutes. It moves on with the storm's motion at that moment.
- While it holds, nothing with the same id and nothing within 10 km of its moved place begins another one. Several marks around one storm are one mark.
- **Right:** a tornado within 10 km of the mark's moved place at the same moment, from 5 minutes before to 30 minutes after it begins.
- **Found:** a tornado with at least one right mark. All tornadoes of the days count.
- ProbTor, TVS and warnings go through the same code:
  - **ProbTor, all its storms:** at the middle of each outline.
  - **ProbTor, listed storms:** only at storms of the radars' storm list with strong rotation (version 1's list), the highest value within 10 km. A storm counts from the moment its scan could be read on the list until 20 minutes after the last such scan, at the place and with the motion of that scan. This is the stronger of the two by far. A candidate has to beat both. The storm's place on the list is the middle of its rain, so the mark stands where tornadoes usually are: 5 km behind it and 3.7 km to the right of its motion. The same goes for TVS and warnings.
  - **TVS:** version 1's list, 7.5 minutes after the listed minute.
  - **Warnings:** one mark per tornado warning and listed storm in its first polygon, from its issue.

## What a candidate may know
- Only files that were uploaded before the time of the mark: the upload time in the public store. Where that time is lost (copied later), the time in the name plus the slow end (90% mark) of the usual delay of newer files. A file that is an hour late isn't a copy: it counts from when it came.
- **The radars' storm list** (cells, rotation rank, TVS, motion): 7 minutes after the scan's true start, or 7.5 minutes after the listed minute where only that is known. A storm, its place and its rank count from then on, not before.
- **Raw radar data (Level II)** may count from the live pieces (`unidata-nexrad-level2-chunks`), which aren't kept: the end of the last ray that is used, read from the volume itself, plus 15 seconds. No flat time after the scan's start: the first two tilts take 80 seconds in some scan patterns and 230 in others. Measured on 2026-12-24 on 76 volumes of 19 radars: the slowest piece of a volume came 4 seconds after its last ray in the middle, 13 at the 90% mark.
- On top the time for the calculation: at least 30 seconds, more if it takes longer.
- Never warnings, watches, reports or anything written by a person during the event.
- Scores of version 1's network as an input: for days up to 2022 only on TorNet's test days (the day of the year leaves 17, 18 or 19 when divided by 20). On the others the network may have seen the day.

## Numbers
- Marks a day, right and found out of 100, EF2 and stronger, middle of the minutes ahead, right marks before a warning or without one. With all days and without the biggest one (most tornadoes).
- 90% ranges: blocks of 5 days in a row drawn again, 2,000 times.
- At the same number of marks: ProbTor's threshold is moved to the candidate's number of marks; against TVS and warnings the candidate's own is moved.

## Limits for the strong level, all of them
1. At least 25 of 100 marks right, the low end of the range at 18 or more.
2. At least 20 of 100 tornadoes found, and 40 of 100 of EF2 and stronger.
3. More right marks than ProbTor (both ways) and than TVS at the same number of marks, with the range of each difference above zero.
4. At least 10% of its right marks before a warning or without one.

They are version 1's. Missing one means: not good enough for a visible setting. *(Whether a lower level could be shown as something other than a tornado mark, with limits of its own, is asked in `THREE-TESTS.md`, 3.)* What it does better is reported all the same.

## The second opponent (version 5, 2026-12-25)
Beside ProbTor stands **a rebuild of the published recipe of NOAA's TORP.** The four limits don't change by it. It gets a sentence of its own, "better than our rebuild of TORP's published recipe", with a bar of its own. `TORP.md` is part of these rules: the days, what makes the rebuild faithful and fair, the order, and the only sentences allowed.
- **More right marks at the same number of marks,** the 95% range of the difference above zero, and its middle value also without the three biggest days (`contest.py`).
- **Only a block may say so.** One opening serves both opponents: the same marks of the candidate, counted once.
- On the 420 open days it is counted once before, as a preview. The exam keeps ProbTor as its only condition.
- Neither side changes after the first of these counts.
- **2026-12-25 10:52 UTC: the rebuild isn't faithful, also not after its one repair, so this contest doesn't take place.** Exam and blocks go by the four limits alone. It could still be held against the real TORP (`TORP.md`).

## Handing a candidate over
One folder on its branch, and the commit:
- `marks.py <days.txt> <out.csv>`: fetches what it needs for the days itself, and writes a row whenever it says something about a storm. Columns as in the head of `judge.py`. It has to work for any day from 2023 on, in at most about six hours for 170 days on 4 cores without a graphics card, and only from public sources.
- The model, `levels.json` with `strong` (and `weaker`), a list of the Python packages, and `frozen.json` with the SHA-256 of all of these.
- The output for three free days, so that the run here can be compared.
- What it learned from: days, sources, and every choice that was made by looking at results.

Before the block is opened the keeper looks for leaks. A candidate that is changed after its block needs a new one.

## Using the judge
```
python prepare.py <work> compare-days.txt      once; about half an hour, one storm list per request with a pause
python judge.py <work> compare-days.txt said.csv levels.json out.json
python test_judge.py
python contest.py <work> <days.txt> said.csv rebuild.csv out.json      ours against the rebuild of TORP
python test_contest.py
```
Packages: numpy, pandas, pyarrow, shapely, pyshp, orjson, requests, onnxruntime (only because `../tornado-look` loads it). The code uses `../tornado-look`.
