# The candidate "net-line" (prepared, not frozen)

Marks at storms with strong rotation that may bring a tornado within half an hour. Nothing here is in the app.

**How it decides**
1. Storms of the radars' storm lists with rotation rank 3 or more, or a TVS, followed by their motion.
2. `first-….txt`: trees on what the list and NOAA's ProbSevere say about the storm and its last half hour. Learned on 2020 to 2022.
3. Where that chance is 0.01 or more, the TorNet network (MIT license, finished, not learned further here) looks at the two lowest tilts of the nearest radar within 150 km.
4. `second-….json`: seven numbers put together by a logistic regression: the first chance, ProbTor within 10 km, and five values of the network. No warning, report or outcome is read.
5. The mark stands where a listed storm's tornado usually is (the common judge's `at_tornado`).

**Files**

| file | what it is |
|---|---|
| `marks.py` | days in, rows out; see its head |
| `first-exam.txt` | first step (LightGBM) for the exam: 731 days of 2020 to 2022; December 30 and 31, 2022, are left out because an exam day is within 3 days |
| `first-final.txt` | first step for a proof block: all 733 days; the counted one |
| `second-exam.json` | second step for the exam, on the scores of `first-exam.txt`: 366 of the 420 newer days, none within 3 days of an exam day |
| `second-final.json` | second step for a proof block: all 420 |
| `levels.json` | the strong level, 2.7 marks a day, and the weaker one, 5 a day, on the 420 days, each scored by a fold that hasn't learned from it |
| `files.json` | SHA-256 of the two files that aren't in the repository: `decode.cjs` and `more.onnx` |
| `learn.py` | makes the models and the level |
| `three-days/` | three free days (a quiet one without a row, a middle one, the biggest) for the output of the exam model; being made again since its first step changed |
| `packages.txt` | Python packages; besides them Node 20 or newer |

`more.onnx`: `network.py weights.h5 tornet.onnx`, then `v2/scan.py build tornet.onnx more.onnx`. `decode.cjs` is `../../tornado-look/decode.ts` bundled with the app's decoder, as version 1 did it.

**What it learned from and was chosen by:** `../ROUNDS.md` and `../days-used.csv`. In short: way and level of the network's step were chosen on the 198 compare days; the 140 days of `chosen-140.txt` (branch `tornado-tables`) served to try ideas 3, 5 and 6, none of which was kept; the 280 other newer days only counted.

**Time and memory,** measured on 2 cores, whole days with all downloads:

| day | scans | time | most memory |
|---|---|---|---|
| 2023-07-08, a middle one | 137 | 3.2 minutes | 2.0 GB |
| 2023-03-31, the biggest of 140 | about 1,100 | 20.8 minutes | 2.2 GB |

About 2 seconds of one core for a scan. 170 days on 4 cores: about 4 hours and a half by calculation; the keeper allows 6.

**The same as what was counted?** The counted version picked its scans with an older table (before the times were corrected), this one with its own. On the biggest day the scores agree with 0.98 (95 of 100 rows differ by less than 0.03) and there are 100 marks instead of 97. The keeper ran `marks.py` on the three days on another machine and got every row the same, and is checking 40 of the counted days against the counted chances.

**Open before it's frozen:** that check; the 140 days beside the exam days for the final model; the new ProbSevere (since August 2025) has only 37 of the counted days, so its proof needs days with it, or the text has to say "compared with the version used until August 2025"; the 30 seconds of calculation assumed for every mark aren't measured in live use.
