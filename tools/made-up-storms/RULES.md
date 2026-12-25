# Made-up storms: do they help the tornado AI to learn?

**How it ended: A no (gate not passed, 198 right marks to 199), B no, C no. `ROUNDS.md`.**

An experiment, not a warning. Written 2026-12-25 06:29 UTC, before anything was learned from a changed storm and before any count. `../tornado-proof/GAIN.md` and `RULES.md` (branch `tornado-look-test`) bind.

**The question.** Three kinds, in this order, each stopped as soon as the numbers say no: A. real storms, changed in ways that stay possible; B. other possible versions of a day from an ensemble; C. simulated storms, where the true wind is known.

**Made-up or changed storms are for learning only.** Every number is counted on real, untouched days.

## Days
- **Learning:** the 663 open days of 2020 to 2022 in `storms/older-days.txt` (branch `tornado-tables`), nothing from 2023 on.
- **Gate:** the 140 choosing days, `storms/chosen-140.txt`.
- **Count:** the 280 other newer days, once, and only if the gate is passed.
- **Never read here:** the closed days, the compare days, the reserve of 140 days, the off-limits spans, 2026. `events.py` drops their tornadoes while the yearly files are being read, so they aren't even in this machine's tornado list.

## A. Real storms, changed

### Which model
Tornado-ahead's small network (`../tornado-ahead`, "A"): three looks of one radar at a storm, asked whether a tornado touches down in 3 to 30 minutes. It starts from nothing and has 752 tornadoes to learn from, a third of them more than 100 km from the radar. Why this one:
- Path 1's second step stays the same with an eighth of its days (`../tornado-ai/ROUNDS.md`, "Would more days help?"). What more real storms don't improve, changed copies of them won't.
- Path 1's TorNet is used as published and isn't learned further by anybody here.
- Path 2's picture network learns from national grids. There "farther from the radar" can't be made honestly, because each point already comes from several radars.

**It has a strike against it already:** as it was, it passed its gate and then gave idea 6 no more right marks (199 and 196). So the changed storms have to make up for that as well.

### What is changed
1. **Farther away** (`far.py`). A storm 25 to 100 km from its radar is sampled again along the beams of a radar on the same line, at a distance drawn evenly between the larger of 70 km and its own plus 25 km, and 150 km. All three looks get the same new distance. The values come from the real tilts at the new beam's height, averaged over its larger width with the power of the echo; echo too weak for that distance is gone; 1 m/s of noise. Every storm of the learning set gets the same treatment, with a tornado to come or without: otherwise "blurred" would come to mean "tornado".
2. **Missing or late looks:** one of the older looks gone (3 of 10), or the newest one gone, so that the one before it is the newest (1.5 of 10).
3. **Missing rays:** a sector of 3 to 12 degrees without data in one look (2 of 10).

2 and 3 are drawn anew each time while learning, also for untouched storms.

**Does "tornado to come" stay true?** Yes: the same storm at the same moment, only looked at differently. The first chance stays as it is: in the learning set its middle value is the same at every distance (log odds -2.6 to -2.9).

### What is left out, and why
- **Mirrored storms.** Turned over, a storm rotates the wrong way. Turning the velocities over as well gives the right rotation in a storm whose rain and inflow lie on the wrong sides: that is a left-mover's shape with a right-mover's rotation, which doesn't exist here.
- **From another side.** A radar measures only the wind along its beam. What a radar in the south would have seen isn't in the data of one in the west. Only a simulation knows it (C).
- **Another motion.** This network gets the velocity without the storm's motion and the picture turned to it. A changed motion would change nothing it sees; and the surroundings would have to fit it.

### The mix
Half of all storms that have a farther version show it in a pass, the other half the real one. A copy stays in its storm's fold, by day. One copy a storm. Fixed here; nothing about the mix is tuned.

### Is a storm made farther like one that is farther?
Before learning: storms seen at once by a near radar and by a real one 95 to 145 km away (`two_radars.py`, learning days, no truth read). The near view is made as far as the far one is. It is good enough if, for the strongest turning at the lowest tilt, the middle difference to the really far view is smaller than a quarter of what separates near and far. If not, `far.py` is mended here first, before any learning.

### The rivals
All start alike, with the same storms, folds, weights, steps (40 passes; tornado-ahead took 25) and the same choice of the best pass (lowest loss on the real storms of the fold left out):
- **M:** with the changes above.
- **L, trained longer:** no changes. Shifts of 1.5 km and turns of 15 degrees stay in all three, as they were.
- **W, plain weighting:** no changes, but real storms weigh so that the distances (bands of 25 km) have the same share as in M.

**Three starts each** (1, 2, 3). A start is the mean of three networks, each without another fold: start 1 without folds 0, 1, 2; start 2 without 2, 3, 4; start 3 without 4, 0, 1. The version that is judged is the mean of all nine.

### The gate (140 days)
The step is tornado-ahead's own (`second.py`): a line of two numbers, idea 6's log odds and the network's score, in the usual five folds, 3 days clear, towards "a mark is right". Judge version 4, `gain.py`.

**The number: right marks at 2.7 marks a day.** M goes on only if all of these hold:
1. more right marks than idea 6 alone, than L and than W, in the middle value;
2. the same without the three biggest days;
3. more than L and than W of the same start in at least two of the three starts;
4. "to come" isn't lower than with idea 6 alone;
5. it isn't paid for elsewhere: within 60 km of the radar not more than 3 right marks fewer than the better one of L and W.

**The second number** (added 2026-12-25 06:48 UTC, asked for by the parent session, before any network was learned): the same right marks at 2.7 a day, but only those at storms more than 80 km from the nearest radar, M against idea 6, L and W, with ranges and without the three biggest days. That is where the changed storms should help. Beside it always stands the same for storms up to 80 km: what the far ones gain and the near ones lose is told in one breath. The second number doesn't open the count and can't save a gate that isn't passed; a gain only there is a lead.

One change moves the right marks on these days by about 9 up or down by chance, so a pass here proves nothing. It only opens the count.

### The count (280 days, once)
Right marks at 2.7 a day of the version as it is, against idea 6 alone, and against the better one of L and W at the gate. Passed if **both** 99.5% ranges (10,000 draws of blocks of 5 days) lie above zero, both also in the middle without the three biggest days, and "to come" doesn't fall. Above zero only at 90%: a lead, told as one.

### Shown beside it, deciding nothing
At 5 marks a day; by distance to the radar (under 60, 60 to 100, over 100 km); lone storms and lines (ProbSevere's outline 40 km or longer); tornadoes of EF0 and unknown, EF1, EF2 and stronger; the three kinds of right marks and the early ones; and, following GAIN.md 10, how often the storm with a tornado to come has the higher score among pairs that idea 6 gives nearly the same chance, only at chances of half the level and more.

**Tries:** the gate is one; the count would be the second.

## B. Weather that could have happened
Written before it is looked at closer. An ensemble member that differs from what happened has no truth: nobody knows whether *that* version of the day had a tornado. So a member may never carry the day's label by itself. What may be asked: is the spread between members of use as "how sure is the air", where the label belongs to the real day? That is an input, not a made-up day. Before any download it has to be clear (1) which of our models would take it, (2) that its years overlap with that model's days, (3) that it isn't there already. If one of them fails, it is a no with that reason.

## C. Simulated storms
CM1, one supercell. One small run is timed first; from it, what a useful set would take. **More than about a day here: said and stopped.** A simulated storm at 500 m to 1 km has no tornado and never gets that label. It could only teach how rotation looks at each distance and angle. So it is only worth it if A shows that this is what the model lacks.

## Not wanted
Pictures from a generator network.
