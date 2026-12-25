# TORP as a second opponent

**Where it stands (2026-12-25 10:52 UTC): there is no contest with the rebuild.** It fell short of the paper on 2017 and 2018 (area 0.816, needed 0.87), and the one repair allowed below didn't bring its learning years near the limits either (0.787, needed 0.85; `RESULT.md` on branch `torp-rebuild`). By the rule under "Faithful" that is the end of it. No mark of ours was ever counted against it, so no sentence about TORP may be said. **What stays open is the real TORP:** if its authors help, "If TORP's authors help" and the bar of "The question" hold as written, and a block that was opened before can still serve, as under "If the rebuild takes too long".

Part of the rules since version 5 (2026-12-25). Written before the rebuild had learned anything, and before any exam day or block was opened. A second reader looked for faults first (`TORP-SECOND-READER.md` on branch `torp-rules-read`); what became of each is at the end.

TORP is NOAA's Tornado Probability Algorithm ([Sandmæl et al. 2023](https://repository.library.noaa.gov/view/noaa/48189), notes in `TORP-PAPER.md`): 500 trees on the lowest scan of one radar. Its trained model isn't public, so the opponent is **a rebuild of the published recipe**, and every sentence about it says so. "Ours" is the candidate that goes to the exam.

## The question
**At the same number of marks, who has more right ones?** Marks and "right" are RULES.md's: a tornado within 10 km of the moving mark, from 5 minutes before to 30 after it begins. Ours marks at its strong level; the rebuild's level is set so that it makes as many. `contest.py` counts, the keeper runs it.

- **Ours is ahead:** the 95% range of the difference lies above zero, and so does its middle value without the three biggest days.
- **The rebuild is ahead:** both below zero.
- **Otherwise: no difference shown.** Never "equal".

(10,000 draws of blocks of 5 days. 95% instead of the 90% of the four limits, because this is a second sentence that is told alone.)

**Beside it, each with its 95% range:** marks *ahead* of a tornado still to come and marks *now* (on the ground or just over); tornadoes found, because several marks can be right about one; the same marks at 5 km, and at 15 minutes instead of 30; right marks before or without a warning; both sides at 2.7 and 5 marks a day. They decide nothing, but the sentence names each one that points the other way.

## Two counts
**1. The open count, once: the 420 days of `torp-days/count.txt`.** It is a preview. These days aren't untouched for our side: idea 6 was preferred to net-line after both had been counted on them (367 right marks to 343), and its level was set on them. The rebuild has learned from no day after 2022. So "ours is ahead" must also hold
- with **net-line** in idea 6's place, which was fixed before these days were counted,
- with idea 6's second step learned **from the 140 choosing days alone** (folds, 3 days clear),
- with the **storm lists' real delays.**

Each of them at the same number of marks. If the join changes idea 6, I name the count days anew before the count: the days on which the join itself was decided can't be among the deciding ones.

**2. The block, once,** together with the four limits: the same marks, the same opening, 170 secret days. Only this may say "better than our rebuild". A change to either side after the opening needs a new block. The exam keeps its one condition (ProbTor); the rebuild is shown beside it.

**Is a block worth it?** (`second_opponent.py`, stand-ins with errors of their own; 1,500 made-up blocks)

| The rebuild has … of 100 of our right marks | one block shows our lead (95%) | the 420 days do (second reader) |
|---|---|---|
| 93 to 96 | 25 of 100 times | about 50 |
| 87 | 56 | 85 to 90 |
| 80 | 80 | |
| 67 to 71 | 97 to 99 | |

If the rebuild has more than 75 of 100 on the open days, the parent session decides before any block.

