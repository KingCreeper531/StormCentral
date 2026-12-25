# A network that is asked about the time ahead: the gate

**How it ended (2026-12-25 03:03 UTC): the gate passed, but marks didn't get better (`SECOND.md`). The lesson for everybody: a gate has to ask at the chances where marks really begin (about 42 of 100 here), not over all rows.** The count is settled: idea 6 stays without this network.

An experiment, not a warning. **Draft, written 2026-12-24 22:19 UTC, before any scan was read for learning.** The keeper agreed at 22:20 UTC with changes; they are in the last part and count where they differ.

**Question.** TorNet learned "is there a tornado in this picture?". Does a small network of our own that learned "does one touch down here in 3 to 30 minutes?", and that sees how the storm changes, tell storms apart that path 1 ("net-line") gives the same chance?

## What it costs (measured 2026-12-24, 4 cores, no graphics card)
- **Reading:** 240 scans of five open days of 2021 and 2022 in 69 seconds, none failed: about 12,500 scans an hour. `speed_read.py`.
- **Learning:** a network of 264,000 weights on 16 layers of 64 × 64 points learns from 320 examples a second (96 × 96: 125), tried on random numbers. `speed_learn.py`.
- **Worked out from that:** about 20,000 scans for learning (1.6 hours) and 5,000 for the gate (0.4 hours); one pass over about 11,000 examples is 35 seconds, so five networks with 25 passes each take about 1.2 hours. The numbers of scans are estimates from the tables, not counted yet.
- It can be done without a graphics card.

## Learning days
The 663 days of `older-days` (October 2020 to December 2022): free, no compare days, no closed days, no exam days. **Nothing is learned from 2023 on,** so the gate's days and the 280 days can't have been seen. TorNet's values aren't used on these days at all, because that network may know them.

