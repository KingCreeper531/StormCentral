# The gate: do the last scans tell the overlooked storms apart?

An experiment, not a warning. **Final, settled with the keeper of the proof (2026-12-24, 21:34 UTC) and pushed before any table or scan was opened.** The code is `gate.py` and `pairs.py`.

**Question.** Path 1 gives many tornadic storms only a low chance. Does the published TorNet network (MIT Lincoln Laboratory, MIT license) see more in those storms than its one number says? If not, learning it further has little to stand on.

## Days
Path 1's 140 newer days (`chosen-140.txt` on `tornado-tables`), without the 12 that are among the 71 days of `tornado-missed`: **128 days** (`gate-days.txt`). The other 280 newer days stay unread here: a later count needs them. Folds and gaps: `fold()` and `apart()`.

## Rows
- One row is one storm at one time, as in path 1's tables, with a first chance of 0.004 or more and at least one look not older than 12 minutes.
- **Right** is judged at the place where the tornado usually is (`at_tornado`), with the common judge's times.
- **Low chance:** `second` ("net-line") under the level that gives 2.7 marks a day on these days, and no row of the same storm reached the level in the 30 minutes before.
- Learning uses all rows of the other folds, 3 days clear. Judging uses the low-chance rows only.
- At most one row per storm and ten minutes, the first with a look.
- A look belongs to a storm if its middle lies within 10 km of the storm's place moved back to the scan. It counts from the end of its last ray plus 15 seconds and its Level III files, plus 40 seconds.
- Every tornado weighs the same, however many rows it has. So does every ordinary storm and half hour.

## What the small models may know
Path 1's chance goes in as a fixed starting point, so a model can only add to it.
- **A, one scan:** the network's inner layer (256 values) at the highest place of its map near the storm, and that map's highest value, from the last look.
- **B, up to four scans:** the same of the last four looks within 30 minutes, joined by storm; the newest, the mean of the older ones and the difference between the two.

Both: values scaled, then the first 16 main directions found on the learning days only, then logistic regression. Its strength of shrinking is picked inside the learning days, by folds among them. Nothing else is tuned.

## The number and the bar
Pairs of one tornadic and one ordinary low-chance row with nearly the same chance of path 1 (log odds within 0.1). **The number: in how many of 100 pairs the model's addition is higher for the tornadic one.** 50 says nothing.

These are **two tries of ten** (A and B).

A model passes if all three hold:
1. 55 or more;
2. the 99% range lies above 50 (10,000 draws of blocks of 5 days);
3. still above 50, middle value, without the three days with the most tornadoes.

- **A passes:** the network is learned further on our storms.
- **B passes and lies above A:** the network with several scans is built as well.
- **Neither:** stopped, and said so.

If the 128 days pass it, they have been used for choosing, so the one count is on the 280.

Shown beside it, deciding nothing: pairs from the same day only; only rows before touchdown; by distance to the radar.

## What a no would not say
Only one place of the map keeps its inner values, picked near the list's place and not where the tornado usually is. Learning the whole network further can find what is no longer in them. The gate can see middling effects, not small ones.

## Tried on made-up storms first (`test_gate.py`)
With 6,000 made-up rows and something hidden in one scan, both models find it (68 and 66 of 100). Hidden in the change, only B does (66 to 51). With nothing hidden, the first four worlds gave 50.5 to 55.1, and one of them would just have passed. So 60 more empty worlds were run: 49.6 and 49.9 in the middle, 53.5 at most, none passed. The code isn't biased, and an empty model passes seldom, but not never.

## Changed after the rule was pushed, before any look of the network was read (2026-12-24)
- The tables give the time in milliseconds and the code took it for seconds. Mended.
- The joining was tried with the real rows and invented looks. With a weak hidden signal both models find it (62 and 65 of 100). With nothing hidden, A had 48.7 and B 53.6 [47.5 to 57.8]. B also knew how many scans there were, which wasn't invented. That number partly shows how people steer a radar, and `GAIN.md` doesn't allow that as an input. So it is out.
- On the 128 days there are 655 tornadoes. Path 1's level is 0.311 for 2.7 marks a day. With invented looks at every storm and time, 437 tornadoes have a row with a low chance; with the real looks it will be fewer.

