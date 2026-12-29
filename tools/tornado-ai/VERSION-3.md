# Version 3: is there anything really new?

2026-12-29, on paper only. No day was opened for it, nothing learned, no outcome read. The numbers are from the ledger, `where-lost.md`, and the other paths' logs. It replaces the order in `version-3-plan.md`. Where something is a guess, it says so.

## The answer
1. **The storm's surroundings: hardly a chance.** Looked at five times in some form, no gain shown. One form is left (the inflow side, several runs), and it would have to do far better than any air number has.
2. **Many more tornadoes: the only one worth a trial.** Not for the trees, whose learning curves are flat, but for a network that learns from raw scans what comes 3 to 30 minutes later. It has seen only 836 storms with a tornado ahead. Whether it gets better with more can be tested in one or two days **without loading anything new.**
3. **Nothing stronger than both that is only waiting to be built.** What would move the app's standing more than a version 3 is the live proof.

4. **Several models at once with a shared memory (d.):** as models side by side with a judge we have built that three times, without a clear gain. As **one network that learns several things at once** it is new, and I'd try it together with 2.

My guess, not a measurement, that it brings a gain anyone would notice: several aims at once 1 in 4, more tornadoes alone 1 in 5, the surroundings 1 in 15.

**Lower since try 1 (2026-12-29, before tries 2 to 4):** networks A and W hardly find a tornado that the paths miss. So my guess that version 3 passes its brake at all is now **1 in 10,** no longer 1 in 4. That more tornadoes alone point to the size asked for (+14): 1 in 10 (`version-3/MORE-STORMS.md`).

## What a new number has to do
All earlier gates asked for 55 of 100 pairs: at the same chance, does the storm with a tornado ahead have the higher number? `version-3-worth.py` works out on **made-up storms** what that is worth at the marks, if the number is independent of the chance and joined perfectly. Base: 2.7 marks a day, 41 of 100 right, 25 of 100 found, as version 1 roughly stands.

| Pairs won, of 100 | 55 | 58 | 61 | 64 | 67 | 70 | 75 |
|---|---|---|---|---|---|---|---|
| more right marks of 100 | +0.3 | +0.8 | +1.8 | +3.2 | +4.7 | +6.7 | +10.7 |
| more tornado storms found, of 100 | +0.2 | +0.5 | +1.1 | +1.9 | +2.9 | +4.1 | +6.5 |

**So 55 was far too low a bar.** It explains why numbers pass gates and marks stay the same. Something worth weeks needs **64 or more, at the chances where marks begin.** The best there so far is network A with 55.6 (99% 50.0 to 61.7). The table is an upper limit: real numbers overlap with the chance.

**And the prize is smaller than 28 of 100.** `where-lost.md` gives 28 as a ceiling. tornado-early counted how many of the lost tornadoes a forecaster had flagged at least 5 minutes before, most likely from the radar and the day alone, without a report or an earlier tornado nearby: 174 of 1,743, **10 of 100.** That shows what people reach with the same screen, and with many more warnings than we have marks.

## a. The surroundings from the hourly model
| Tried | Result |
|---|---|
| tornado-early, round 3: 55 columns of HRRR air at the storm | +0.1 of 100 right marks (90% -2.7 to 3.6), 100 days |
| tornado-low-wind: measured wind below 1 km, helicity, shear, angle between inflow and shear | 48 to 53 of 100 pairs, stopped |
| `where-lost.md`: helicity 0 to 1 km and shear among 21 inputs | nothing that version 1 doesn't use already |
| tornado-moves: inflow side and neighbours on radar | nothing |
| storm twins, "the air ahead": HRRR helicity on the storm's path 45 minutes on | **never answered:** at most 285 pairs, 292 needed |

