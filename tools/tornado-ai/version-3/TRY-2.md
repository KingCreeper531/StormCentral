# Try 2, exactly
Written 2026-12-30, before a network of version 3 has learned anything. `RULE.md` (parts 2, 4 and 9) stands; this says how it is done where the rule leaves room. **Agreed with the keeper on 2026-12-30, 01:09 UTC,** with one addition (every small point learns twice) and three smaller ones, all taken in.

**Question.** Does network A get better at "one touches down here in 3 to 30 minutes" when it learns from more days?

## Examples
- Rows of the radar-only lists of `teach` at a first chance of 0.02049 and more, that is where pictures were made. The place is the one where the tornado usually is.
- **Yes:** a mark begun there and then would be right about a tornado that touches down 3 to 30 minutes later. **Neither:** right about one on the ground, just over or less than 3 minutes away. **No:** the rest.
- Drawn once, as in tornado-ahead (`pick.py`, seed 0): up to five moments of a storm with a yes, 5 minutes or more apart; every ordinary storm and half hour once, one row of it at random, 5,100 of a first chance of 0.05 and more and 1,800 below. The fixed term for how often each kind was taken, too.
- **A point with fewer days uses the same examples, only those of its days.** So nothing but the number of days changes.
- Looks: the newest of the last 12 minutes, 55 seconds after its last ray, and those within 3 minutes of 6 and 12 minutes before it, as in `radar-only/nets.py`.

## Points

| Point | Days | Networks |
|---|---|---|
| an eighth, a quarter, half | drawn by lot from the 663, three draws each (seeds 1 to 3); the smaller lie within the larger ones | 90 |
| all | the 663, seeds 1 to 3 | 15 |

Each five times, without one fold and the 3 days beside it.

- **Every small point's network learns twice,** each time with its own full curve of step sizes: once with as many steps as "all", in 25 parts, and once with 25 passes over its own days. The one with the lower loss on the left-out fold is kept. "All" learns once, because there both are the same. Why: with 25 passes alone an eighth of the days would take an eighth of the steps and be worse for that; with the steps of "all" alone it would have learned its days by heart before the steps get small. Either makes the line too steep. The choice between the two is one more for the small points, so it can only make the line flatter. The line for each way alone is shown and decides nothing.
- **The weights of the examples:** for learning, worked out on the point's own learning days; for the loss on the left-out fold, the same for every point.
- **The first chance in the last layer comes from forests of all days for every point.** Only the network's days change.
- **The part that is kept** is picked by the loss on the left-out fold, as in network A. The same fold is judged, so all numbers flatter a little, those of every point alike.

## The number
- Rows of the left-out folds with a chance of "without" of 0.09841 (half the level) and more, and with a newest look.
- A yes and a no **of the same fold**, because networks of two folds don't share a scale, with log odds of "without" at most 0.2 apart. In how many of 100 pairs is the network's T higher for the yes? A tie is half.
- Every tornado weighs the same, and every ordinary storm and half hour.
- **Less the old line's own share** in the same pairs ("without" alone). A point is the mean of its three.
- What that means here, from made-up scores on the rows of 419 days (`try2_made_up.py`): the old line itself wins 55 of these pairs, so a score that knows nothing stands at about -5, one that repeats the old chance at 0. **+14 is therefore 69 of 100, not 64** as `RULE.md`, part 4, thought when it said what +14 means. The bar is the fixed one, +14, and stays: this makes it harder, not easier.
- 90% and 99% ranges over blocks of 5 days, 10,000 draws. They are shown and decide nothing: the rule asks for middles.

## It goes on if all three hold (`RULE.md`, part 4)
1. "All" beats half by 2 or more.
2. Half beats a quarter.
3. The line through the four points (weights 1, 2, 4, 8; across: doublings of days) stands at +14 or more, 1.49 doublings beyond all.

Shown beside it, deciding nothing: over all left-out examples (first chance of 0.02049 and more); without the three biggest days; how many yes rows and tornadoes there are near the marks.

## First, on made-up numbers
Pictures that hold a weak sign known to us, and pictures without any: the count has to find the first and give about 0 for the second. The one without a sign runs through all four sizes: the line has to be flat about zero. This runs before the first real network.

