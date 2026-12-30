# Tries 3 and 4, exactly
Written 2026-12-30, before either has learned. `RULE.md`, parts 2 and 4, stands; examples, days, looks, folds, steps, the part that is kept and the pairs are those of `TRY-2.md`, point "all".

**Question.** Does the network tell coming tornadoes better if it also has to say how rotation goes on (try 3), and how much hail comes (try 4)?

## The added aims
The same inner layer, one last layer for each aim. Only aims, never inputs. Made from tables that know no outcome (`try3_aims.py`).
- **R1:** measured rotation where the storm's tornado usually is (`t_vrot`, m/s, one row every 2 minutes) in the next scan, less now. The next scan is the first later row within 12 minutes with another value.
- **R2:** the highest of it 12 to 18 minutes on, less now.
- Both are divided by their spread on the learning examples. Squared error, 0.25 each, 0.5 together.
- **H:** the highest probability of severe hail on the storm's list (`c_posh`, 0 to 100) in the next 15 minutes, as a share. Cross entropy, 0.25.
- What can't be seen is left out of that aim: no rotation measured now or then, storm gone from the lists.
- Each example weighs in every aim what it weighs in T.

## The tries
- **Try 3:** T, R1, R2. **Try 4:** T, R1, R2, H. All 663 days, seeds 1 to 3, five folds each: 30 networks. Try 4 runs whatever try 3 says, as the rule wants it.
- The part that is kept is picked by the loss of T alone.
- **The number:** wins of T near the marks less the old line's share, mean of three seeds.
- **R stays in** if try 3 is 2 or more above T alone (+16.1). **H stays in** if try 4 is 2 or more above the better of T alone and try 3.
- Single seeds of one network lie about 1 apart, so the mean of three wanders by about 0.5 and a difference of two such means by 0.7. 2 is well beyond that.

**Beside every number stand the old networks A and W in the same pairs,** +14.2 and +14.7 (the keeper, 13:22 UTC). A gain that only brings T to where A and W are is none for version 3.

Shown beside it, deciding nothing: without the three biggest days; how well R1, R2 and H are foreseen on the left-out folds, so that a no can be told from an aim that was never learned.
