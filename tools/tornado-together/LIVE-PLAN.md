# Version 2 live, as an experiment somebody has to switch on: the plan

Written 2026-12-28, 21:04 UTC. A plan only: nothing is built, rented or running. **Short answer: it fits a small machine of its own for about 9 euros a month. It doesn't fit on our server or on GitHub's free runners. A mark would be on the screen about 8 minutes after the radar scan began, and about 1 minute after the moment the test counted it from.**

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

- **Memory: up to 3.1 GB.** Path 1 with its decoder 0.95, the grids 1.4, path 2's models 0.76. Each was measured alone; together they haven't been tried.
- **A month:** 65 GB at least, up to 10 GB more for a very stormy day.
- *Not measured:* path 2's tracking and its air values as a live step, and the live stores on a storm day.

| Where | Fits? |
|---|---|
| **Our server** (2 cores, 3.7 GB, no swap) | **No.** The processor would do, the memory won't: the app, its builds, the forecast, the radar mosaic (up to 600 MB) and the next-hour map (up to 700 MB) are there already. If memory ran out, the warnings would be hit |
| **GitHub's free runners** | **No.** [A job ends after 6 hours](https://docs.github.com/en/actions/reference/limits), [timed runs come every 5 minutes at best, late or not at all under load](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows), and [the terms rule out use as part of a serverless application](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features) |
| **A machine of its own** | **Yes.** 2 cores and 4 GB, about 6 euros a month, is the smallest and too tight until a storm day has shown otherwise. **4 cores and 8 GB, about 9 euros,** is the one to plan with |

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
- **What that means for a person:** in the final test the middle right mark of version 2 began 5 minutes before touchdown. On a screen that is about 4. In 70 of its 166 right marks the tornado was already down or over. The warnings, counted the same way, had 7.5 minutes.

## 3. When it must show nothing
**Rule: a mark is on the screen only while everything it was tested with is there.** Otherwise all marks go at once, and one sentence stands there: "The experiment isn't running (since 21:14). This says nothing about the weather. Warnings are shown as always."

| What happens | Then |
|---|---|
| no new calculation for 6 minutes (the longest gap in the six-hour try was 5) | nothing. The app decides by the time in the file, so a dead machine can't leave old marks standing |
| national grids older than 12 minutes, or the weather model's run older than 4 hours | nothing. Version 2 would go on with path 1 alone, and that isn't what was tested as version 2 |
| no storm list from any radar for 15 minutes, or more than half of the wanted scans failed in 10 minutes | nothing |
| one radar silent | its storms get no mark, and the map says that the experiment doesn't see there |
| a start or restart | nothing for 30 minutes. Reading back 2 hours took 72 seconds for path 1, but its chances were all the same again only after 30 minutes |
| the clock is off by more than 5 seconds, a checksum differs, or NOAA replaces a source | nothing until a person has looked |

"No mark" and "not running" must never look alike. The limits are proposals, to be fixed before the first day. How often they would have struck can be counted on open days, without any tornado.

## 4. The same as the frozen version, and the closed days
**Before it starts,** on open days only: three whole days, one of them very stormy, replayed at real speed on the rented machine. Each mark is laid beside the frozen program's, and each difference is named. Path 1's loop reached 99.6 of 100 equal chances. Two differences are known: the frozen program takes a radar as working if it has a scan up to 20 minutes later, which nobody can know live, and about a quarter of the storm lists come later than it assumes.

**While it runs:** each calculation is written down at once with its files and checksums, one chained to the next. Once a week the keeper takes three hours by lot, runs the frozen program on the archives, and compares the marks. Under 99 of 100 equal, it goes off until the reason is known.

**The live run is not version 2's test.** That stays the frozen program on the archives, counted once in October 2027. No result of the live run changes it.

**The closed days are the hard part:** every day since December 24 is closed to all who build, and a live map shows exactly those days.
- Nobody who builds, joins or keeps a tornado model opens the live page, its files or its logs, or is told how it did. If something breaks, they get the error, times and sizes only, no place and no storm.
- Screens are built and tested with a replay of an open day from before 2023, marked as one.
- Whoever watches the marks tells the builders nothing about them, not even "it was good yesterday".
- Marks are told apart from the record: no page counts hits before October 2027.
- If a builder does see something, the day is named to the keeper. The frozen versions can't be bent by it, a later version can.

## 5. The words beside a mark
> **Experiment. Not a warning.**
> A computer sees signs that a tornado may come within 10 km of this storm in the next 30 minutes. **About 6 of 10 such marks are wrong.** About 3 of 4 tornadoes get no mark, so no mark doesn't mean you're safe. **Follow the warnings of the National Weather Service.**

- From the final test of 170 days: 42 of 100 marks right (90% range 37 to 46), 25 of 100 tornadoes found. **On 55 calmer days 32 of 100 were right,** so on ordinary days nearly 7 of 10 are wrong. That belongs into the "more" text.
- Off for everybody until switched on, with these words first. No notification, no sound, no "tornado" in a headline, no warning colour, never above or in place of a warning. No chance in percent: only the two levels were tested.
- No live 3D tracking.

## What would have to be built, in this order
1. Path 2 as a live step beside path 1's loop (`../tornado-live`), and the join; memory measured together.
2. The replays of part 4. If they don't match, it ends here.
3. The machine, only with the owner's yes; one week with nothing shown and only times, sizes and errors kept.
4. The switch, the words and the "isn't running" sentence in the app, by somebody who doesn't build the model.
5. The keeper's yes, then the first day.
