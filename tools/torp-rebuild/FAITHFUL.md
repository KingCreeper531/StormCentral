# When is the rebuild faithful? Written before any result was seen

Learned on 2011 to 2016 only, tested once on 2017 and 2018. Forest, predictors and labels as in RECIPE.md. Counted per object and scan, at a probability of 50%, as the paper does.

**The paper's numbers for a test like ours.** Ours lacks the 18,067 storms picked by hand. Without them the paper's false share is 2 to 3 points lower: 56.5 of 100 found, about 48 of 100 false, CSI about 0.37. The tornadic share of its test set is then 7.4 of 100 (17,632 of 239,030).

**The same mix.** The false share depends on how many objects without a tornado are in the test. Not all volumes without a tornado are read, only a random part, and each stands for as many as were left out. On top of that every number is given twice: as our mix comes out, and with the objects without a tornado weighted so that 7.4 of 100 are tornadic. **The second one is held against the limits.**

| | Faithful: all of them | Fallen short: any of them |
|---|---|---|
| CSI at 50% | 0.33 or more | under 0.30 |
| Found of 100 at 50% | 50 or more | under 45 |
| False of 100 at 50% | 55 or less | over 60 |
| Area under the ROC curve | 0.87 or more | under 0.85 |

In between: "nearly", with the reasons looked for before the next step.

**Signs that it is the same kind of model** (looked at, not decisive): the highest shear is the most important predictor by far; the Weather Service's Western Region is much weaker (paper: 17 found, 85 false of 100); tornadoes of EF2 and more get higher probabilities.

**Ranges:** 95%, days drawn again 2,000 times.

**Better than the paper?** Good for the opponent, but looked into first: the same storm on both sides, or reports that place the sample.
- The years are apart, so no storm is on both sides.
- Tornadic points *are* placed by the report, in the paper too: the strongest shear within 10 km of it. The automatic objects aren't. So the numbers are also given for the automatic objects alone.

**If it falls short,** the reason is looked for on 2011 to 2016 by cross-validation with whole days left out. The test years aren't used for choosing anything; they are counted again only after a change that has been written down here with its reason.
