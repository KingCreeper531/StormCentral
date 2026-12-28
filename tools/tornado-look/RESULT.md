# Tornado network test: the result

**Not good enough for a visible setting.** The published TorNet network was tested on 60 random days and 800 random tornadoes of 2023 to 2026. Its strong level misses all four limits that were set before the test.

**A mark built on the radars' storm list can find about half of all tornadoes at most.** Only 459 of the 800 tornadoes (57 of 100) ever had a storm with rotation rank 5 or more, or a TVS, within 10 km. On the choice days it was 92 of 178.

**Second question: yes, with little gain.** The network can make the TVS marker somewhat more honest: 5.1 of 100 right becomes 8.9, with 4 of 100 right marks lost. More than 90 of 100 would still be wrong.

**Corrected on 2026-12-24 at 05:50 UTC.** ProbTor had an unfair head start in the first version of this page: it was counted at storms up to 17 minutes before the radars' storm list that names them could have been read. Without that it is 7 minutes ahead instead of 10 and finds 30 of 100 tornadoes instead of 33. The verdict on the network stays the same. The numbers below are the corrected ones; both versions are in `probtor-readable.json`.

## The proof
Marks a day and "right" come from the 60 random days (14,089 storms, 204 tornadoes). "Found" and "minutes ahead" come from the 800 drawn tornadoes (79 of EF2 and stronger). 90% ranges in brackets.

| | marks a day | right of 100 | found of 100 | EF2 and stronger found of 100 | minutes ahead (middle) |
|---|---|---|---|---|---|
| Network, strong (0.78) | 2.7 | 30.8 [11.2 to 48.7] | 19.2 [16.6 to 22.0] | 49.4 | -0.7 (after it began) |
| Network, weaker (0.18, two scans in a row) | 7.5 | 13.4 [5.2 to 23.6] | 26.0 [23.1 to 28.9] | 54.4 | 3.3 |
| ProbTor at 30% | 11.1 | 13.9 [6.2 to 21.8] | 30.4 [26.8 to 33.9] | 54.4 | 7.3 |
| TVS | 24.2 | 5.1 [2.4 to 8.4] | 26.1 [23.4 to 28.7] | 46.8 | 5.9 |
| Tornado warnings | 7.4 | 34.4 [23.5 to 41.2] | 43.2 [39.9 to 46.6] | 65.8 | 9.0 |

"Found" for warnings is low because all sources are only looked at on storms of the list.

### The limits, strong level

| Limit | Result | Met |
|---|---|---|
| 1. At least 25 of 100 right, low end at 18 or more | 30.8, low end 11.2 | no |
| 2. At least 20 of 100 found, and 40 of EF2 and stronger | 19.2 and 49.4 | no, just short |
| 3a. More right marks than ProbTor at the same number of marks | 49 against 51; difference a day -0.03 [-0.23 to 0.22] | no |
| 3b. The same against TVS | 92 against 74; difference a day 0.31 [-0.05 to 0.78] | no |
| 4. At least 10% of its right marks before the warning or without one | 1 of 49 (2%) | no |

The weaker level doesn't pass either. At the same number of marks it has 60 right ones and ProbTor 80.

### What decides it
- **It comes too late.** Of its 49 right marks, 48 came when a tornado warning was already in effect. Half of the tornadoes it finds had begun before the mark. ProbTor's middle value is 7 minutes ahead.
- **One day carries the good number.** On 2024-04-26, a large outbreak, the network had 29 of its 49 right marks. Without that day it is right in 16.5 of 100 (8.7 to 26.8).
- **Another threshold wouldn't have helped.** Looked at afterwards: at no threshold is the low end of "right" above 13.
- **An own network of the same kind isn't worth training on this result.** Being a little better at the same moment doesn't make it earlier than the warnings.

## Second question: the TVS marker
A TVS mark is lowered (shown weaker or left out) when the network's score for the storm is below 0.012. It is never lowered under a tornado warning or without a score.

| 60 random days | before | after |
|---|---|---|
| Marks a day | 24.2 | 13.4 |
| Right of 100 | 5.1 [2.4 to 8.4] | 8.9 [4.4 to 13.9] |
| Right marks | 74 | 71 |

| Limit | Result | Met |
|---|---|---|
| 1. At most 5 of 100 right marks lost, random days | 3 of 74 (4.1) [0 to 7.7] | yes |
| 2. The same at the 800 tornadoes | 10 of 260 (3.8) [2.1 to 5.8] | yes |
| 3. At least a third of the wrong marks lowered, right of 100 rises | 47 of 100; rise 3.8 [1.9 to 5.7] | yes |

