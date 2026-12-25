# The one exam

The 55 closed days of 2023 to 2025 (`../closed-days.txt`), about 126 tornadoes by the keeper's count. No path has learned from them or looked at them. They are opened once for a frozen version, on the parent session's word, and never again for the same one or after small changes (`../../tornado-proof/GAIN.md`).

```
python tools/tornado-ai/exam/exam.py exam <candidate's folder> <work folder> --net <folder with decode.cjs and more.onnx> --once
```

It needs the packages of the candidate's `packages.txt`, those of the common judge (`../../tornado-proof/RULES.md`) and Node. Stopped halfway, the same command goes on. Expected: about 6,000 to 7,000 scans, an hour on 4 cores (by the open days' average, not measured).

## What decides
**PASSED** if the candidate's exam model has more right marks at its strong level than ProbTor at listed storms at the same number of marks. The plain number, no range: that is the rule in GAIN.md, written before. **FAILED** otherwise, a draw included.

It catches a gross mistake, no more. **A pass is not a proof** and is never quoted as one; only a proof block decides about the app.

## What is only shown
- the judge's table: marks a day, right and found out of 100 with 90% ranges, EF2 and stronger, minutes ahead, right marks before a warning or without one; for both levels, ProbTor, TVS and the warnings; with all days and without the biggest
- the differences at the same number of marks, a day, with 90% ranges
- the proof's four limits. Missing one here isn't a fail: 55 days are too few for them

## What guards it
- `exam` runs only if `frozen.json` says "frozen", every file is as it says, `--once` is given, and this version has no `result-….json` here yet
- the candidate's rows are written and their SHA-256 printed **before** anything about tornadoes, warnings or ProbTor's marks is fetched
- `rehearse` refuses every closed day and every day of 2026
- nothing is chosen here: levels and model come from the candidate's folder

## The empty form
```
EXAM
<time>, 55 days, frozen.json <SHA-256> (frozen)
<time>, the candidate's rows are written, SHA-256 <…>; only now the tornadoes

<n> tornadoes, <n> of EF2 and stronger; on <n> days ProbSevere is there

| | marks a day | right of 100 | found of 100 | EF2 and stronger | minutes ahead | right marks before or without a warning |
| Candidate, strong | … [low to high] …
| Candidate, weaker | …
| ProbTor at …%, about as many marks as strong (and weaker) | …
| ProbTor at 30%, all its storms / listed storms | …
| TVS, Tornado warnings | …

At the same number of marks, right marks (90% range of the difference a day):
  strong, ProbTor, listed storms: <ours> to <theirs> of <n> marks; a day <difference> [low, high]      <- this line decides
  … the same for ProbTor at all storms, TVS and the warnings, and for the weaker level

Without the biggest day: the same table
The proof's four limits, only shown

EXAM PASSED (or FAILED): <ours> right marks to ProbTor's <theirs> at listed storms, at the same number of marks, strong level (0.25)
A fail would mean something is really wrong, and a pass is what's expected anyway and proves little.
```
The whole result goes to `result-<first 12 of frozen.json's SHA-256>.json` here, to be committed at once, whatever it says.

## Tried out (2026-12-25, 05:29 to 05:41 UTC)
- **Rehearsal** on ten open days drawn by lot from the 280 that only counted (`ten-open-days.txt`), version 1: 1,237 scans, 12 minutes on 4 cores with all downloads, every part of the table printed. Its numbers say nothing: the exam model has learned from most of these days, and one day holds 37 of the 65 tornadoes. For the exam that means about an hour and a quarter at most.
- **The locks:** without `--once` it stops, a closed day in a rehearsal stops it, both before a folder is made.
- **How often would a model as good as version 1 fail by bad luck?** 4,000 made-up exams of 55 days from the 420 open days that chose nothing: passed in more than 99 of 100, also with only 90 to 165 tornadoes in them; in the middle about 30 right marks to ProbTor's 14. So a fail would mean something is really wrong, and a pass is what is expected anyway: it adds little to what the open days say.
