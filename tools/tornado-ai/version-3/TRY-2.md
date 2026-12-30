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

## The pictures of 244 days are read again
Another machine has read them, and they are too large to hand over. So only the pictures of rows that teach or are judged are read here again, by the frozen reader's own parts (`try2_again.py`). Each has to have the same checksum as the first one. If one hasn't, nothing is put in and nothing is learned before that is settled. Tried on three days that are here in full: 155 of 155 pictures the same.