## Examples
- One example is one storm at the time a mark could have been made after a scan (last ray plus 15 seconds, velocity files there, plus 40 seconds). First chance 0.02 or more.
- **Yes:** by the common judge at the place where the tornado usually is (`at_tornado`), a mark begun then would be right about a tornado that touches down 3 to 30 minutes later.
- **Left out, neither yes nor no:** a mark would be right about a tornado that is on the ground, just over, or less than 3 minutes away.
- **No:** everything else.
- From storms with a yes: up to 5 moments, 5 minutes or more apart. In the tables 836 storms have one (by the list's place).
- From ordinary storms: one moment each, the one with the highest chance. All with 0.05 or more (about 5,200) and 1,800 drawn from those between 0.02 and 0.05. **So most of what it learns against are storms that look dangerous,** as the keeper's count asks for. Weights make both sides equal.

## What it sees
- **Three looks:** the newest scan, the ones nearest to 6 and 12 minutes earlier (within 3 minutes; empty if there is none). How many scans there were is no input, because people steer that.
- Each laid on a square of 48 × 48 km, 64 × 64 points, around `at_tornado`'s place, moved back with the storm's motion and turned so that the motion points up. Per look: reflectivity, velocity without the storm's own motion, and correlation coefficient of the lowest tilt; turning (change of velocity across the beam) of both tilts.
- The beam's direction in that square, km to the radar, and the first chance (log odds).
- No warnings, watches or reports.
- While learning, pictures are moved by up to 1.5 km and turned by up to 15 degrees, so that rounded places don't matter.

## The network
Four steps of two 3 × 3 convolutions (24, 48, 72, 96 wide), the highest value of each, then one layer with the numbers. AdamW, half of the last values dropped. Five networks, each learned without one fold of 2020 to 2022 (3 days clear); the number of passes (at most 25) is where the left-out fold's loss is lowest. Their mean is the score. **Nothing else is tuned, and nothing of the gate's days is looked at while learning.**

## Two tries of ten
- **A:** three looks. This is the one that decides.
- **B:** the newest look alone, otherwise the same. Says whether the change matters.
- **Control, no try:** the first chance and km to the radar alone, learned on the same examples.

## The gate
- **Days:** the 128 days of `tornado-scans/gate-days.txt` (the 140 choosing days without the 12 of tornado-missed). The 280 others stay shut.
- **Rows:** as the examples, at most one per storm and 10 minutes. Yes and no as above, the left-out rows are left out here too. Every tornado weighs the same, and so does every ordinary storm and half hour.
- **Which ordinary storms are read:** all rows of a storm with a yes, and ordinary ones drawn by net-line's chance so that each yes has about ten partners. Drawn by chance and seed only, before any picture.
- **The number:** pairs of one yes and one no with nearly the same chance of net-line (log odds within 0.1). In how many of 100 pairs is A's score higher for the yes? 50 says nothing.
- **Passed** if all four hold: 55 or more; the 99% range above 50 (10,000 draws of blocks of 5 days); above 50 without the three days with the most tornadoes; and higher than the control's number, middle value of the difference above zero also without those three days.
- **Then** its score goes into the second step beside path 1's own inputs, learned in the usual folds, and gets one count on the 280 days with `gain.py` (99.5% range). The number for that is named before it.
- **Not passed:** stopped, and said so. The pictures of path 2 (national rotation grids) would be the next thing to ask, as an idea of its own.

**Shown beside it, deciding nothing:** B; pairs from the same day; tornadoes 3 to 15 and 15 to 30 minutes ahead; only storms with a clear sign in the scans; by distance to the radar.

## What a no would not say
836 storms are few for a network that starts from nothing. A no means that this small network with these days doesn't see it, not that nobody could.

## Who does what
tornado-scans keeps TorNet's inner layer and the reading of the 128 days for itself; this session reads 2020 to 2022 with the same decoder. Its cut-outs are too big to hand over, so the gate's scans are read here again, only those that are needed.

## Changed after the keeper's reading (22:22 UTC, before anything was learned)
- **Empty looks:** whether a scan lies near 6 and 12 minutes earlier follows from how people run the radar. So the control knows it too (two numbers: is there a second look, a third), and the gate is shown once more with only the rows that have all three. If A is ahead of the control only through the empty ones, it doesn't pass: the difference has to be above zero there as well (middle value).
- **What the gate can see** is worked out with made-up scores before any real score is looked at, and written here. Only 43 of the 128 days have a tornado 3 to 30 minutes ahead, about 300 storms, and three days hold 40 of 100 of those rows.
- **Shown beside it as well:** how the score behaves on the left-out rows (on the ground, just over), because the second step meets them; and the number without "no" rows from storms that had a tornado before or get one more than 30 minutes later.
- **Tries:** ten for the session, not for the idea. Five went into tornado-when, so A and B make seven.
- **If it passes:** one count on the 280 days, right marks at 2.7 a day, or "to come" if that is named before the count. Only one decides.

## What the gate can see (made-up scores on the real rows, `gate.py power`, 22:27 UTC, before any look was learned from)
On the 128 days 671 rows with a tornado to come, from 255 storms and 275 tornadoes on 35 days, and 2,050 without. The three biggest days are 2023-03-31, 2024-04-27 and 2024-05-08. (The keeper counted 43 days: the rows here need a first chance of 0.02 and stand at `at_tornado`.) The 99% range reaches about 4.3 below the middle. Of 100 made-up scores with a true number of 50, none passed; of those with 55 about 48; with 57 about 95; with 60 all. **So the gate sees a lead of 57 and more, and 55 only half the time.** Real scores may hang together over a whole day more than the made-up ones; then the range is wider.

## What was picked for learning
8,665 moments, 1,740 of them with a tornado to come (752 tornadoes), 6,925 ordinary storms, one moment each; 8,513 have a scan, 8,221 all three. 16,442 scans. Fewer tornadoes than the 836 storms above, because two storms often share one and because `at_tornado` and 3 minutes ahead count here.

## Tried on made-up looks first (`test_hidden.py`, 22:30 UTC)
1,500 invented moments, the newest look alike in all of them, the sign weaker in the older looks of half. After 3 passes A's loss on the left-out fold is 0.002, B's stays at 0.69 (a coin). So A can see a change, and B gets nothing it shouldn't.

## Corrected before anything was learned (22:52 UTC): tornado-scans read the code
**The mistake that mattered was mine:** each ordinary storm gave the moment of its highest first chance. Before a peak everything rises, so the network with three looks could have learned "getting stronger = ordinary", and the gate would have punished it for that. The left-out fold couldn't have shown it. Now each ordinary storm gives **one moment drawn at random** among those of 0.05 and more (the 1,800 weaker ones likewise from 0.02 on). No score had been learned or seen. The looks already read stay where moment and scan are the same (4,169 of 25,235).

Two smaller ones: missing points now say "no echo, calm air, rain" in every layer (before, a hole in the turning looked like 5 and in the correlation like debris). And a velocity file of the two *older* looks has to have been there in time as well; in the gate that changes 1 of 9,741 looks.

Their check found no other mistake: no look too early, folds, weights, directions and the drawing of partners right. Both of us read 60 scans: 79 of 79 looks the same. **They read and score the gate's scans without knowing the truth;** the count is made here.

**The "no" side of the gate** holds all rows of storms that had or get a tornado, so they are more frequent there than in life. The number without them is quoted beside the main one.

### And twice more (22:55 UTC, still before any learning, reading of the gate or score). These replace what is said above.
- **One moment a storm wasn't enough.** Most storms are short, so nearly all their moments rise (at the same first chance the rise was larger for the tornadic one in 29 of 100 pairs; 21 with the peaks). Now the "no" moments are drawn as the gate weighs them: **every storm and half hour once, one row of it at random,** 5,100 of 0.05 and more and 1,800 below, also from storms that had a tornado or get one later. That gives 45 of 100, as all rows have in life (46). `slope.py` counts it, from path 1's first chance alone.
- **The gate's "no" rows were drawn wrongly, my mistake.** All rows of storms with a tornado were forced in and the ten partners were nearly always the same few rows: 88 of 100 "no" rows came from storms with a tornado, 14 of 100 in life. Now each yes draws six new partners at random among all rows of nearly the same chance. Within every range of the chance the share is now as in life (0.10, 0.25, 0.35, 0.59 against 0.09, 0.23, 0.34, 0.58). 671 yes, 3,753 no.
- **What it can see, worked out again:** the 99% range reaches about 4.6 below the middle. Of 100 made-up scores with a true 50 none passed, with 55 about 40, with 57 about 82, with 60 about 98.
- 15,049 scans to learn from, 6,447 for the gate.

**Final (22:56 UTC).** The keeper has no objection; nothing in the rule changes any more. If another mistake turns up once there are scores, nothing is counted until it is settled with the keeper. **A result between 50 and 57 is told as "not shown", not as "there is nothing".** One last point from tornado-scans: while learning, every ordinary storm and half hour now weighs the same, as in the gate (before, a long storm's half hours shared one weight).

## The networks are learned (2026-12-25 00:43 UTC), nothing of the gate has been scored yet
`nets/`, five of A and five of B, 25 passes each, the pass with the lowest loss on the left-out fold kept; `control.json`; hashes in `nets/SHA256`. 8,485 of 8,640 moments could be used, 8,141 with all three looks.

## A mistake found after the first scoring, before any count (2026-12-25 00:50 UTC). **Put to the keeper; nothing is counted until it is settled**
tornado-scans found it from `control.json` and learning days alone, without any truth of the gate. I haven't opened their scores.
- **What was wrong:** of the ordinary half hours with a first chance of 0.05 and more 50.5 of 100 were taken for learning, of those below only 8.1 (`share.py`). So a low chance looked dangerous. The control said "more likely" the lower the first chance was, for all below about 0.10; in life the share with a tornado to come rises from 2.0 of 100 (0.02 to 0.03) to 15.8 (above 0.4). A and B learned from the same moments. A control that points the wrong way may be too easy to beat, and A may be worse than it could be.
- **The repair:** while learning, every moment gets a fixed term for how often its kind was taken (minus the logarithm of the share). What is learned is then the odds as in life. Same moments, looks, weights, folds, seeds and passes. The control learned that way rises steadily with the first chance.
- **Learned again:** A, B and the control, all with that term (`nets2/`). The first ones (`nets/`) are dropped without having been counted, whatever they would have given.
- **The gate only gets stricter:** wherever A had to be above the control, it now has to be above **both**, the old one and the new one.
- **Tries:** still two (A and B), because no result of the first ones was seen by anybody.

**Settled with the keeper (2026-12-25 00:53 UTC):** all of it agreed, the rule is final again. The first scores (branch tornado-scans-scores, `scores.parquet`) are **dropped, never opened or counted**. Before the count, `left_out.py` looks at the new control and networks on learning days they haven't learned from: the share with a tornado to come has to rise with the score, also below a first chance of 0.05. If not, the keeper hears of it first.

## Learned again, and the look at the left-out learning days (2026-12-25 02:05 UTC). Nothing of the gate opened or counted
`nets2/`, with `control.json` (new) and `control-old.json`; hashes in `nets2/SHA256`. `nets/` is dropped, never counted. Of 100 moments, how many have a tornado to come, from the lowest to the highest fifth of the score (`left_out.py`):

| | below 0.05 (732 to come) | 0.05 and more (975 to come) |
|---|---|---|
| new control | 3.1 2.9 3.1 3.4 3.6 | 4.5 6.1 7.1 10.3 17.7 |
| A | 1.1 2.0 3.7 4.2 6.5 | 2.6 5.0 7.6 12.9 18.1 |
| B | 0.9 1.9 3.3 4.7 7.4 | 2.6 4.6 6.7 12.1 20.6 |

A and B rise at every step. **The control has one small step down below 0.05** (3.1 to 2.9; difference −0.2, 99% range over days −1.3 to 1.0) and hardly rises there (highest minus lowest 0.5, 99% −0.7 to 1.8). By the letter of the agreement that goes to the keeper before the count. For A and B the numbers flatter a little: the pass kept was chosen on the same left-out fold. A isn't ahead of B here; that isn't the gate, but it is seen before it and is written down for that reason.

**The keeper's answer (2026-12-25 02:05 UTC):** count once with `nets2/` as it stands, rule unchanged; a flat control is right below 0.05. A decides. If A fails, B is not a second chance; if both pass, the simpler one may be a question for later.

## THE GATE IS COUNTED, once (2026-12-25 02:07 UTC): **PASSED**
Scores: `scores2.parquet` of tornado-scans-scores, commit 42c47976, SHA-256 6582b0cd…, made by tornado-scans without the truth. Everything printed is in `gate-count.txt`. 664 rows with a tornado 3 to 30 minutes ahead (273 tornadoes, 35 days), 3,700 without. In how many of 100 pairs with the same final chance of path 1 is the score higher for the one with a tornado to come (50 says nothing):

| | all | 99% range | without the three biggest days | 99% range |
|---|---|---|---|---|
| **A, three looks** | **66.7** | 58.1 to 72.8 | 63.8 | 53.9 to 74.0 |
| B, one look | 64.5 | 56.2 to 70.8 | 62.5 | 52.1 to 73.0 |
| new control, no pictures | 54.1 | 47.6 to 60.4 | 53.2 | 46.0 to 63.2 |
| old control | 47.7 | 43.8 to 52.6 | 48.5 | 42.3 to 55.1 |

A minus the new control: +12.5 (99% 5.0 to 19.9), without the three biggest days +10.6 (1.8 to 20.7), with all three looks +13.1 (5.4 to 20.6). All six conditions met. Learned on 2020 to 2022 only, counted on 2023 to 2025: the nearest learning day is 26 days from any gate day.

**What it doesn't say:** that marks get better. These are pairs with the same chance, not marks. What the older looks add isn't shown: A is 2.2 ahead of B and no range was named or counted for that. A also tells a tornado on the ground from an ordinary storm about as well (66.5, 99% 60.0 to 70.0), so it isn't a sign of "still to come" alone. Tries: seven of ten.
