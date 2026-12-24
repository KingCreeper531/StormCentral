# The gate: do the last scans tell the overlooked storms apart?

An experiment, not a warning. **Draft: it holds once the days are settled with the keeper and it is committed as final, before any table is opened.**

**Question.** Path 1 gives many tornadic storms only a low chance. Does the published TorNet network (MIT Lincoln Laboratory, MIT license) see more in those storms than its one number says? If not, learning it further has little to stand on.

## Days
Path 1's 140 newer days (`chosen-140.txt` on `tornado-tables`), without those among the 71 days of `tornado-missed`. The other 280 newer days stay unread here: a later count needs them. Folds and gaps: `fold()` and `apart()`.

## Rows
- One row is one storm at one time, as in path 1's tables, with a first chance of 0.004 or more and at least one look not older than 12 minutes.
- **Right** is judged at the place where the tornado usually is (`at_tornado`), with the common judge's times.
- **Low chance:** `second` ("net-line") under the level that gives 2.7 marks a day on these days, and no row of the same storm reached the level in the 30 minutes before.
- Learning uses all rows of the other folds, 3 days clear. Judging uses the low-chance rows only.
- Every tornado weighs the same, however many rows it has. So does every ordinary storm and half hour.

## What the small models may know
Path 1's chance goes in as a fixed starting point, so a model can only add to it.
- **A, one scan:** the network's inner layer (256 values) at the highest place of its map near the storm, and that map's highest value, from the last look.
- **B, up to four scans:** the same of the last four looks within 30 minutes, joined by storm; the newest, the mean of the older ones and the difference between the two.

Both: values scaled, then the first 16 main directions found on the learning days only, then logistic regression. Its strength of shrinking is picked inside the learning days, by folds among them. Nothing else is tuned.

## The number and the bar
Pairs of one tornadic and one ordinary low-chance row with nearly the same chance of path 1 (log odds within 0.1). **The number: in how many of 100 pairs the model's addition is higher for the tornadic one.** 50 says nothing.

A model passes if all three hold:
1. 55 or more;
2. the 99% range lies above 50 (10,000 draws of blocks of 5 days);
3. still above 50, middle value, without the three days with the most tornadoes.

- **A passes:** the network is learned further on our storms.
- **B passes and lies above A:** the network with several scans is built as well.
- **Neither:** stopped, and said so.

Shown beside it, deciding nothing: pairs from the same day only; only rows before touchdown; by distance to the radar.

## What a no would not say
Only one place of the map keeps its inner values, picked near the list's place and not where the tornado usually is. Learning the whole network further can find what is no longer in them. The gate can see middling effects, not small ones.
