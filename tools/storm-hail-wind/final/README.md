# The frozen wind version: how to count it after spring 2027

Decided 2026-12-24. What is frozen: commit b088ee5, `frozen.json`. Rule and limits: `RULE.md`, with one change made before any day was counted: **the days are March 1 to June 30, 2027 (all 122), not the 56 secret ones.** Those stay closed for a stronger version.

**When.** Once, when NOAA's Storm Events holds June 2027 whole: usually about three months later, so around October. In July the reports of May and June would still be local ones, which count more and aren't checked (`RULE.md`). In July only step 1 and 2 are done; they look at no report. If somebody counts in July all the same, that is the one count.

**Who.** Not a session that builds a wind model.

## Commands
From `tools/storm-hail-wind`, with Python 3.13 and the packages of `final/packages.txt`; about 10 GB of free disk for the storm tables is plenty.

```
python -c "import datetime as d; print(*[d.date(2027,3,1)+d.timedelta(k) for k in range(122)], sep='\n')" > spring-2027.txt

1. python final/hashes.py check                                  must say: unchanged
2. FINAL=1 python final/changed.py spring-2027.txt <folder>             <folder> holds pwv3_lgb_classifier.pkl from zenodo.org/records/10891478
3. FINAL=1 python final/marks.py spring-2027.txt out.csv 3              about an hour, stop and start again as you like: days already read are kept
4. FINAL=1 python final/judge_wind.py work spring-2027.txt out.csv result.json      once
```
The list of days must not be called `days.txt`: that name is a frozen file, and step 1 would say it changed.

First try steps 3 and 4 on `final/three-days.txt` (without FINAL=1): `result.json` should be close to `final/three-days.json`. If newer packages are used, that shows whether they matter.

The answer is `"shown": true` or `false` in `result.json`. Beside it belong: how many days had local reports (`days_with_local_reports`, should be 0), and what step 2 said. Delete out.csv.storms afterwards.

## What makes the test void
Decided by step 2, **before** step 4. A void test isn't a failed one and isn't a passed one.

| What NOAA could change | How it shows | Then |
|---|---|---|
| Another ProbSevere, 3.1 or 4 | `products` holds another name than "ProbSevere 3.0" | Void if from the first weeks on. If it comes later, only the days before it count, if they are at least 60; the rest is left out before anything is counted |
| The wind model changed silently | ProbWind no longer follows NOAA's published model: correlation under 0.90 (August to December 2025: 0.95) | The same |
| Fields gone, renamed or empty | "fields gone", or a field empty in 20 of 100 storms more than before | The same, if it is one of the fields listed in `changed.py` as USED |
| Another unit or scale | Compare `middle_and_high` in `changed-reference.json`: ten times or a tenth is a change of unit. Spring isn't autumn, so twice as much is weather | The same |
| Files missing | `days_with_gaps`: days with under 90 of 100 files | Not void. Both sides miss the same files; name the days |
| Files late | – | Not void. Every file counts from its real upload, for both sides |
| Storm Events changed its rule for wind | Far more or fewer wind entries than the 60,000 on 1,160 days before | Not void, both use the same reports; say it |

A change that happened **before** March 2027 also shows in step 2, because the reference is from 2025. Nothing of 2026 was looked at here: those days are closed.

## What may not happen
No change to a file in `frozen.json`. No second count with other levels, distances or days. No look at reports of these days before step 4.
