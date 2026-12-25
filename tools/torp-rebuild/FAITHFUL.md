# When is the rebuild faithful? Written before any result was seen

Learned on 2011 to 2016 only, tested once on 2017 and 2018. Forest, predictors and labels as in RECIPE.md. Counted per object and scan, at a probability of 50%, as the paper does.

**The paper's numbers for a test like ours.** Ours lacks the 18,067 storms picked by hand. Without them the paper's false share is 2 to 3 points lower: 56.5 of 100 found, about 48 of 100 false, CSI about 0.37. The tornadic share of its test set is then 7.4 of 100 (17,632 of 239,030).

**The same mix.** The false share depends on how many objects without a tornado are in the test. Not all volumes without a tornado are read, only a random part, and each stands for as many as were left out. On top of that every number is given twice: as our mix comes out, and with the objects without a tornado weighted so that 7.4 of 100 are tornadic. **The second one is held against the limits.**

| At a probability of | Found of 100 | Right of 100 of those said | CSI | The paper (found, right) |
|---|---|---|---|---|
| 50% | 50 to 63 | 45 to 58 | 0.33 or more | 57, 50 |
| 70% | 30 or more | 62 or more | | 37, 68 |
| **80%** | **22 or more** | **70 or more** | | 28, 76 |
| 90% | 8 or more | 80 or more | | 13, 88 |

And the area under the ROC curve 0.87 or more, and the highest shear the most important predictor.

- **Faithful:** the rows of 50% and 80%, the area and the predictor, all with their middle values. The rows of 70% and 90% are read off a small chart and hang on few cases; missing one of them is reported and looked into, but doesn't decide.
- **Better than a row's upper end** isn't a failure. A CSI over 0.42 means: look for a leak first.
- The higher levels matter most, because at a few marks a day only the highest probabilities make marks.
- One repair is allowed. If it still falls short after that, there is no contest under TORP's name.

(Changed before 03:31 UTC on 2026-12-25, before anything had been learned: the levels above 50% and the upper ends, after the keeper's notes and the second reader. The first version is in this file's history.)

**Agreed with the keeper before any result of 2017 or 2018** (04:42 UTC):
- **The mix** is the paper's as found by counting (LOG.md): 24,295 volumes. Beside it, deciding nothing: about 5,000 by lot of the scans of 2017 and 2018 that this mix leaves out, because quiet storms on tornado days are what the contest is about.
- **If the second round is replaced** by learning from all objects (chosen on 2011 to 2016 alone, settle.py), that is a change to the paper. Then both ways are tested in the same run, the chosen one counts, and every sentence says "with one change: it learns from all objects". Its chances have another scale, so its rows may be met anywhere on its curve: found 50 or more with 45 or more right and CSI 0.33 or more; found 22 or more with 70 or more right. The area and the best predictor stay.

**Signs that it is the same kind of model** (looked at, not decisive): the highest shear is the most important predictor by far; the Weather Service's Western Region is much weaker (paper: 17 found, 85 false of 100); tornadoes of EF2 and more get higher probabilities.

**Ranges:** 95%, days drawn again 2,000 times.

**Better than the paper?** Good for the opponent, but looked into first: the same storm on both sides, or reports that place the sample.
- The years are apart, so no storm is on both sides.
- Tornadic points *are* placed by the report, in the paper too: the strongest shear within 10 km of it. The automatic objects aren't. So the numbers are also given for the automatic objects alone.

**What the paper leaves open** is settled on 2011 to 2016 only, in folds by year. If it falls short, the reason is looked for there too. The test years aren't used for choosing anything; they are counted again only after a change that has been written down here with its reason.

## The one repair (2026-12-25, written before step 2 was counted)
Step 1 is done (scale.py, LOG.md): the shear from the unsmoothed velocity, 2,000 m across.

**Step 2.** On the first 15,000 volumes of the new reading, each of 2012 to 2016 left out in turn, two seeds, 40 trees, objects under mask 0 as chosen before: at a report the strongest shear anywhere, or only inside the rain mask; two rounds, or all points. The number that decides is the one of settle.py (tornado points found where 70 of 100 are right); a report whose strongest shear changes stays the same report, and one without a row is missed. Within the spread between seeds: two rounds before all points, "anywhere" (the paper's words) before "inside".

**Near the limits** means, for the way taken, in the mean of the left-out years, weighted to 7.4 of 100 tornadic: area 0.85 or more, best CSI 0.30 or more, and 20 or more found where 70 are right (the limits: 0.87, 0.33, 22). All three, or the test on 2017 and 2018 isn't done again and the rebuild has fallen short for good.

**What I expect:** more objects and a higher shear at tornadoes, area perhaps 0.82 to 0.85 where it was 0.80. So more likely than not it stays short.
