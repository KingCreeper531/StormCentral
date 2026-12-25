# TORP as a second opponent

Written 2026-12-25 03:02 UTC. **Agreed by the parent session at 03:05 UTC:** the two bars, the count on the 420 open days first, and the second form. It goes into RULES.md and `judge.py` as version 5 once a second reader has been through it, before the exam and before any block. No exam day and no block has been opened.

TORP is NOAA's Tornado Probability Algorithm ([Sandmæl et al. 2023](https://repository.library.noaa.gov/view/noaa/48189), notes in `TORP-PAPER.md`): 500 trees on the lowest scan of one radar. Its trained model isn't public, so the opponent is **a rebuild of the published recipe**, and every sentence about it says so.

## Does a second opponent fit the proof?
Yes. The four limits stay as they are.
- **No second block.** The candidate's marks are made once, and both opponents are held against the same marks on the same opening. An opponent isn't a candidate. A change to the candidate *or* to the rebuild after the opening needs a new block.
- **Two sentences, two bars, both written down before.**
  1. *Good enough for a visible setting:* the four limits with their 90% ranges, ProbTor and TVS in them as before.
  2. *Better than our rebuild of TORP:* more right marks at the same number of marks, with the **95%** range above zero, also above zero (middle value) without the three biggest days. The stricter range is the price of a second chance to be wrong: a candidate that has to pass both needs none, but each sentence will also be told alone.
- **The exam** keeps its one condition (ProbTor). TORP is shown beside it. 55 days are there to catch a gross mistake; the open days say ten times better who is ahead.

**How big must the lead be?** (`second_opponent.py`: idea 6 at 2.9 marks a day on the 420 open days that chose nothing, against stand-ins with errors of their own; 1,500 made-up blocks)

| The opponent has … of 100 of the candidate's right marks | one block shows the lead at 90% | at 95% | at 99% |
|---|---|---|---|
| 93 to 96 | 35 of 100 times | 25 | 11 |
| 87 | 67 | 56 | 34 |
| 80 | 88 | 80 | 63 |
| 67 to 71 | 99 | 97 to 99 | 90 to 96 |
| ProbTor today: 50 | 100 | 100 | 99 |

**So first count it on the open days.** If the rebuild has more than about 75 of 100 of idea 6's right marks there, one block will often not show the lead, and the block is better kept for a stronger candidate.

## Which days for the rebuild?
| What for | Days | Why |
|---|---|---|
| **Learning** the published form | 2011 to 2016, as in the paper | Before every day of ours, so nothing can touch. The raw files are public (looked up for 2012, 2015 and 2018) |
| **Proving it faithful** | 2017 and 2018, as in the paper | The paper's own test years. Its numbers can only be compared on a mix like its own: 6.9 of 100 tornadic there, 10.4 while learning |
| **Learning a second form** on our kind of question (a tornado from 5 minutes before to 30 after) | Free days up to 2022-12-28, without the compare days and the builders' closed days: about 670 | Farther than 3 days from every exam day. So one model serves the open days, the exam and the block |
| **Choosing** between the forms and settings | The 140 days of `storms/chosen-140.txt` | Idea 6 was picked on them too, so both have the same advantage |
| **The count against idea 6** | The 420 open days that chose nothing, once | Named here: right marks at idea 6's own number at level 0.25 (2.9 a day), 95% range |

The days as plain lists, nothing else in them: `torp-days/learn.txt` (669, the last one 5 days before the first exam day), `choose.txt` (140), `count.txt` (420, only to keep away from them).

**Truth.** For the published form as in the paper: single rows of Storm Events, laid out minute by minute, with their source ("NWS Storm Survey" or not), and the hail and wind reports beside them. For the second form, the choice and the count: `../tornado-look/truth.py`, joined over county lines, as in the proof. It reads the files of 2011, 2014 and 2018 without a change (tried). NOAA keeps several files for a year: take the newest.

Not for the rebuild: the compare days, the builders' 120 closed days, the 420 days before its form is fixed, and anything off limits.

**Is it faithful?** On 2017 and 2018, at 50%: 56 of 100 found, 50 of 100 false, CSI 0.36. The 18,067 storms that were picked by hand can't be rebuilt; the paper says that they move the false share by 2 to 3 points only. The limits for "faithful" are written down before the numbers are seen.

## A fair opponent
A weak rebuild would make the win worthless. So:
- **Where the paper leaves something open, the stronger way is taken.** The opponent in the proof is the stronger of the two forms on the 140 days. The published form is asked what is happening now; ours is learned on what the judge counts. Without the second form a win might only show that.
- **Every lowest scan counts,** also the extra ones in the middle of a volume, from its last ray plus 15 seconds and 30 for the calculation, like a candidate's raw data.
- **Its marks stand where it sees the rotation,** not moved like a listed storm's. Whether another place is better for it is looked up on the 140 days.
- **At listed storms,** like the stronger form of ProbTor. TORP on every scan of all radars would be about 40,000 volumes a day, too many to run. At the storms with strong rotation it is about 340 a day, 58,000 a block, twice as many as idea 6 reads. The six hours of RULES.md are for candidates; the opponent may take longer.
- **Two teams.** Who rebuilds TORP doesn't build a candidate and doesn't see idea 6's marks before the rebuild is frozen. It is handed over like a candidate (code, model, hashes, three free days), and I also look for whatever makes it weaker than it has to be.
- **Not an input.** Idea 6 doesn't take in anything from TORP in this version.

## If TORP's authors help
They were asked on 2026-12-25 for TORP's real output on the 420 open days or its trained forest, whether it has changed since the paper, and for a look over the rebuild. Nothing waits for an answer.
- **They see the result before it is announced,** whichever way it goes. So the count against TORP goes on this public branch first as a SHA-256 only, with the numbers once they have them. The same holds for the rebuild's branch.
- **Their files stay off GitHub,** also as tables or single rows, and out of the app and of every candidate. Only totals are published.
- With their output on the open days, the count there is made against the real TORP, and the rebuild is held against it too. For a proof block the forest is needed, or output for whole years: to ask for single days would give the secret list away.

## If the rebuild takes too long
Exam and block could go ahead with ProbTor alone without losing the block for TORP, if this is written down before the opening: the SHA-256 of the candidate's marks is published at once, the block's list stays secret until TORP has been counted on it, and the rebuild is frozen without anybody who builds it knowing the list or the days' results.

## What isn't known
- Whether NOAA runs a newer TORP than the paper's. One that also learns from the hour before a tornado was planned in 2023. Its real output for past days wasn't found in public. Only that could show "better than TORP" without the word rebuild.