**It holds as the rules define it.** But the ranges of the lost marks reach above 5, so the true loss could be a little higher than allowed.

- **Lost on the random days:** three marks, for one EF1 and two of unknown strength. For two of these tornadoes no right mark was left (EF1, unknown).
- **Lost at the 800 tornadoes:** ten marks, for six EF0, three EF1 and one EF2 (Harper County, Kansas, 2024-05-26 UTC, 26 minutes before it began). Five tornadoes had no right mark left: two EF0, two EF1 and that EF2.
- **What it would cost:** a network file of 19 MB, and the raw radar file, two KDP files and two velocity files for every scan with a TVS.
- **ProbTor instead of the network:** see the second look below.

**When it was frozen.** This question came after the first one was frozen. The proof began on 2026-12-23 at 23:45 UTC. The question was read at 23:48, when 651 radar volumes of early 2023 had been through the network, and frozen on 2026-12-24 at 00:01 UTC, when 2,787 had been. No person and no script had read or counted any of those scores by then. The threshold comes from the choice days alone.

## A second look: ProbTor instead of the network
**Not as it stands.** This is not a proof, because the proof days were already open (`RULES-TVS-PROBTOR.md`). The threshold came from the choice days again: a TVS mark is lowered when ProbTor is 0% at the storm.

| | network below 0.012 | ProbTor 0% |
|---|---|---|
| Marks a day, 60 random days (24.2 before) | 13.4 | 12.3 |
| Right of 100 (5.1 before) | 8.9 [4.4 to 13.9] | 9.9 [4.9 to 15.5] |
| Right marks lost, random days | 3 of 74 (4.1) | 1 of 74 (1.4) |
| Right marks lost, 800 tornadoes | 10 of 260 (3.8) [2.1 to 5.8] | **20 of 260 (7.7) [4.9 to 10.9]** |

- **It misses one limit:** at most 5 of 100 right marks may be lost, and at the 800 tornadoes it is 7.7. Lost there: five EF0, twelve EF1 and three EF2 marks. Sixteen tornadoes had no right mark left, three of them EF2.
- **Why:** 17 of those 20 storms had no ProbSevere object within 5 km. For 11 of them the nearest one was 5 to 9 km away with a ProbTor of 12% to 86%. So the 5 km are the weak point, more than ProbTor itself.
- **What could be tried:** also counting objects up to 10 km away. That idea comes from looking at these days, so it needs new ones. It needs no network and no radar files.
- **For the first question** the same 5 km may have made ProbTor look a little worse than it is, while its head start made it look better (see the correction at the top). The network failed either way.

## A third look: ProbTor within 10 km, and no storm near means "stays strong"
**No, and it ended on the choice days** (`RULES-TVS-PROBTOR-2.md`). With a storm needed within 10 km to weaken a mark, only 12 of 100 wrong marks could be weakened without losing right ones. The rule asked for at least a third, so nothing was frozen and the fresh days weren't opened.

- **Where the gain went:** 556 of the 1,542 TVS marks of the choice days had a ProbSevere file, but no outlined storm within 10 km (warnings aside). Not one of the 556 was right. The rule kept them all strong.
- **What that suggests:** a file that shows no storm near a TVS is a sign in itself, unlike a file that is late or missing. If it counted like 0%, 49 of 100 wrong marks would be weakened and none of the 32 right ones, on these same days. That is an idea from the choice days, not a result. It was tested next, below.

## The TVS rule with ProbSevere, tested on fresh days
**It holds, now also with the ProbSevere of today:** see "The next test" below, counted on 2026-12-28. What follows was written before that. It held as written on the fresh days, but not yet for the new ProbSevere. The rule (`RULES-TVS-PROBTOR-3.md`, frozen 2026-12-24 at 02:07 UTC, before any fresh day was opened): a TVS mark is shown weaker when the newest ProbSevere file, at most 10 minutes old, shows no storm within 10 km of it, or ProbTor there is 0%. It stays strong without such a file and under a tornado warning.

| 100 random days of 2021 and 2022 | before | after (strong marks) |
|---|---|---|
| Marks a day | 21.7 | 11.9 |
| Right of 100 | 2.4 [1.6 to 3.3] | 4.3 [2.8 to 6.2] |
| Right marks | 52 | 51 |

