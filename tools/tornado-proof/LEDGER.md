# Who used which days

Kept by the keeper of the proof blocks. Newest first.

| When (UTC) | Who | What | Days | Outcome |
|---|---|---|---|---|
| 2026-12-24 21:08 | Hail and wind path (branch storm-ai-hail-wind, not pushed yet) | Days given for hail and damaging wind, nothing counted yet | To learn and choose: up to 1,160 open days of 2021 to 2025, 75 of them since ProbSevere's version 3; its exact list follows on its branch. For one test: 56 secret days outside the blocks (RULES.md) | Open |
| 2026-12-24 20:40 | keeper (WIDER.md; rule and code 63469d1a, 01ed210a before the count) | Asked by the parent session: in a line of storms, a stretch of 50 km instead of a point? One setting, one try | Path 1 on 128 newer open days, path 2 on 44 others. The 71 days that gave the idea were only for trying out the code | No, for both: at the same ground 129 tornadoes found instead of 172, a day -0.33 [99%: -0.61 to -0.13]; path 2 52 instead of 70. Marks stay points |
| 2026-12-24 20:13 | tornado-missed, last count (b5c82d40) | Are marks 10 to 25 km from a missed tornado more than chance? Explains only; rule pushed at 20:12, before the count | The same 71 open days | Yes: 18 of 110 missed lines, 0.2 expected with swapped hours, and 5.4 times [3.4 to 15.5] as many marks for the same area as 25 to 40 km out. The tornado lies as often left as right of them, so no fixed shift helps. That 5 of the 18 marks are right about another tornado was added afterwards |
| 2026-12-24 20:11 | tornado-ai-2, idea 6, try 5 of 10 (f2cb3bc0) | **Rule only, no result yet:** network and rotation read, and "right" learned, at the tornado's usual place as well | One version chosen on the 140 newer days, counted once on about 280 others. The number: right marks at 2.7 a day against net-line, both at the better place | Fits GAIN.md. The same 280 days first get the test named before (net-line against the same without the network) |
| 2026-12-24 20:15 | tornado-low-wind (198a3463, 1b0286ee) | Gate: does the measured wind below 1 km say anything new beside path 2's chance? | 57 open days with tornadoes, then 34 others for one count of the best of the four numbers. None is a compare or closed day | **No, stopped by its own rule.** Helicity and shear 48 to 52 of 100 pairs (50 says nothing). The angle between inflow and shear had 53.1 [49.8 to 56.7]; on the 34 days, by a rule pushed before (eb532457), 52.5 [46.9 to 57.9]. A small use isn't ruled out. An early look at 13 of the 57 days by mistake is written down there; no idea was run with trees, nothing goes into the joined version |
| 2026-12-24 20:02 | tornado-far (6161a64a) | Extra looks for storms the nearest radar can't see well: six ideas, all written down before their results; one test, committed before the count | Ideas on 60, the test on the other 80 of path 1's 140 newer days. All 140 are now used by this session | No gain: 95 right marks to 92 at 2.7 a day, 99% -6 to 15 |
| 2026-12-24 19:37 | tornado-missed (branch tornado-sky) | Which tornadoes do both older paths miss, and why? Explains only, nothing is learned or chosen | The 71 open days that both paths have scored | Done (fde88dcf): 337 of 459 missed by both, 96 of them without a trace (28 of 100 [23 to 36]; between 21 and 39 depending on what counts as unusual). Main level named beforehand; the comparison with strong storms, the results without the big days and the reasons for missing were added after the first result. An idea that comes out of it is decided on other days |
| 2026-12-24 19:26 | tornado-sky, 459b274c | Gate: do eight lightning and cloud-top numbers say anything new beside path 2's chance? | 60 open days with tornadoes (`tools/tornado-sky/days.txt` there) | No. Afterwards 7 checks of the same numbers (56 looks), which decide nothing. For delays, one hour of file names and upload times of the closed day 2025-06-10 was listed; nothing was opened, so the day stays in the exam |
| 2026-12-24 10:41 | Rotation check (branch storm-twins, 6c5bd71e) | Level for a Level 2 rotation check on ProbTor marks | 150 free days, none of them a compare day (`tools/rotation-check/level-days.txt` there) | Stopped by its own rule: 14.4% of the wrong marks gone, 25% needed. Compare days not opened |
| 2026-12-24 02:54 | TVS rule with ProbSevere (`../tornado-look/RESULT.md`) | One test on fresh days | 377 free days (`../tornado-look/tvs-rule-days.json`) | Limits met, but hardly tested on the new ProbSevere. Next test on the days of 2026 in the first block |
| 2026-12-24 01:27 | Version 1, TorNet network | Its proof | 60 random days and 332 days of 800 tornadoes (`../tornado-look/used-days.json`) | Not good enough |

**Proof blocks 1 to 3:** unopened.

## How often the compare days have been looked at
Counted from the logs of the sessions on 2026-12-24 at 18:47 UTC. A "look" is one occasion, a "version" one model or setting whose result on these days was seen.