## The only sentences allowed
`contest.py` writes them, with the numbers in place:
- *After the open count:* "On 420 days open to us, at 1,230 marks each, our system had X right marks, a rebuild of TORP's published recipe Y (95% range of the difference A to B). Only the test on secret days decides. N of our X came before the tornado, M of its Y. We found F of 1,471 tornadoes, it found G. Ours also reads NOAA's ProbSevere, storm lists and a second tilt; the recipe reads one scan of one radar. NOAA's own TORP wasn't tested." If no difference is shown or the rebuild was ahead, it says that instead.
- *After the block:* the same with "170 secret days", and only then "better than our rebuild of TORP's published recipe".
- Never "beats NOAA", never "warns earlier". A win doesn't show that our network reads a radar better: part of what ours knows is NOAA's own ProbSevere.

## Which days for the rebuild?
| What for | Days |
|---|---|
| Learning the published form, and settling what the paper leaves open (whole years left out in turn) | 2011 to 2016 |
| Proving it faithful, once | 2017 and 2018 |
| Learning the second form | `torp-days/learn.txt`: 669 free days, the last one 5 days before the first exam day |
| Choosing the form and its settings, at 2.93 marks a day | `torp-days/choose.txt`: 140 days; idea 6 was picked on them too |
| Only to keep away from | `torp-days/count.txt`: the 420 |

Also not for it: compare days, the builders' 120 closed days, anything off limits. Every exam day is farther than 3 days from its learning days, so one model serves all counts.

**Truth.** For the published form as in the paper: single rows of Storm Events, minute by minute, with their source, and the hail and wind reports beside them. For everything else `../tornado-look/truth.py`. NOAA keeps several files for a year: take the newest.

## Faithful
2017 and 2018, mixed as in the paper without its hand-picked storms, weighted so that 7.4 of 100 objects are tornadic; tornado reports without an object are missed. **All must hold,** pushed before the first result:

| | limit | paper |
|---|---|---|
| CSI at 50% | 0.33 or more | 0.36 |
| found at 50% | 50 to 63 of 100 | 57 |
| false at 50% | 42 to 55 of 100 | 50, about 48 without the hand-picked |
| **at 80%,** nearer to where marks begin: found | 22 or more | about 28 |
| at 80%: right of those said | 70 or more | about 76 |
| area under the ROC curve | 0.87 or more | 0.89 |
| most important input | largest AzShear | largest AzShear |

**One departure from the paper is allowed** (2026-12-25 04:41 UTC, before any result of 2017 or 2018). The paper learns in two rounds and leaves out every quiet object that the first forest had right. With the rebuild's noisier objects that broke down on the learning years. If it still does with the cleaner ones, the forest may learn from all objects at once.
- It is decided on 2011 to 2016 alone, whole years left out in turn, and written down before the test. Then both ways are tested in the same run: the chosen one is held against the limits, the other is shown.
- Another learning mix moves the scale of the chances, and the contest only needs their order. So for such a forest the two rows of 50% and 80% are met if they are met *somewhere* on its curve: found 50 or more with 45 or more right of those said and a CSI of 0.33 or more; and found 22 or more with 70 or more right. The values at 50% and 80% are shown as well.
- Every sentence then says "a rebuild of TORP's published recipe, with one change: it learns from all objects".

**The scans of the test** are the paper's mix as its number of scans gives it: 86,700 volumes, the paper 86,124, with hail and wind only from hours without a tornado anywhere in the country. That leaves out most quiet storms of tornado days and is easier than what the contest asks. So the test is also shown on a random part of the scans left out by it; that decides nothing.

Better than the paper is good for the opponent, but above a CSI of 0.42 a leak is looked for first. One repair, with its reason written down before; then no contest under TORP's name.