**Without a sign, counted 03:20 UTC** (`try2-made-up.txt`; 419 days, 5 parts instead of 25): an eighth -1.1, a quarter +1.0, half +0.6, all +3.1; the line +1.3 a doubling and +4.8 at 2.8 times. It says NO, as it should, but it isn't quite flat:
- "All less half" came to +2.5 without any picture to learn from. **So the first condition alone can be met by luck.** What stops luck here is the line: +4.8 where +14 is asked.
- The 90% ranges of "all" (-1.1 to +6.1) and of the line (-1.0 to +9.2) hold zero. A small real lead is possible too: these networks still get km to the radar, the beam's direction and the first chance, which a larger number of days teaches better.
- Single draws of one point lie up to 10 apart. A difference of 2 between two points means little by itself.

**With a sign in half of the yes rows, counted 04:31 and 04:42 UTC** (419 days, "all" only, one seed):
- *A clear one* (a bright patch of 14 x 14 points in one layer of the newest look), 6 parts: the network wins **89.7 of 100 pairs** near the marks, the old chance 55.3. Among the yes rows it tells those with the sign from those without in 97 to 100 of 100 pairs. So rows, pictures, learning and count work together.
- *A faint one* (8 x 8 points, one width of the noise), 10 parts: 57.8, no more than without any sign. It noticed the patch weakly (52 to 64 of 100). **So from some 400 examples this network misses a sign that weak,** and a no in try 2 doesn't say that the pictures hold nothing.

## The pictures of 244 days are read again
Another machine has read them, and they are too large to hand over. So only the pictures of rows that teach or are judged are read here again, by the frozen reader's own parts (`try2_again.py`). Each has to have the same checksum as the first one. If one hasn't, nothing is put in and nothing is learned before that is settled. Tried on three days that are here in full: 155 of 155 pictures the same.

**Done 04:31 UTC: 13,496 pictures of 152 days, all 13,496 the same.** On the other 92 of the 244 days no row that teaches or is judged has a look.

## What goes in (04:32 UTC)
663 days; 8,159 examples, 1,339 of them with a tornado to come; near the marks 23,834 rows are judged, 1,816 of them with a tornado to come (377 tornadoes).

## The result (counted 2026-12-30, 13:20 UTC): it goes on
105 networks, 8.6 hours. "Without" has no network. In pairs near the marks, wins of 100 less the old line's own 54.4:

| Days | T | 90% range | the three draws | without any picture (419 days) |
|---|---|---|---|---|
| an eighth | +6.4 | +3.4 to +8.9 | 7.4, 5.2, 6.5 | -1.1 |
| a quarter | +8.6 | +5.2 to +11.1 | 9.9, 6.4, 9.5 | +1.0 |
| half | +13.4 | +10.2 to +15.8 | 11.2, 12.8, 16.2 | +0.6 |
| all | **+16.1** | +12.5 to +19.0 | 15.5, 17.1, 15.8 | +3.1 |
| line, 2.8 times the tornadoes | **+21.3** | +16.8 to +25.0 | | +4.8 |

- **All three conditions hold:** all less half +2.7 (2 asked), half less a quarter +4.8, the line at +21.3 (+14 asked). The line decides; 2 pairs mean little by themselves. Without the three biggest days +20.0, each way of learning alone +21.5 and +21.1. All in `try2.txt`.
- **What it says:** this network gets better with more days, about 3.4 pairs of 100 for each doubling, and nothing shows yet that it stops.
- **What it doesn't say: that version 3 gains by it.** The bar was fixed against a list without a network, and there our **old networks A and W already stand at +14.2 and +14.7** on the same rows (`try2_check.py`). T with all days is 2 pairs ahead of them, its three seeds together 3. Both are in the package already. What more days could add on top is the way from +16 to about +21, if the line holds.
- **The networks without any picture have a slope of their own,** +1.4 a doubling and +4.8 at 2.8 times. So the pictures give about +2 of the +3.4 a doubling, and about +16 of the +21. Roughly, because those were made on 419 days and with 5 parts.
- The bar of +14 was thus nearly met before any new day, and I didn't see that when I wrote it. The old network's place in these pairs should have stood beside the bar.
- By my own table (`../VERSION-3.md`) 5 more pairs are worth hardly anything at the marks. Tries 7 and 8 ask that question.
- The pass of each network is picked on the fold it is judged on, so all points flatter a little.