## Where the looks come from (written 2026-12-24, 21:48 UTC, before the reading starts)
Path 1's stored looks weren't there yet, so the 128 days are read again with its own code (`tables.py`, `read.py`): 15,966 scans, 31,222 looks, with the rebuilt network (same SHA-256 as the frozen one). **The gate is counted once:** on path 1's own files if they come before this reading is through, otherwise on these.
- **Checked on 80 scans** against path 1's tables: 78 of 122 values are the same to 0.01. The others differ because its public tables round a storm's place to about 100 m, so the picture begins a gate or two off. Moving a picture by 250 m changes the network's number (a logit) by 0.10 in the middle and by up to 0.4, by 500 m up to 0.95 (20 scans).
- The cut-outs keep one byte a value. The network's number changes by 0.013 in the middle, 0.05 at the 95% mark, 0.89 at most.

## For the later count (the keeper, 2026-12-24, 22:12 UTC)
The one count on the 280 days uses the **99.5% range**, for one named version, A or B. It is counted with `gain.py` of `tornado-look-test`, which tells right marks apart: tornado still to come, on the ground, just over ("net-line": 139, 116 and 31). The gate's bar doesn't change.

## Path 1's looks came first (written before the count, 22:35 UTC)
Its files (`tornado-looks`) came while the reading here was at 9,841 of 15,966 scans, so by the rule above the gate is counted on them.
- **Checked without any truth:** where both have the same place (1,112 looks), 99 of 100 give the same number and inner values; the times of the last ray are the same.
- **Only scans that are also in the list made here count** (14,363 of its 16,460 on these days). Its looks were picked from an older table, and some may lie in gaps that nobody could have known then; the list here is made only with what was known. The 1,603 scans that only the list here has are missing.
- **Shown beside it, deciding nothing:** the same count on the scans read here, when they are through.
- "To come" of the common count (`gain.py`) is what "before touchdown" is here. It is shown, as said at the beginning.

## The result (2026-12-24, 22:37 UTC): no
128 days, 21,697 rows; 371 tornadoes with a low-chance row (803 rows) against 19,722 ordinary rows. `gate.json` has everything.

| of 100 pairs | A, one scan | B, up to four scans |
|---|---|---|
| **the number, 99% range** | **50.1 [44.6 to 55.5]** | **49.3 [45.0 to 54.5]** |
| without the three biggest days | 49.6 | 49.1 |
| shown: same day only | 50.8 | 50.9 |
| shown: tornado still to come | 50.5 [45.5 to 56.2] | 50.7 [46.2 to 56.8] |
| shown: 0 to 60, 60 to 100, over 100 km | 51.5, 51.5, 46.8 | 50.3, 51.1, 47.1 |

Neither passes. B minus A is -0.8 (90% range -3.2 to 1.4). Every fold picked the strongest shrinking on offer: the learning days had nothing to add either.

## A check of the no (written before it is run; it decides nothing)
A wrong join would give 50 as well. So the same code runs once with path 1's **first** chance in place of `second`, as starting point and for the pairs. The first step has never seen the network, and the network is known to add much to it. If the looks sit at the right storms, A has to lie clearly above 55. If not, the join is broken and the no above doesn't count.

**The check: the join is right.** From the first step's chance, A has 67.8 of 100 [62.7 to 73.3] and B 67.9 [62.6 to 73.7]; for tornadoes still to come 62.4 and 63.1 (`check-first.json`). So the inner values know a lot about these storms, and path 1's second step already has all of it that this gate can see, from the network's one number at the storm's place. Several scans give no more than one, not even here.

## What follows
- **By the rule: stopped.** The published network isn't learned further (A) and no version of it with several scans is built (B). Two of ten tries are used, both no. The 280 days weren't touched, so no count was spent.
- **What the no covers:** the published network's inner layer at one place near the storm, squeezed to 16 numbers, over the last four looks. It could have seen about 56 of 100, not 53.
- **What it doesn't cover:** a network that learns something new from the pictures themselves, because what the published one threw away isn't in its inner layer. That is what the session on `tornado-ahead` tries, with a network and a goal of its own.
- **Cost of a live look,** as measured here on 80 scans: about 1 second of one core for a scan, with decoding, network and packing.

