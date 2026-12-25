# Our rebuild doesn't reach the paper

**Final, 2026-12-25.** The one test on 2017 and 2018 fell short (below). The one repair didn't bring the learning years near the limits either, so the test wasn't done again, and there is no further try.

## The one repair
The keeper had found on the learning years that our azimuthal shear is smaller than the paper's. Made again by the paper's own counts (no smoothing before, 2,000 m instead of 2,500), it came nearer to four of five of them (LOG.md). Then, with 15,000 volumes, 2012 to 2016 each left out in turn, two seeds, weighted to 7.4 of 100 tornadic:

| Learned from | Shear at a report | Area (0.85 needed) | Best CSI (0.30) | Found where 70 are right (20) |
|---|---|---|---|---|
| **all objects** | **inside the rain mask (taken by the rule)** | **0.787** | **0.23** | **16.5** |
| all objects | anywhere | 0.781 | 0.23 | 16.4 |
| two rounds, as in the paper | anywhere | 0.504 | 0.08 | 3.3 |
| two rounds | inside the rain mask | 0.535 | 0.08 | 2.4 |

- **All three conditions missed, in no year near.** Before the repair, with the same number of volumes, the area was 0.793, so nothing was gained. In the unweighted mix, tornado points found where 70 of 100 are right: 23.3 now, 24.7 before.
- **The larger shear brings more objects, but not more knowledge.** The paper's two rounds are now no better than chance. So the smaller shear wasn't why they broke down.
- I had expected an area of 0.82 to 0.85. That was wrong too.

**What remains unknown** is why the paper's recipe gives its authors 0.89 and us 0.82. Its counts can be met, its skill can't. Only the authors can say.

# The one test on 2017 and 2018: fallen short

2026-12-25, limits from FAITHFUL.md, written before. All numbers are of **our rebuild of TORP's published recipe**, not of NOAA's TORP. Learned on 2011 to 2016 (62,239 volumes), counted on 24,264 volumes of 544 days: 151,841 objects, 9,410 tornadic. Weighted to the paper's share of tornadic objects (7.4 of 100); ranges 95%, days drawn again.

| | Needed | **With one change: learns from all objects** (counts) | Two rounds, as in the paper (shown) | The paper |
|---|---|---|---|---|
| Area under the ROC curve | 0.87 | **0.816** | 0.607 | 0.89 |
| At 50%: found of 100 | 50 to 63 | 72.0 [69.6 to 74.2] | 66.1 [64.3 to 67.9] | 57 |
| right of 100 said | 45 to 58 | **21.3 [20.2 to 22.4]** | 9.7 [9.4 to 9.9] | 50 |
| CSI | 0.33 | **0.20 [0.19 to 0.21]** | 0.09 [0.09 to 0.10] | 0.36 |
| At 80%: found, right | 22, 70 | 31.3 [29.6 to 33.1], **50.2 [47.7 to 52.4]** | 18.2, 13.6 | 28, 76 |
| At 90%: found, right | (8, 80) | 17.5 [16.2 to 18.9], 69.3 [66.2 to 72.2] | 7.2, 81.8 | 13, 88 |
| Anywhere on its curve: best CSI | 0.33 | **0.25** | 0.10 | 0.36 |
| found where 70 are right | 22 | **16.9** | 7.9 | about 35 |
| Most important predictor | highest shear | **highest reflectivity** (0.36; highest shear 0.11) | highest shear (0.41) | highest shear (0.29) |

Neither way meets the limits, the paper's own by far the least.

**Other counts of the way that counts**
- Only the points of reports (3,624 tornadic, 15,456 hail and wind): area 0.88; at 50% 73 found [70 to 76] and 71 right [66 to 76], CSI 0.57 [0.52 to 0.61]; at 80% 45 and 93. The paper's nearest table (surveyed tornadoes within 100 km against other reports): 61, 83 and 0.54. Another sample, so only roughly comparable.
- Only automatic objects: area 0.86, but at 50% 18 of 100 right.
- Western Region (166 tornadic objects): area 0.61, at 50% 27 found [17 to 36]. Much weaker there, as in the paper.
- Middle probability: EF0 0.59, EF1 0.81, EF2 0.91, EF3 0.89 (110 points), EF4 0.97 (11).
- Tornado reports in a scan without any row: 98 of 4,034 (2.4 of 100). Counted as missed they take less than one point off "found".
- **The scans the paper's mix leaves out** (5,000 by lot, 4,614 with objects): of the automatic objects without a tornado 24.2 of 100 are over 50% and 3.1 over 80%; in the paper's mix 23.1 and 2.7. So they aren't much harder.

**Why?** Partly known.
- What it misses isn't the main thing: tornadoes at reports are separated about as well as the paper's. **It calls too many storms without a reported tornado tornadic:** where 57 of 100 are found, 28 are right, the paper has 50.
- These aren't noise, as I had thought: in the learning year 2015 (left out of the learning), of the false ones over 80% none had an echo under 40 dBZ and 2 of 100 an impossible speed; 23 of 100 were within 30 minutes and 40 km of a tornado. They are real storms with rotation.
- The number of learning points fits the paper (LOG.md), but its test has 1.6 to 1.9 times as many objects as ours, of both kinds. Perhaps it also read the extra lowest scans in the middle of a volume; ours reads the first only.
- **Not known:** why the paper's second round works and ours breaks down. What is left open there (its unfolding, its quality control of the reflectivity, the slopes' windows) may matter more than the paper lets one see.

**What may be said:** our rebuild doesn't reach the published numbers. A win against it says nothing about TORP, and it says nothing against the paper that we couldn't repeat it: steps we don't know may be missing.

The tested version is the code of commit 503735f8. Since d7b79d2e `recipe.py` holds the repair, which wasn't tested and isn't better.
