# The recipe: TORP as published, and what our rebuild does

TORP is NOAA NSSL's Tornado Probability Algorithm. Its trained model isn't public. This folder holds **our rebuild of TORP's published recipe**. No number from here is a number of NOAA's TORP. **It doesn't reach the paper's numbers: RESULT.md.**

**Where it was read**
- **[P]** Sandmæl and others 2023, accepted manuscript, full text with all tables: [NOAA repository 48189](https://repository.library.noaa.gov/view/noaa/48189)
- **[M]** Mahalik and others 2019, the slope method (LLSD), full text: [NOAA repository 25111](https://repository.library.noaa.gov/view/noaa/25111)
- **[H]** Hazardous Weather Testbed summary: [NOAA repository 71175](https://repository.library.noaa.gov/view/noaa/71175)

**Not read:** the thesis at shareok.org (our network doesn't allow the host), the publisher's own pages, the technical reports of the Radar Operations Center on unfolding. The figures of [P] only as text, so its curves by range (Fig. 9) and thresholds (Fig. 7) aren't read off.

## Point by point
| Step | The paper | Ours |
|---|---|---|
| Radar | Level II, one radar, 0.5° tilt; "very limited testing" from 0.3 to 1.9° [P 3a1, 4] | The lowest scan, 0 to 0.75°; velocity from the Doppler cut, the rest from the surveillance cut before it |
| Cleaning | 3 × 3 median on every field [P 3a1], where at least 5 of the 8 gates around are there [M 2] | The same |
| Unfolding | The radar network's own two-dimensional method (Build 19) [P 3a1] | The app's own, `unfoldSweep` on main, lowest tilt only, the same for all years (unfold.ts). **Open:** theirs differs, and the paper calls bad velocity its biggest source of false alarms |
| Azimuthal shear | Least squares plane, 2,500 m across and 750 m deep, equal weights, at least 3 × 3 gates, at most 51 rays [M 3] | The same. Our rule for the number of rays gives [M]'s own turning points (3 rays from 72 km on, 51 rays to 6 km) |
| … after the repair | | Not smoothed, 2,000 m across: nearer to the paper's counts, no better (RESULT.md) |
| Range shear ("DivShear") | 750 m across, 1,500 m deep [M 3] | The same |
| Slopes of the other fields | Azimuth, range and total, "following Mahalik" [P 3a1]. **Open:** kernel | The two kernels above, total = length of both |
| Gates missing in a kernel | **Open** | Two thirds of the kernel must be there |
| Objects | Touching gates with shear of 0.006 per second and more, at least 4 gates, to 160 km [P 3a2, Table 1] | The same |
| Rain mask | Median, 20 dBZ, "double despeckling", dilated; takes away "a large amount of VR noise, especially near-radar ground clutter" [P 3a2]. **Open:** sizes, and they matter a lot | Single gates (4 of 8 neighbours), then whole areas under a size; dilated by 1 km. The size (0, 10, 50 or 200 km²) is chosen on 2011 to 2016 |
| Joining | Within "9 km or two times the azimuthal spacing, whichever is smaller", though Table 1 and the tests between 5 and 15 km say 9 km | 9 km: the text's rule would never give 9 km. The strongest gate is the centre |
| Following in time | From the last four places or the 0 to 6 km wind; probability doesn't use it [P 3a2] | Not needed for the probability, left out |
| Predictors | Lowest, 25%, middle, 75% and highest value within 2.5 km of the centre; 62 kept after leaving out one of each pair with correlation over 0.7, all listed with their importance [P Table 2] | Exactly those 62; all 121 are stored |
| Missing predictors | The mean of the learning set, if at least 75% are there [P 3a3] | The same |
| Forest | scikit-learn: 500 trees, entropy, depth 10, **every predictor at every split**, at least 3 in a leaf and 5 to split, bootstrap, "balanced_subsample" weights [P Table 3] | The same. No calibration in the paper, none here |
| Points for learning, 1 | Every storm report (tornado, hail, wind) 2011 to 2016, a minute apart on a straight line, nearest radar, volumes within 5 min; the strongest shear within 10 km + 25 m a minute from the nearer end, scan within 90 s. Only surveyed tornadoes [P 3a3] | The same |
| … left out | Hail and wind reports "within an hour of any tornado report" | Taken literally: a tornado anywhere in the country. **Open** in the paper, but read this way, and with only the scans within 90 s of such a report, there are 86,700 volumes for 2011 to 2018; the paper has 86,124. With every volume within 5 minutes and no such hour it would be 253,297 |
| Points for learning, 2 | All automatic objects of those scans: tornadic within 5 min and 20 km of any tornado's point; of the others only the false alarms (over 50%) of a first forest learned on the points of kind 1 [P 3a3] | The same |
| Size | 166,145 points, 10.4 of 100 tornadic, from 86,124 scans (2011 to 2018) | 62,405 volumes of 2011 to 2016, 24,295 of 2017 and 2018, all of them read |
| Test | 2017 and 2018: all of the above, all other automatic objects, tornadoes from other sources, and 18,067 storms picked by hand; 257,097 points, 6.9 of 100 tornadic. A tornado's point under 0.006 counts as 0% [P 3a3, 3c] | The same without the ones picked by hand |

**What this means for the comparison.** An automatic object 15 km from a tornado, or 5 minutes before it, counts as tornadic in the paper. Its 56 found and 50 false of 100 are counted per object and scan, not per tornado. They can't be set beside the judge's numbers.

## New: NOAA has a second form too
In 2024 NSSL tested forests that look ahead [H]: **the same predictors, also learned on 2011 to 2016**, one each for points from 0–5 up to 0–30 minutes before the tornado, picked by hand. So our second form (a tornado from 5 minutes before to 30 after) isn't an invention of ours: it has a published example. Its results aren't in [H].

## The paper's numbers to be held against (at 50%)
- 56.5 of 100 found, 50.4 of 100 false, CSI 0.359, area under the ROC curve 0.89 (9,999 right, 10,156 false, 7,633 missed, 229,309 rightly none)
- Without the ones picked by hand the false share is 2 to 3 points lower
- The Weather Service's Western Region: 17 of 100 found, 85 of 100 false
- Most important predictors: highest shear 0.29, 25% value of the total velocity slope 0.14; all others under 0.05