| Limit | Result | Met |
|---|---|---|
| 1. At most 5 of 100 right marks weakened, random days | 1 of 52 (1.9) [0 to 6.2] | yes |
| 2. The same at 800 tornadoes, upper end at most 7 | 5 of 193 (2.6) [1.0 to 4.5] | yes |
| 3. At least a third of the wrong marks weakened, right of 100 rises | 46.5 of 100; rise 1.9 [1.2 to 3.0] | yes |

Of the 986 weakened marks of the random days one was right.

**What spoke against building it then**
- **The new version of ProbSevere is hardly tested.** NOAA replaced it on 2025-08-05, and everything above comes from the old one. On the fresh days since then there were only 6 right marks, and none was weakened. On 32 days that version 1's proof had already opened it was 3 of 27 (11 of 100) [0 to 25], two of them in one night. Together that is 3 of 33 with the new version against 6 of 245 with the old one. It may be chance, but it can't be called safe.
- **Where a TVS matters most, the rule is weaker.** Most right marks stay strong only because a warning is in effect. Of the right marks without a warning, it weakened 1 of 15 on the random days and 5 of 66 at the 800 tornadoes (7.6 of 100) [2.9 to 12.7].
- **The gain is limited.** Half of the triangles go, but 96 of 100 strong ones would still be wrong.

**Which tornadoes:** on the random days one EF1 (Coconino County, Arizona, ProbTor 0%). At the 800 tornadoes one EF0, two EF1 and two of unknown strength, all with no storm outlined near; no EF2 or stronger.

**Robust to details:** without moving the TVS to the file's time the counts are almost the same (4 instead of 5 lost at the 800 tornadoes). With files read 2 minutes later, as by a server that looks every 2 minutes, the same marks are lost.

**Not tested:** ETVS, TVS from a radar that isn't the nearest or is more than 150 km away, and places outside the 48 states.

### The next test, fixed before it
Written 2026-12-24. The rule isn't built until it has passed this, and it stays frozen as it is (`frozen-tvs-probtor.json`).
- **Days:** the 104 days of 2026 in the first proof block of `../tornado-proof` that is opened for a candidate. All of them have the new ProbSevere.
- **Limits:** the same three. There is no separate draw of 800 tornadoes, so limits 1 and 2 both look at all right marks of these days: at most 5 of 100 weakened, with the upper end of the range at 7 or less.
- **Reported separately:** the right marks without a warning in effect.
- **Few marks:** if there are too few right marks for the range to get below 7, the answer is "not shown", not "passed".
- **No change to the rule after that look.**
- **Two files behind the rule have changed since the freeze:** `prepare.py` and `judge.py` of `../tornado-proof`, in the part for ProbTor at listed storms, which this rule does not use. The count of the fresh days gives exactly the same file with them (`tvs-rule.json`).

### The result of the next test: passed
Counted once on 2026-12-28 at 20:43 UTC on the 104 days of 2026 in block 1 of `../tornado-proof`, with the rule as it was frozen (`tvs_rule_block.py`, numbers in `tvs-rule-block-1.json`). The block's days stay secret until January 31, 2027 at the latest.

| 104 days of 2026, 90% ranges | before | after (strong marks) |
|---|---|---|
| Marks a day | 22.1 | 13.6 |
| Right of 100 | 3.7 [1.7 to 5.6] | 6.0 [3.1 to 8.5] |
| Right marks | 85 | 85 |

| Limit | Result | Met |
|---|---|---|
| 1 and 2. At most 5 of 100 right marks weakened, upper end at most 7 | 0 of 85 | yes |
| 3. At least a third of the wrong marks weakened, right of 100 rises | 40.1 of 100; rise 2.3 [1.2 to 3.1] | yes |

- **None of the 888 weakened marks was right.** Of the 33 right marks without a warning none was weakened either.
- **A zero isn't a promise.** Drawn again, 0 of 85 always gives 0, so the range says nothing here. For 85 marks that have nothing to do with each other the true share would be below 3.5 of 100 (95% sure). But they stand on only 22 days, 46 of them on three, so it could be higher.
- **Looked at afterwards:** the frozen rule asks for a tornado within 10 km of the storm's listed place. The judge now asks at the place where the tornado usually is, 5 km behind it. Counted that way 1 of 99 right marks is weakened, and it had no warning.
- **All days with the new ProbSevere together:** 3 of 118 right marks weakened (the 33 of before and these 85).
- **What stays:** 94 of 100 strong triangles would still be wrong. The rule makes the marker quieter, not good.

**It may be built,** decided by the parent session on 2026-12-28, 20:57 UTC: as "smaller and lighter, never hidden", with the words that say why. What a builder needs, with a reference program and ten made-up cases: [`tvs-rule-app/`](tvs-rule-app/README.md).