## The second look (2026-12-24, 23:08 UTC; decides nothing): the same no
The gate once more on the scans read here: 15,966, of which 57 couldn't be used (22 without the lowest tilt, 35 not enough data for both tilts). 361 tornadoes with a low-chance row, 19,947 ordinary rows. A has 50.1 of 100 [43.5 to 55.4], B 50.9 [45.0 to 56.8]; for tornadoes still to come 48.7 and 49.1; without the three biggest days 48.2 and 50.4. `second-look.json` has everything.

## Help for `tornado-ahead`
Its gate scans are read here without knowing the outcome, and scored with its networks when they are learned. Only the scores go back (branch `tornado-scans-scores`); that session alone counts.

### The scores, and a control that points the wrong way (2026-12-25, 00:50 UTC, before anything was counted)
- **Scored:** the ten networks of `tornado-ahead` (a5f690d6) on 4,951 moments. `scores.parquet` is on `tornado-scans-scores` (1451b68c), SHA-256 `9b608bdc…c9bf`. No outcome of its gate was looked at here.
- **Found from its `control.json` and the learning days alone:** its control is lowest at a first chance of about 0.10, so for 67 of 100 of the gate's rows it says "more likely" the lower the first chance is. In life 1.7 of 100 rows with a first chance of 0.02 to 0.03 have a tornado to come, and 10.5 of those above 0.4.
- **The reason is the draw of the learning moments:** 5,100 of 10,387 ordinary storm half hours with a first chance of 0.05 and more (49 of 100), but 1,800 of 22,819 below (8 of 100), without a weight that makes up for it. (Counted at the list's place; that session counts at `at_tornado`.)
- **Why it matters:** its network has to beat the control. One that points the wrong way may be too easy to beat.
- **Asked for:** nothing is counted until it is settled with the keeper. Suggested: the control learned once more with weights for the draw, and the network has to beat both.
- **Settled with the keeper (00:53 UTC):** the networks and the control are learned again with a fixed term for the share each kind was taken with (`tornado-ahead`, 378d2442; read here, no mistake found). The network has to be above both controls. The first networks and scores are dropped, never counted and marked so on the branch.

### Scored again, and its gate passed (2026-12-25)
- `scores2.parquet` (42c47976) from the networks learned again (0b864759). `tornado-ahead` counted once on it: **66.7 of 100 [58.1 to 72.8]**, its control 54.1, difference +12.5 [5.0 to 19.9] (its `GATE.md`, 5cbcfce7).
- **That doesn't contradict the no above.** Here the published network's inner layer was asked, learned from on 128 days. There a network of its own learned from the pictures of 663 days, around the place where the tornado usually is, and only for tornadoes still to come. The gate here said that the knowledge isn't in that inner layer; it couldn't say that it isn't in the scans.
- It says nothing yet about marks. That is the second step of that session.
- **Half of the 280 days read for its second step (2026-12-25, 02:25 to 03:02 UTC),** with the keeper's yes and the parent session's go: 7,452 scans of 84 days, 2 not usable, scored blind (`scores-280b.parquet`). No outcome was looked at. This isn't the one count named above; that stays unused.

## How it ended (2026-12-25, 03:05 UTC)
- **`tornado-ahead`'s rehearsal didn't pass** (its `SECOND.md`, d16e776b): with its network's score 196 right marks at 2.7 a day on the 140 days, idea 6 alone 199 (99.5% range of the difference -14 to 6). The 280 days stayed shut; `scores-280b.parquet` is marked "never used". I read the count and its code: no mistake found.
- **Why its gate passed all the same:** its network tells storms apart where path 1 gives less than 0.15, and marks begin at 0.42. Doubling a small chance doesn't make a mark.
- **So for this session:** two of ten tries, both no. The one count on the 280 days was never used. No further reading of the scans is planned here.
- **For whoever goes on:** a gate that asks for pairs with the same chance should also ask at the chances where marks begin.
