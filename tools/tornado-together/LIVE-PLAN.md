# Version 2 live, as an experiment somebody has to switch on: the plan

Written 2026-12-28, 21:04 UTC; the keeper's corrections taken in at 21:07 UTC (their conditions: `LIVE.md`, part 10, on tornado-look-test, a proposal until the parent session confirms it). A plan only: nothing is built, rented or running. **Short answer: it fits a small machine of its own for about 9 euros a month. It doesn't fit on our server or on GitHub's free runners. A mark would be on the screen about 8 minutes after the radar scan began, and about 1 minute after the moment the test counted it from.**

## 1. What it needs
Measured on open days of 2023 and 2024. Path 1 (radar, storm lists, ProbSevere) from its live replays, path 2 (NOAA's national grids, weather model) today on one core, four-minute step by step.

| in an hour | quiet (2023-01-26) | busy: 41 to 78 rotating storms at once, middle 59 (2023-04-01, 03:30 to 05 UTC) |
|---|---|---|
| radar scans, both lowest tilts, 6 to 7 MB each | none | 64 scans, 420 MB (the worst hour of that day: 116 scans, 750 MB) |
| national grids: 6 files every 4 minutes | 50 MB | 89 MB |
| weather model: parts of one file an hour | 25 MB | 25 MB |
| storm lists, asked for every 2 minutes | about 12 MB | more, not measured |
| **together** | **about 90 MB** | **about 550 MB, at worst 900** |
| processor, one core | under 1 minute | about 3 minutes, at worst 5 |

- **Memory: up to 2.05 GB, measured together** (2026-12-29, three whole open days, the highest on 2023-03-31; 1.9 and 1.7 GB on the other two). It was 3.5 GB before earlier grids were packed, only one fold's models were loaded and the weather model's run went to the disk; the saving cost no mark. So 4 GB is enough for this program alone on a machine, and 8 GB leaves room for other work.
- **A month:** 65 GB at least, up to 10 GB more for a very stormy day.
- *Not measured:* path 2's tracking and its air values as a live step, and the live stores on a storm day.

| Where | Fits? |
|---|---|
| **Our server** (2 cores, 3.7 GB, no swap) | **No.** The processor would do, the memory won't: the app, its builds, the forecast, the radar mosaic (up to 600 MB) and the next-hour map (up to 700 MB) are there already. If memory ran out, the warnings would be hit |
| **GitHub's free runners** | **No.** [A job ends after 6 hours](https://docs.github.com/en/actions/reference/limits), [timed runs come every 5 minutes at best, late or not at all under load](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows), and [the terms rule out use as part of a serverless application](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features) |
| **A machine of its own** | **Yes.** 2 cores and 4 GB, about 6 euros a month, is the smallest, and on the stormiest of three open days memory stayed at 2.05 GB (2026-12-29). Six hours at real speed on the machine it was built on: every answer in time, at most 2,178 MB, and 93 of 100 strong marks with a partner in the frozen version's (tornado-live/SERVER.md). On a rented machine it hasn't been tried. **4 cores and 8 GB, about 9 euros,** is the one to plan with |

Prices for Hetzner's CX23 and CX33 with an address, without tax, from [a price list](https://www.eucloudcost.com/providers/hetzner/) and [a report on June's increase](https://aihostinglab.com/providers/hetzner/price-increase-2026/), not from the provider's own page: to be checked there first.

## 2. How late a mark would be

| | middle | slow (9 of 10 are faster) |
|---|---|---|
| radar scan begins → its storm list is read | 6.4 min | 8.5 min |
| wait for the next ProbSevere file, which starts a calculation | 1 min | 2 min |
| calculation | 5 s | 20 s |
| on the screen, if the app asks once a minute | 0.5 min | 1 min |
| **scan → screen** | **about 8 min** | **about 12 min** |

- The grids are faster (complete 1.5 minutes after their time, 2 at most) but bring something new only every 4 minutes.
- **The half hour begins with the calculation,** and the test already counted the wait before it. New is only the way to the screen: about 1 minute of the 30.
- **What that means for a person:** in the final test, of the tornadoes that version 2 found, the middle one had its first right mark 5 minutes before touchdown. On a screen that is about 4. In 70 of its 166 right marks the tornado was already down or over. For the tornadoes the warnings found, counted the same way, it was 7.5 minutes.

## 3. When it must show nothing
**Rule: a mark is on the screen only while everything it was tested with is there.** Otherwise all marks go at once, and one sentence stands there: "The experiment isn't running (since 21:14). This says nothing about the weather. Warnings are shown as always."

| What happens | Then |
|---|---|
| no new calculation for 6 minutes (the longest gap in the six-hour try was 5). This is ProbSevere's limit too: only a new file of it starts a calculation | nothing. The app decides by the time in the file, so a dead machine can't leave old marks standing |
| national grids older than 12 minutes, or the weather model's run older than 4 hours | nothing. Version 2 would go on with path 1 alone, and that isn't what was tested as version 2 |
| no storm list from any radar for 15 minutes, or more than half of the wanted scans failed in 10 minutes | nothing |
| one radar silent | its storms get no mark, and the map says that the experiment doesn't see there |
| a start or restart | nothing for 30 minutes. Reading back 2 hours took 72 seconds for path 1, but its chances were all the same again only after 30 minutes. Path 2 (2026-12-29, 2025-04-17 only): with its kept state its chances are the same at once, to the last digit, 20 minutes after a stop. Without it, two hours read back, some were off in the first hour (at most 0.26) and a few places later |
| the clock is off by more than 5 seconds, a checksum differs, or NOAA replaces a source | nothing until a person has looked |

**After a silence** a mark comes back only with its old beginning, and only within its 30 minutes. A silence of more than 30 minutes is a restart.

"No mark" and "not running" must never look alike. The limits are proposals. They are fixed before the first day by how often they would have struck on open days, without looking at any tornado.

## 4. The same as the frozen version, and the closed days
**Before it starts,** on open days only: three whole days, one of them very stormy, replayed at real speed on the rented machine. Each mark is laid beside the frozen program's, and each difference is named. Path 1's loop reached 99.6 of 100 equal chances. Two differences are known: the frozen program takes a radar as working if it has a scan up to 20 minutes later, which nobody can know live, and about a quarter of the storm lists come later than it assumes.

**While it runs:** each calculation is written down at once with its files and checksums, one chained to the next. Once a week a program compares three hours, drawn by lot among those with enough rotating storms (over the whole week nearly all hours are empty, and empty is always equal). It tells the keeper only "enough" or "too few" storms and the shares:
- **(a) the frozen program with the files that the live run says it had, at those times.** At least 99 of 100 chances equal, and every mark. Only this one can stop the run.
- **(b) the frozen program on the archives, as in the test.** Only reported: live lists really do come later than the test assumes, so it can't be fully equal. What is normal for it is measured on open days first.

A changed live program gets a new checksum and a written reason, never "how it did".

**The live run is not version 2's test.** That stays the frozen program on the archives, counted once in October 2027. No result of the live run changes it.

**The closed days are the hard part:** every day since December 24 is closed to all who build, and a live map shows exactly those days.
- Nobody who builds, joins or keeps a tornado model, or decides about its versions, opens the live page, its files or its logs, or is told how it did. If something breaks, they get the error, times and sizes only, no place and no storm.
- Screens are built and tested with a replay of a day from `version-2/open-days.txt`, marked as one.
- Whoever watches the marks tells the builders nothing about them, not even "it was good yesterday".
- Marks are told apart from the record: no page counts hits before October 2027.
- Marks stay out of the time slider, replays, saved pictures, posts, notifications and the pictures on air.
- How many people had it on is kept for each day, the number only: a mark that is seen makes people look, and a tornado that somebody looks for is found more often. That could help version 2 against version 1 in October 2027, and the result will name it.
- If a builder does see something, the day is named to the keeper. The frozen versions can't be bent by it, a later version can.

## 5. The words beside a mark
> **Experiment. Not a warning.**
> A computer sees signs that a tornado may be on the ground or come within 10 km of this storm in the next 30 minutes. **About 6 of 10 such marks are wrong.** About 3 of 4 tornadoes get no mark, so no mark doesn't mean you're safe. **Follow the warnings of the National Weather Service.**

- From the final test of 170 days: 42 of 100 marks right (90% range 37 to 46), 25 of 100 tornadoes found. **On 55 calmer days 32 of 100 were right,** so on ordinary days nearly 7 of 10 are wrong. That belongs into the "more" text.
- Off for everybody until switched on, with these words first. No notification, no sound, no "tornado" in a headline, no warning colour, never above or in place of a warning. **Only the strong level is shown,** the one the four limits were judged on, and no chance in percent.
- No live 3D tracking.

## What would have to be built, in this order
1. Path 2 as a live step beside path 1's loop (`../tornado-live`), and the join; memory measured together. **Done 2026-12-29** (`../tornado-live/proof.py`, built for the hidden proof).
2. The replays of part 4. If they don't match, it ends here.
3. The machine, only with the owner's yes; one week with nothing shown and only times, sizes and errors kept.
4. The switch, the words and the "isn't running" sentence in the app, by somebody who doesn't build the model.
5. The keeper's yes, then the first day.