### What the files are like
- **Size:** 181 kB in the middle and 488 kB at the 90% mark from September to December 2026; 358 and 770 kB from April to August, at most 1.6 MB. About 0.3 GB a day in the storm season.
- **Reading:** 1 to 3 ms on one core in Node, and 6 to 16 ms to compare 60 triangles. Only outlines and ProbTor are 8 to 21 kB compressed.
- **There and on time (September 1 to December 22, 2026):** 99.8% of the files. They come 110 seconds after their time in the middle, 147 at the 90% mark. The newest one was older than 10 minutes 0.5% of the time, in 92 gaps on 45 days; the longest lasted 86 minutes.

## How it was done
- **Choice days:** 72 of the official test days of 2021 and 2022. Everything was chosen there and frozen (`frozen.json`, `frozen-tvs.json`, each with its hash) before any proof score was read.
- **Step A, the same network:** the rebuilt network gives the same scores as the original, at most 0.0000002 apart. 4,665,409 parameters.
- **Step B, the same input:** 7,031 official test samples, 271 of them with a tornado. AUC .878 with TorNet's own input and .879 with ours; the published value is .876. The rule for this step was changed once, before any choice day was scored (RULES.md, Amendments).
- **Step C, quick stop:** not stopped. At 20 of 100 found the network had 12.8 of 100 right, ProbTor 11.1 (with the head start corrected at the top). No threshold met all limits on the choice days either.
- **The network does work.** On the choice days it separates storms with a tornado within 10 km from the others with an AUC of .96. Tornadoes are just so rare among rotating storms that most marks are still wrong.
- **A second, separately written count** of the strong level (`recount.py`) gave the same 159 marks and 49 right ones.

## What surprised
- **The app's own velocity unfolding** puts 3 of 100 gates a fold off, counted on 40 tornadic samples. With the weather service's unfolded velocity as a guide it is 0.1 of 100. This also matters for the app's velocity picture.
- **Nine of 40 tornadic samples** still scored more than 0.02 away from TorNet's own input with that guide, because a few dozen gates differ. Four of them come from holes in TorNet's velocity. Where the folds disagree, it is about even who is right.
- **TorNet's grid** lies one gate (250 m) off, and its KDP about 2 km off the other channels. Our input copies both.
- **TVS did better on the proof days** than on the choice days (5.1 against 2.5 of 100), mostly because of the outbreak day. Without that day it is 3.3.

## The velocity guide
- **Products:** N0G (0.5°) and NAG (0.9°), and before them N0U and NAU.
- **In the bucket since:** N0U and NAU from March 30 to 31, 2020. N0G and NAG from about February to March 2022.
- **Where it has no value** within a gate or a radial, the app's own unfolding stands.
- **Without a file** there is no mark, and the scan counts as missed. That was 3 of 23,321 volumes in the proof. Another 17 couldn't be decoded.

## What couldn't be checked
- Which years the weights were trained on. The model card doesn't say. The proof only uses 2023 and newer.
- When the storm lists really arrived. The slow end, 7 minutes, is used throughout.
- When ProbSevere files of early 2023 and before were uploaded. That time is lost, so 2 minutes are assumed (2,652 of 47,982 files in the proof).
- The newest tornadoes, September to December 2026: 21 of the 800 are only reports, a point without a track or strength.
- Tornadoes nobody saw. A mark on one of those counts as wrong, for every source alike.
- Whether the network would run fast enough inside the app.

## If someone goes on
- Had it passed, the first thing to try would have been a wider storm list, because of the 43 of 100 tornadoes without a storm on it.
- Any new version needs its own proof days. These have been used; `used-days.json` lists all choice days, proof days and drawn tornadoes.

## Files
- Rules: `RULES.md`, `RULES-TVS.md`. Frozen: `frozen.json`, `frozen-tvs.json` and their `.sha256`.
- Results: `choice-days.json`, `choice-days-tvs.json`, `proof.json`, `proof-tvs.json`, `proof-days.csv` (day by day), `proof-draw.json` (the drawn days and tornadoes), `choice-days-tvs-probtor.json`, `second-look-tvs-probtor.json`, `input-check.json` (step B), `unfolding-samples.csv`.
- Scripts: `proof.py` and `tvs.py` show the order in which everything runs.

Sources: TorNet network and data (MIT Lincoln Laboratory; MIT license, data CC BY 4.0), NOAA Storm Events, NEXRAD Level II and III and ProbSevere (NOAA), storm lists, warnings and reports (Iowa Environmental Mesonet).