## Fair to the recipe
A weak rebuild would make the win worthless.
- **Where the paper leaves something open, the stronger way is taken.**
- **Two forms:** as published (what is happening now), and learned on what the judge counts (5 minutes before to 30 after). NOAA has tried forests that look ahead as well ([testbed report](https://repository.library.noaa.gov/view/noaa/71175)). The form with more right marks on the 140 days competes, both are shown. At most twelve versions there, as many as ours had.
- **All its objects, or only those near a listed storm:** whichever is stronger on the 140 days. For ProbTor the second was stronger by far.
- **Its marks stand where it sees the rotation** and are never moved like a listed storm's.
- **A mark's motion** decides whether it is still near the tornado after 30 minutes. The paper's tracking (9 km, last four places, at most 15.5 m/s) only links objects. For the mark: its own track without that cap, or the nearest listed storm's motion as known at that time, whichever is stronger on the 140 days. A new object never stands still.
- **Every lowest scan counts,** also the extra ones in the middle of a volume, from 45 seconds after its last ray.
- **The same unfolding of the velocity** when it learns and when it is counted. The weather service's own unfolded file may check it; as an input it would count only from its upload, and only if the learning years have it too.
- **Which scans:** the nearest radar within 160 km of a listed storm with rotation rank 3 or more or a TVS, as ours; only if the scan's own list or one of the 15 minutes before names it, never because of a later one. If that is too much, rank 3 and rank 5 are compared on all 140 days before anything is left out. (The 340 a day from rank 5 on that stood here are *volumes*, not scans.)
- **Time is measured first** on two days with all lowest scans, and planned from there with exam and block. The six hours of RULES.md are for candidates.
- **Two teams.** Who rebuilds TORP builds no candidate and opens no rows or marks of idea 6. Idea 6 takes in nothing from TORP in this version.

## The order
1. Ours is frozen, and I check the freeze.
2. The rebuild is frozen: code, models, settings, hashes, three free days. I run it from the raw files and look for leaks *and* for whatever makes it weaker than it has to be.
3. Its rows for the 420 days are made without seeing an outcome; missing scans are told before the count.
4. The open count.
5. The exam.
6. The block. Neither side changes in between.

**What is published when.** The count goes on this branch first as a SHA-256, the numbers after TORP's authors have them. The same holds for the rebuild's branch; its own test on 2017 and 2018 may be public at once.

## If the rebuild takes too long
Exam and block could go ahead with ProbTor alone without losing the block for TORP: the SHA-256 of the candidate's marks is published at once, the block's list stays secret until TORP has been counted on it, and the rebuild is frozen without anybody who builds it knowing the list or the days' results. Agreed by the parent session, which decides when. *2026-12-25 10:55 UTC, for the real TORP: the list and every mark of block 1 stay secret until January 31, 2027 at the latest, and are published then, whether TORP's authors have answered or not.*

## If TORP's authors help
They were asked on 2026-12-25 for TORP's real output on the 420 open days or its trained forest, whether it has changed since the paper, and for a look over the rebuild. Nothing waits for an answer.
- **They see the result before it is announced,** whichever way it goes.
- **Only the keeper opens their files** (added 2026-12-25 10:54 UTC). The session that rebuilt TORP now lends its forest to the joining session as a third voice, so it no longer stands apart from the candidates. If a candidate holds that forest, every sentence about TORP says so, and the authors are told before they give anything.
- **Their files stay off GitHub,** also as tables or single rows, and out of the app and of every candidate. Only totals are published.
- With their output on the open days, the count there is made against the real TORP, and the rebuild is held against it too. For a proof block the forest is needed, or output for whole years: to ask for single days would give the secret list away. Only this could lead to a sentence without the word rebuild.

## If the recipe wins
We say so as plainly. What it adds goes to our next version, with a count of its own.

## What the second reader's faults led to
All sixteen are taken up. Where I do it differently:
- *"Not untouched" days.* Learning the second step from the 140 days alone shows that no fold gives anything away. It doesn't cure that idea 6 was preferred on these days. So net-line has to be ahead as well.
- *The weather service's unfolded velocity:* only if the years it learns from have it too. A forest that learned from one unfolding shouldn't be judged on another.
- *Contest B,* counted the paper's way, needs idea 6's rows, which the rebuild may not open. If anybody makes it, it's the keeper, after the open count; it decides nothing.
- *Counting:* a program of its own, `contest.py`, instead of `gain.py`. It moves only our places. With ProbTor in the rebuild's place it gives the known 382 right of 1,230 marks, 190 of them ahead, and 396 tornadoes. `gain.py` got the 95% range too.