- **How much is left?** ProbSevere gives version 1 four kinds of instability, 0-1 km helicity, deep shear, low winds, cloud base, lapse rates and moisture for each storm. Not in it: the lowest 500 m, the share of turning along the inflow, the inflow side instead of the storm's place, and the change in the coming hour.
- **What speaks for it:** published studies of supercells find the lowest 500 m and the inflow side better than what we have (Coffer and others 2025, read by the twins session). They compare storms of many days, though. We already know the day.
- **What speaks against it:** storms of one day share their air, and the model often has storms and edges in the wrong place. The usual HRRR surface files have no helicity of the lowest 500 m; it would have to be worked out from winds at the model's own levels.
- **At most:** 61 of 100 pairs is the most that any single measured number of ours has reached (the updraft column, and that fell to 52 on other days). It would be +1.8 right marks of 100. The air should also help to leave out whole quiet days (52 of 176 wrong marks in tornado-early's map had neither tornado nor warning near), but the 55 columns had that chance and didn't use it.
- **Smallest honest trial:** the six numbers of `version-3-plan.md`, on used days only, same day and within 300 km, **only at chances where marks begin, and 61 of 100 instead of 55,** the 99% range above 55. About 90 GB and 3 hours; with the lowest 500 m perhaps three times that (not checked).
- **Verdict:** only if the machine is idle anyway. One gate, no second form.

## b. Learning from many more tornadoes
**Already tried, and dropped here: more days for the trees.** Path 1: 468 right marks from half of the days, 469 from all. tornado-early at 4 marks a day: 20.3, 21.9, 22.3 and 22.6 of 100 with 200, 285, 368 and 438 days. A model without ProbTor would first lose what ProbTor knows and gain nothing back this way.

**Not tried: more tornadoes for a network that looks at scans.**
- Network A (tornado-ahead) sees three scans over 12 minutes and learned "does one touch down here in 3 to 30 minutes?" from 2020 to 2022, five folds, 836 storms with a yes. That is very little for 264,000 weights.
- Over all rows it won 67 of 100 pairs, the most any idea has reached. Near the marks it stood at 55.6 of 100, and the marks didn't get better (try 8: no). Taking *that* network again would be choosing after looking. A new one, learned on several times as many tornadoes, is another question.
- It needs neither ProbTor nor MRMS, only raw radar and storm lists. So the years before October 2020 can teach it.

**The days** (the keeper decides): `teach` has about 2,100 tornadoes. `first` and `second` of `RADAR-ONLY.md` have 4,841 more, together 3.3 times as many. By its rule they may teach once they have been counted. `held` stays shut.

**Smallest honest trial: the learning curve, first on what is already here.**
- The reading of `teach` that ends today keeps the very pictures network A learns from. **Nothing has to be loaded.**
- The same network, unchanged, learned from an eighth, a quarter, half and all of the learning days, three draws each, always judged on the left-out fold, 3 days clear.
- One number: pairs won at the same chance of the radar-only list, only in rows near the level of the marks, each tornado once.
- **It goes on only if** all days beat half of the days by 2 or more pairs of 100 in the middle, a quarter to half also rises, and the line carried on to 3.3 times the tornadoes reaches 64. Otherwise the idea ends, and no larger network is tried.
- **Cost:** about 7 hours of computing on one machine, worked out from the learning speed measured on December 24, one to two days with checks.
- **Order:** only after the radar-only package has had its border check, as network A is one of its 30 numbers. What the curve shows may not change that package.

**If the curve rises:** about 1,400 days, 3 TB and some 60 machine hours. **`first` alone, half of that, is to be read for the radar-only count anyway,** if its brake is passed. Then one gate on used days at 64 of 100, and only after that a version 3: version 2's line with this one number more.

**At most:** 64 to 67 of 100 pairs, so 3 to 5 more right marks of 100 and 2 to 3 more tornado storms found. **It won't be 28.**

## c. Anything stronger?
| Idea | What is known | Verdict |
|---|---|---|
| All 30 failed ideas together (`RADAR-ONLY.md`) | under way; +3 of 100 if all of it were real, half of that more likely | finish it, it is paid for |
| The forecasters' weaker words (watch, "tornado possible") | never tried | ruled out by decision: the tornado AI stays a voice of its own |
| Learning from tornado warnings | 50.4 of 100 pairs, guesses warnings and not tornadoes | closed |
| Looking at the pictures like a person | two blind viewers: 68 and 64 of 100 pairs at the same chance (90% 54 to 80 and 50 to 77), but 54 and 53 against storms that had a warning | it sees what was warned; too few storms to build on. b. is the honest form of it |
| Second radars, satellite, lightning, debris, updraft column, TORP rebuild | each stopped at its gate or count | closed |

## d. Several models at once that share a memory
Added 03:15 UTC. The idea: several models, each knowing something different, all learning at the same time, with one memory. It can mean two things.

### d1. One table of storms, each model's number beside it, and a judge on top
**We have built this already, three times.** The memory is the shared table (`tornado-tables`), the judge was a small learned line.

| Tried | Result |
|---|---|
| version 2: path 1 (each radar) and path 2 (national grids) | 41.6 right of 100 to 40.0 on block 1, not shown to be better |
| a judge that lets one model speak alone when it is sure (`ALONE.md`) | no lead |
| a third voice that sees something else, the TORP rebuild (`THIRD.md`) | 333 to 338 tornadoes in time, closed |

**And the first question, do their mistakes differ, has an answer for two of them** (tornado-together, `WHERE-LOST.md`, 232 used days, 1,743 tornadoes, 2.7 marks a day each):
- **Yes, they differ.** Before touchdown path 1 finds 276, path 2 finds 328, both the same 133 only. Path 2 has 195 that path 1 doesn't have in time.
- **But much of that is paid for with more marks.** Both lists together have 471, with half as many marks again. At that same number of marks path 1 alone has 367, path 2 alone 425, the judge 425.
- **The big gap is shared:** 1,041 tornadoes are found by neither, not even late. At 549 both had the storm in time and both rated it too low.

So a judge can only hand out what one of its models knows. **The models we could add differ less than they seem:**

| Model | What is known |
|---|---|
| only the radar picture | network A. That is b. |
| only the surroundings | knows the day and the region, not the storm. As columns: +0.1 of 100 |
| only years before 2021 | the same inputs from other days; for trees more days gave nothing. For a network that is b. |
| a storm's whole life | its last half hour is in version 1; its own past (tornado-so-far) and three looks instead of one (network A, +2.2 pairs, not shown) brought nothing clear |

### d2. One shared inner layer that learns several things at once
**This is the one I'd believe in, a little more than in b. alone, and it hasn't been tried.** One network looks at the scans. From the same inner layer it has to say: a tornado in 3 to 30 minutes; how strong the rotation is one scan and 15 minutes later; large hail; damaging wind.
- **Why:** tornadoes are rare (836 storms to learn from), ordinary storms aren't. `teach` has about 200,000 looks, and nearly each one has a next scan, so the second aim has an answer almost everywhere and needs no person's report. What a storm looks like before its rotation tightens can be learned from all of them.
- **What speaks against it:** network W learned from tornado warnings, an aim with far more examples too. It learned to guess warnings and knew nothing more about tornadoes (50.4 of 100 pairs). An aim only helps if it asks for the same thing in the storm. Rotation does that most likely, hail perhaps not at all.
- It is also what "sharing a memory" means best: they don't learn next to each other, but from each other.

### What to measure first
**Step 0, about 2 hours, one machine, nothing to load.** On the 232 used days the numbers of five voices lie in tables: path 1, path 2, networks A and W, the TORP rebuild. Networks A and W only looked where path 1 already saw something, so they can't show storms that path 1 doesn't know; that will be said beside it.
- For each: how many of the tornadoes that path 1 **and** path 2 both miss before touchdown does it have in time, at the same number of marks?
- **With a control,** because two weak lists always differ by luck: path 1's own chance with noise added, until it is as good as the voice asked about. Only what a voice finds **more than its noisy twin** counts as knowing something else.
- **Stop for d1** if no voice has at least 5 of 100 of those tornadoes more than its twin, 90% range above zero. I expect that stop.

**Step 1, d2 against b.:** the same network, the same days, the same left-out folds, once with the tornado as its only aim, once with rotation as well, once with all four. Judged like b., near the level of the marks. d2 goes on only if it wins 2 pairs of 100 more than the single aim, and reaches 64 when carried on to 3.3 times the tornadoes.

**The judge** may learn only from days its models haven't learned on. That is easy here: the networks learn on days up to 2022, the judge in folds on the used days of 2023 to 2025, as version 2's did. Its result there only chooses; secret days count it.

### Machines and hours
All with 4 cores and no graphics card. Worked out from speeds measured on December 24, not tried.

| Step | Machines side by side | Hours each | Only if |
|---|---|---|---|
| 0. do the mistakes differ? | 1 | 2 | the keeper gives the 232 days |
| 1a. learning curve (b.) | 1 | 7 | the radar-only border check is done |
| 1b. several aims (d2) | 2 | about 24 | the same; needs hail and wind reports for `teach` |
| 2. read 1,396 days, 3 TB | 4 | 15 | 1a or 1b passes, `first` and `second` are counted |
| 3. learn on all of it, one fold a machine | 5 | 15 to 20 | the same |
| 4. gate and judge | 1 | 3 | |

**Steps 0 and 1: three machines, about two days with checks.** All of it: about a week, if nothing stops it. More machines don't make steps 0 and 1 better, only 2 and 3 faster. In step 2 four machines mean four times the connections to NOAA's store, so that needs a yes of its own.

**At most:** as for b., 3 to 5 more right marks of 100. My guess that d2 brings something anyone would notice: 1 in 4, b. alone 1 in 5. They aren't independent. For d1 alone: 1 in 20.

## Can a version 3 be proven at all?
- Block 1 had 170 days. Version 2 beside version 1 came to +19 right marks at 5 a day, 90% range -4 to 45. **By that width a version 3 would have to be about 4 to 5 of 100 marks better to show on 170 days,** which is about the most that b. can bring. A real gain of 2 would stay unseen for years.
- So version 3 needs its own secret days, a year of them rather than half, and one single count.

## "The best on the market"
- Against the free official competitor it is already shown: on block 1 version 1 had 158 right marks to ProbTor's 87 at the same number of marks, version 2 had 166 to 87.
- Not shown: anything against TORP itself (our rebuild wasn't faithful) or against paid products. Whether those publish numbers that can be compared wasn't searched for here.
- The NWS warnings still find more (45.7 of 100 to 26). That is no market, but it is what people will compare with.
- **The live proof** (`LIVE-PROOF.md`, February to June 2027), with every mark stamped by an outside clock, would say more than 2 or 3 points on old days.

## Order
1. Finish `teach`: the border check, rehearsal and brake of the radar-only package.
2. Step 0 of d. (2 hours), then the learning curve of b. and several aims at once (d2) side by side. Two days. They decide about everything after them.
3. The gate of a. only beside it, if a machine is free.
4. If none passes: no version 3 for now, and the time goes into the live proof.
