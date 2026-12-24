# Does a look at the rotation near the ground take false alarms away?

Written 2026-12-24, before anything for it was measured. It comes from the stopped storm twins (`../storm-twins/RESULT.md`), where half of the quiet storms that the radars' lists call strongly rotating had hardly any rotation near the ground. That was a lead, not a result.

**Main question.** ProbTor at listed storms, at 30%: if a mark only stands when the lowest radar scans show rotation, do false alarms go away without losing tornadoes? TVS gets its own verdict beside it, not instead of it.

## The check
- **When:** at every moment ProbTor (or TVS) says something about a listed storm.
- **Scans:** all cuts below 0.75 degrees with velocity, of the nearest radar within 150 km that works, begun at most 10 minutes before. A scan counts from the end of its last ray used, plus 15 seconds, plus 30 seconds of calculation.
- **Place:** the storm list's place as known when the scan first counts, moved back with the storm's motion to the time of the scan; the strongest rotation within 7 km. A scan is read once for each storm and used for the next 10 minutes.
- **Value:** the highest rotation speed of these scans, half the difference between the fastest wind towards and away from the radar (`../storm-twins/look.py`).
- **Passed:** the value is at the level or above. **No scan could be read: the mark stands.** How often that happens is reported.
- A mark that is held back can still begin later, when the rotation gets there. Minutes lost are counted.

**Second check, with its own verdict beside the main one:** the same with the strongest rotation at any height up to 8 km above the radar, all cuts of the same volumes. Reason: in the storm twins, 9 of 50 tornado storms had hardly any rotation near the ground half an hour before, and all 9 had it higher up. Its level is chosen in the same way and it is counted in the same single run. It can't replace the main check afterwards: if only this one succeeds, that is a lead that needs days of its own.

## The level
- Chosen only on open days of storm twins from October 2020 on (`../storm-twins/open-spells.txt`): 150 days with a tornado, drawn with seed 20261224. All of them had tornadoes, so false alarms on ordinary days will look different. Therefore it is chosen by the losses.
- **The highest whole number of m/s at which at most 1 in 40 of the tornadoes found by ProbTor at 30% is lost.** Stricter than the test allows, because a level at the edge usually loses more on new days.
- **Quick stop:** if this level takes away less than a quarter of the wrong marks on the open days, the compare days are not opened, and that is the answer.

## The test
- The 200 compare days of `../tornado-proof`, once, after the check, its level, the scripts and this text are frozen with a hash, pushed, and read by the keeper of the days.
- One count, with the common judge (`../tornado-proof/judge.py`, version 2). The rows at which the check fails are left out; the score stays ProbTor, "strong" is 30. TVS the same way with its own rows.
- No second version of the check on these days, whatever comes out. It is a test, not the final proof: before it goes into the app or a model it needs a secret block like every candidate.

## Success, all three
1. At least a quarter fewer wrong marks than ProbTor at 30%.
2. At most 1 in 20 of the tornadoes it finds are lost.
3. More right marks than ProbTor with its threshold raised to the same number of marks, with the 90% range of the difference above zero. Otherwise a higher threshold would do the same job without any radar file.

## Reported whatever comes out
- Lost tornadoes with their 90% range, and separately those without a warning in effect and those of EF2 and stronger.
- Minutes lost at tornadoes found both ways.
- Marks that stand only because no scan could be read.
- Days since 2025-08-06 on their own: ProbSevere has been a new version since then.
- By distance from the radar, because the lowest beam is higher far away.