| Session | Looks | Versions seen | On how many of the 200 | What it did with them |
|---|---|---|---|---|
| tornado-ai-2 | 5 | about 11 | 72, later 198 | Round 3: the best of five ways and its level were picked on them |
| tornado-early | about 10 | about 16 (its own count) | 28, 40, later 80 | The 80 were also among the 200 days by which ideas were kept or dropped |
| keeper (this branch) | 3 | 2 | 72 | ProbTor and version 1 only, to test the judge |
| rotation check | 0 | 0 | 0 | Not opened |
| tornado-together | **1 of 5** | 3 (each path alone, and the plain union) | 79 that both paths have scored | How different the two paths are; nothing chosen by it. Counted twice on one occasion after a loader mistake. The same comparison with tornado-early's corrected table belongs to this look, if nothing else in it changes |

**In all: about 19 looks, about 30 versions.** So these days are for comparing, not for proving (GAIN.md).

## Closed days of the builders
120 free days (`closed-days.txt` on tornado-early and tornado-ai-2, the same list). None is a compare day. tornado-early has read none of them. tornado-ai-2 had learned from the 65 before 2023, so only the **55 of 2023 to 2025** count as an exam. Not used yet.

## Code read for leaks
| When (UTC) | Branch and commit | Result |
|---|---|---|
| 2026-12-24 18:51 | tornado-ai-2, 834727c0 | No leak in time found: lists, ProbSevere files, looks and chances use only what was there. Folds keep 3 days apart. Numbers not counted again yet |
| 2026-12-24 18:51 | tornado-early, c5ecc36d | One leak in time: MRMS files that came 30 minutes or more late count as 2 minutes late (`grids.py`). 12 of the 112 days read since 2023, with 100 of 753 tornadoes, most of them in June 2025. And `ready` looks only at the newest files, not at late ones of the 40 minutes before (0.5% of the steps). Fixed on 2026-12-24, 19:05 UTC (27 of its 285 days changed); its new count is running |
| 2026-12-24 19:20 | tornado-far, f12d07c7 | No leak in time found: every scan counts from its real upload, folds as in path 1, "far" by the storm's place at the time. The last count is planned on 140 days, 60 of which chose the ideas: to be decided on other days |
| 2026-12-24 19:20 | tornado-together, e30fb0c3 | No leak found. Closed days are dropped while loading, rows whose mere presence would tell the truth are left out, folds are the paths' own. Rules were committed before their results |
| 2026-12-24 20:05 | tornado-far, 6161a64a | The log of the final count read. The test was decided by days that hadn't chosen anything, and both sides stood at the same places. The no is sound for what was tried. One reason why little came out: the rotation was read around the listed place, not where the tornado usually is |
| 2026-12-24 20:14 | tornado-low-wind, 198a3463 | No leak found: a profile counts from its real upload, a station 10 minutes after its report (assumed, and said so), and only rows before the tornado are compared. Nothing found that could hide an effect either: the wind agrees with a forecast model at 724 radars, and unmatched it points the right way. The gate could see middling effects, not small ones, and it only tried the nearest profile, not one picked for the storm. The last count (1b0286ee) changed the log only |
| 2026-12-24 20:14 | tornado-together, 76644ffe | What is new since e30fb0c3 read: no leak. Path 1's places are moved once, by the judge's own function; its tables still hold the listed places, so they can't be moved twice. The far radars stay out. Nothing counted on the 42 shared days yet |
| 2026-12-24 19:28 | tornado-sky, 459b274c | Its gate says no, and the no is sound: no mistake found in time, place or motion that could hide an effect, and the plan was pushed before the result. It could have seen middling effects, not small ones. No idea used, no mark counted |

## Counted again by the keeper
2026-12-24, 19:15 UTC, from the rows on `tornado-tables`, own tables, judge version 4, only open days that aren't compare days. These days are richer in tornadoes than usual, so "right of 100" is higher here than on ordinary days; only the comparison with ProbTor counts.

| Path | Days, tornadoes | Marks a day | Right marks: the builder's log, mine | ProbTor at listed storms, before and at the better place | More a day than the better placed one |
|---|---|---|---|---|---|
| tornado-ai-2 (net-line) | 140, 768 | 2.8 | 158, 159 | 80, 110 | 0.35 [0.19 to 0.54]; without the 3 biggest days 0.26 [0.16 to 0.37] |
| the same at the better place | 140, 768 | 2.8 | –, 178 | 110 | 0.49 [0.27 to 0.75]; 0.39 [0.24 to 0.55] |
| tornado-early (blend, round 11) | 120, 954 | 4.1 | –, 159 | 63, 90 | 0.57 [0.31 to 0.88]; 0.39 [0.21 to 0.58] |

- **Both leads hold,** but 38 of 100 of the first path's lead over ProbTor, and 28 of 100 of the second's, was only ProbTor standing in the wrong place.
- **The leak of tornado-early hardly matters:** with the real upload times it has 158 right marks instead of 159 at 4.1 a day, 238 instead of 241 at 7.9.
