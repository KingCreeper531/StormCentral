# A stop for days to come

The models of version 4 were taught on NOAA's files of 2020 to 2025. If NOAA replaces HRRR, MRMS or ProbSevere, our programs may go on without an error and give worse chances. `guard.py` looks before any chance is given. If something is wrong it says so, ends with 3 and gives none.

    KEEP=<private folder> python guard.py score guard-taught.json <models> <fields> <tables> <day> <out>     path 2: check, then score.py unchanged
    KEEP=<private folder> python guard.py check guard-taught.json <tables> <day> [probsevere]                only the check; with ProbSevere for path 1

Days in the order of the calendar, for the check over 28 days. It takes about 15 seconds a day. **What it prints names a number that is off, but no value. The values in KEEP say something about the weather of unseen days: nobody reads them before the count.**

## For a count, only the first half (the keeper's rule, 2026-12-28, `UNSEEN.md` on `tornado-look-test`)
    python guard.py files guard-taught.json <day> probsevere

- On days nobody can have seen, only **what the files say** is asked, by the keeper. A frozen version speaks on every day as it is; its time ends on the last day before NOAA replaces a source it uses, never by weather or by marks.
- **Where the values lie isn't asked there,** and nothing goes into KEEP: a stop for odd weather, even one waved through by hand, would bend the count. So `check` and `score` don't belong into a frozen folder, and not on block 1 either (it has days before ProbSevere 3.0).
- **Both halves are for a live app:** there a wrong stop costs little, and going on with changed files costs a lot.

## What it looks at
- **What the files say about themselves,** against 32 taught days since August 6, 2025, when ProbSevere became version 3.0:
  - HRRR, all 28 runs of a day: how many fields the index lists, name, level and hour of the 21 fields used; of 3 runs also the head of each field (process number, 83 for HRRR; grid; projection; units' tables).
  - MRMS, 4 files a day of each of the 6 products: process number, grid, packing, kind of number.
  - ProbSevere, 4 files: name with version, list of numbers, list of models. Expected is "ProbSevere 3.0".
- **Where the day's values lie,** against 438 taught days: 37 numbers, each by season. A number of the weather may lie farther out than ever by half the taught width, those that say how numbers go together (core's top to smoothed rotation, VIL at 50 dBZ, shear 0 to 1 km to 0 to 6 km and so on) by a quarter of it. Eight of the latter are also followed over 28 days.
- **What is missing:** more than a fifth of the scans, runs or files, or the air for more than a fifth of the places: a stop. Less is told as GAP.

## What it catches (`python test_guard.py <tables> <scratch>`: 20 cases, all good)
- **Real files:** HRRR's version 3 of October 2020, ProbSevere 2 of April 2025, a sample of RRFS put under HRRR's name (process 134, another grid).
- Made up: another process number, CAPE from another layer, more fields, MRMS on another grid, files missing, wrong units, a smoother rotation.

**By the values alone,** if the files said nothing. Each year judged by what the others taught; of 100 days stopped:

| | by the day | with the 28 days |
|---|---|---|
| nothing changed (**false stops**) | 0.5 | 0.5 |
| temperature in Celsius | 100 | 100 |
| rotation's top 0.8 times | 82 | 91 |
| rotation 1.25 times | 1 | 51 |
| rain 3 dBZ stronger | 1 | 42 |
| VIL 1.3 times | 1 | 30 |
| shear in knots | 12 | 13 |
| rotation 1.1 times | 0.5 | 12 |
| CAPE from another layer | 5 | 5 |
| CAPE 0.7 times, turning air 1.25 times, dew point 2 degrees higher | 0.5 | 0.5 |

On the 188 days read for version 2, which taught it nothing, 5 are stopped (values only; no outcome was near). The limits were set after a first look at those days, so that isn't a clean test any more. The taught days lie far apart; with every day read, the 28 days will catch more than this.

## What it doesn't see
- **MRMS doesn't say its version.** The heads were the same on all taught days from 2020 to 2025. MRMS v13 is caught only if it changes grid, packing, process number or the values clearly. **So somebody should read NOAA's service change notices before each run.**
- **A better HRRR under the same number.** From version 3 to 4 the process number stayed 83; only the count of fields changed. A quiet change of its values by a fifth goes through.
- Small changes everywhere, as the last lines of the table show.
- Path 1's other sources (storm lists, raw radar) aren't looked at.

## When it stops
1. **By the files** ("isn't as on the taught days", "missing"): nothing can wave it through. Missing files may still come; run again later. A changed file means that the version ends there or is taught anew, and that is for the keeper and the leading session to say.
2. **By the values:** look at the files' heads and NOAA's notices, never at tornadoes, reports or warnings. If nothing changed it was the weather: run it again with `LOOKED="who, when, why"`; that line is printed with the day. Without a look the day stays without chances and is named as such: **leaving out days for odd weather would bend the count.**
