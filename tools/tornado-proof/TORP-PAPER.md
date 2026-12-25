# What the TORP paper says

Notes in our own words for whoever rebuilds TORP (2026-12-25). Two papers, both free in NOAA's own library, which can be opened where the journal's site can't:
- **[T]** Sandmæl et al. 2023, *The Tornado Probability Algorithm*, Weather and Forecasting 38, 445–466, [accepted version](https://repository.library.noaa.gov/view/noaa/48189). Pages are the manuscript's own (printed at the bottom).
- **[G]** Mahalik et al. 2019, *Estimates of Gradients in Radar Moments Using a Linear Least Squares Derivative Technique*, the same journal 34, 415–434, [final version](https://repository.library.noaa.gov/view/noaa/25111). TORP's gradients come from there. Pages are the journal's.

What is read from a chart says "about". What isn't in either paper stands in the last section, not among the facts.

## 1. The radar data [T 7–9]
- Level II from Amazon's archive, **one radar, the 0.5° scan**. Six fields: reflectivity (ZH), velocity (VR), spectrum width (SW), differential phase (PhiDP), correlation (RhoHV), differential reflectivity (ZDR).
- Velocity is dealiased first, with the methods of the radars' own software Build 19.
- Every field goes through a **3 × 3 median** before anything is taken from it. [G 417]: three azimuths by three gates; the middle gate gets the median if at least five of the eight around it hold data; missing and range-folded gates stay out.

**Gradients (LLSD)** of all six fields, each in three forms: across the beam (AzGradient), along the beam (RanGradient), and the total one.
- [G 418–420] A flat plane is fitted by least squares to the gates around each gate, all terms kept (the older short form assumed symmetry). Its slope along the azimuth and along the range are the two gradients. Distances in metres, all gates weigh the same.
- [G 427] Total gradient = square root of the sum of both slopes squared.
- **AzShear** = the azimuthal slope of VR, window **2,500 m across, 750 m along** the beam. **DivShear** = the slope of VR along the beam, window **750 m across, 1,500 m along** [G 421].
- [G 421–422] The number of radials in the window is worked out anew at each range: at least 3 radials and 3 gates, at most 51 radials (matters within 6 km). From about 72 km on the 2,500 m can't be kept, 3 radials are wider than that.
- AzShear is about half of the real rotation (vorticity) [G 423].

## 2. Finding the objects [T 9–12]
1. All gates with **AzShear ≥ 0.006 per second** that touch each other are one object. Fewer than 4 gates: dropped. In 2011–2018, 92 of 100 scans with a tornado on the ground and 68 of 100 with any severe weather reach that value.
2. Only within **160 km** of the radar.
3. A reflectivity mask against noise: ZH ≥ 20 dBZ, isolated spots removed twice, then the mask is widened, so that rotation in weak echo stays in.
4. Objects close together become one, and the one with the strongest AzShear gives the name. The distance is 9 km or twice the spacing between beams, whichever is smaller.
5. The object's middle is its **largest AzShear**.
6. All values of every field and gradient **within 2.5 km** of the middle are gathered. From them come five numbers each: smallest, 25th percentile, median, 75th percentile, largest.
7. Only cyclonic rotation (the other kind is switched off).
8. **Tracking:** the strongest objects first; where an object should be comes from its last four places, or from the mean wind between 0 and 6 km (RAP model) while it has no past; it is the same object if it lies within 9 km of that; at most 15.5 m/s [T 8]. Tracking doesn't change the probability.
9. For display, an object **within 30 km of the radar needs 30%** [T 21].

## 3. The 62 inputs [T 13–15]
From all fields and gradients, one of every two that go together with a correlation above 0.7 was left out. Rank and weight in brackets, as in Table 2 (1 = the most important; the weights add up to 1). "Absolute" = without the sign.

| Field | rank (weight) |
|---|---|
| AzShear | min **8** (0.023), p25 **34** (0.006), median **5** (0.032), max **1** (0.293) |
| DivShear | min **25** (0.009), median **26** (0.008), p75 **28** (0.007), max **16** (0.011) |
| PhiDP AzGradient | median **39** (0.005) |
| PhiDP RanGradient | min **42** (0.005), p25 **12** (0.015), median **11** (0.016), p75 **3** (0.045) |
| PhiDP Gradient | min **50** (0.004), median **13** (0.014), max **30** (0.007) |
| PhiDP itself | min **27** (0.008), max **22** (0.009) |
| Distance from the radar, in steps of 20 km | **17** (0.010) |
| ZH AzGradient | min **37** (0.005), median **19** (0.010), max **33** (0.006) |
| ZH RanGradient | min **18** (0.010), median **23** (0.009) |
| ZH Gradient | min **41** (0.005), max **10** (0.017) |
| ZH itself | min **7** (0.026), max **4** (0.043) |
| RhoHV AzGradient | p25 **56** (0.003), median **62** (0.002), p75 **61** (0.002) |
| RhoHV RanGradient | median **57** (0.003) |
| RhoHV Gradient | min **59** (0.003), max **15** (0.011) |
| RhoHV itself | min **9** (0.019), median **31** (0.006), max **14** (0.013) |
| SW AzGradient | min **44** (0.004), p25 **47** (0.004), median **60** (0.003), p75 **48** (0.004) |
| SW RanGradient | min **21** (0.009), p25 **40** (0.005), median **55** (0.003), p75 **29** (0.007) |
| SW Gradient | min **51** (0.004) |
| SW itself | min **20** (0.009), max **35** (0.005) |
| VR Gradient | min **49** (0.004), p25 **2** (0.137) |
| VR itself, absolute | min **38** (0.005), median **54** (0.003), max **6** (0.031) |
| ZDR AzGradient | median **43** (0.005) |
| ZDR RanGradient | min **46** (0.004), p25 **52** (0.004), median **53** (0.003), p75 **36** (0.005) |
| ZDR Gradient | min **58** (0.003) |
| ZDR itself | min **45** (0.004), median **32** (0.006), max **24** (0.009) |

Largest AzShear alone has 0.29 of the weight, the 25th percentile of VR's total gradient 0.14, no other more than 0.05. In the paper's table "RadGradient" of PhiDP is the RanGradient.

Missing inputs are filled with their mean over the learning days; at least 75 of 100 have to be there [T 12].

## 4. The trees [T 12–16]
scikit-learn's `RandomForestClassifier`: **500 trees**, `criterion="entropy"`, `max_depth=10`, `max_features=None` (every split sees all 62), `min_samples_split=5`, `min_samples_leaf=3`, `class_weight="balanced_subsample"`, `bootstrap=True`, the rest as it comes. The settings were found with a grid search, five folds. The answer is the mean of the trees' shares.

One example tree in the paper splits first at a largest AzShear of 0.01286, then at a 25th percentile of the VR gradient of 0.00180 or 0.00311 (all per second). That helps to check the units.

## 5. The learning sample [T 16–19]
- **Learning 2011–2016, testing 2017–2018.** All reports of tornadoes, hail and thunderstorm wind in Storm Events, also those below the severe limits, once a radar had dual polarization.
- Each report is laid out minute by minute on a straight line from start to end. For each minute the **nearest radar's** volumes within 5 minutes: 86,124 scans at 0.5°.

**A. Objects at reports**
- A report's minute is tied to the largest AzShear in a scan within 90 seconds, within **10 km**, plus 25 m for each minute away from the report's start or end. Each AzShear maximum counts once.
- Tornado minutes only from reports with the source "NWS Storm Survey".
- Other reports are the "no": but none within an hour of any tornado report.

**B. Objects of strong rotation**, found as in section 2 anywhere in the same scans
- "Yes" if a tornado minute, from a report of any source, lies within **5 minutes and 20 km**.
- "No" otherwise.

**Two rounds.** First trees from A alone. They called too much noise a tornado. So the final trees learned from A, plus B's "yes" objects, plus those "no" objects of B that the first trees had given more than 50%. Together **166,145 objects, 17,336 of them tornadic (10.4 of 100)**.

## 6. The test sample [T 19–20]
2017–2018, 257,097 objects, 17,632 tornadic (6.9 of 100):

| Part | objects |
|---|---|
| Made like the learning sample | 99,581 |
| B's "no" objects that the first trees had got right (50% or less) | 137,593 |
| Tornado reports of other sources without a strong object; largest AzShear at least 0.0009 | 2,096 |
| Storms without a tornado in the same scan as one with a tornado, picked **by hand**, not within 90 seconds and 15 km of it | 18,067 |

So without the hand-picked ones the test is simply: every object of the scans near reports, plus the reports themselves. A tornadic object under 0.006 AzShear counts as 0%, a miss [T 25].

## 7. The numbers to meet
**At 50%, 2017–2018** [T 25, 27]: 9,999 hits, 7,633 misses, 10,156 false, 229,309 rightly quiet.

| | found (POD) | false share (FAR) | CSI | false per quiet object (POFD) | AUC |
|---|---|---|---|---|---|
| Table 6, and page 31 for the AUC | 0.565 | 0.504 | 0.359 | 0.047 | 0.89 |
| worked out from the four counts | 0.567 | 0.504 | 0.360 | 0.042 | |

**At other levels** (Fig. 7, about):

| level | 10% | 20% | 30% | 40% | 50% | 60% | 70% | 80% | 90% |
|---|---|---|---|---|---|---|---|---|---|
| found | 0.96 | 0.91 | 0.82 | 0.70 | 0.57 | 0.46 | 0.37 | 0.28 | 0.13 |
| right of those said | 0.08 | 0.18 | 0.28 | 0.38 | 0.50 | 0.60 | 0.68 | 0.76 | 0.88 |

- **The high end matters most for our proof:** at a few marks a day only the highest probabilities make marks.
- **It says too much:** objects with 50% had a tornado in about 25 of 100 cases, with 70% about 45, with 95% about 90 (Fig. 8). Most objects get 10 to 20%.
- **By distance** (Fig. 9, about): found 0.56 under 20 km, 0.66 at 40 to 60 km, 0.53 at 100 to 120, 0.49 at 140 to 160; false share 0.42 at 40 to 60 km, 0.70 at 140 to 160.
- **By storm** [T 32], hand-labelled, without noise: single storms 57 found and 10 false of 100, lines 56 and 15, tropical storms 50 and 13.
- **In the West** 17 found, 85 false of 100 [T 34].
- Without the hand-picked storms the false share is 2 to 3 points lower [T 28].
- Beside the radars' TVS (surveyed tornadoes, within 100 km): TORP 0.61 found, 0.17 false; TVS 0.17 and 0.04, with all of its false alarms 0.72 [T 27, 35].

## 8. What the authors say about it
- It says what is **happening now**. A version that learns from the hour before a tornado was planned in 2023 [T 39]. Whether there is one by now isn't known here.
- The biggest weakness is bad velocity: failed dealiasing, side lobes from hail, clutter [T 38].
- The probability can jump from scan to scan [T 37].

## 9. Where the paper leaves something open, or doesn't fit together
Try these on 2011 to 2018 only, and take the stronger way (TORP.md).
1. **Windows of the gradients** of the other five fields, and which window VR's total gradient uses. [G] only gives AzShear and DivShear, and says that the direction of the gradient should be the longer side.
2. **Dealiasing.** Build 19's code isn't in the paper. Any other method has to be checked on strong, small rotation: that is where TORP lives.
3. **Merging.** The text says 9 km or twice the beam spacing, whichever is *smaller*; that is 1.7 km at 100 km. Table 1 only says 9,000 m, and the reason given (one object a storm) fits 9 km.
4. **The hour without tornadoes** around other reports: no distance is given.
5. **Extra 0.5° scans** in the middle of a volume: not mentioned. In our proof they all count.
6. Whether the reflectivity mask also hides values when the 2.5 km are gathered, or only shapes the objects. And how many gates have to hold data.
7. Which objects of A stand twice when B finds them too ("duplicates were removed" is said of the test sample).
8. **Counts that differ a little:** the four test parts add up to 257,337, not 257,097; hand-picked storms are 18,067 on page 20 and 20,273 on page 28; "TORP 1-1" and "TVS 1-1" are called the same 11,089 cases, but TORP's four counts add up to 18,113. So don't aim closer than a few points of 100.

## 10. For the work itself
- The old files are there (looked up): `unidata-nexrad-level2`, until mid-2016 packed whole with gzip (`…_V03.gz`, `…_V06.gz`, 2 to 13 MB), after that in blocks. The 0.5° scan stands at the beginning, so the first part of a file is enough; extra lowest scans stand later in it.
- 86,000 scans aren't needed for a faithful forest. But the share of tornadic objects and the four parts have to be like the paper's, or the false share can't be compared.

## 11. The paper's azimuthal shear is larger than the rebuild's
Found by the keeper on 2026-12-25 at 09:47 UTC, after the rebuild had fallen short of the paper's numbers (`RESULT.md` on `torp-rebuild`). Only its learning years were used, no test year. The paper's own counts show it in four places that don't hang on each other:

| | the paper | the rebuild as it is |
|---|---|---|
| tornado reports with 0.006 or more, all / surveyed | 92 / 98 of 100 [T 9, 19] | 84 / 90 |
| scans with any severe weather with 0.006 or more | 68 of 100 [T 9], so about 65 for hail and wind alone | **31 for hail and wind here, 43 in the rebuild's own larger count** (corrected, see below) |
| first question of the example tree: largest AzShear over | **0.0129** [T 13] | 0.0073 and 0.0062, in the middle of 40 and 60 trees |
| objects in the test, for as many volumes | 1.6 to 1.9 times as many | 1 |

A factor of about 1.5 to 2 seemed to be missing. The second question of the example tree, the 25th percentile of VR's total gradient, has nearly the same threshold in both (0.0018), so it isn't a mistake of units: only the *peaks* are too small. Smoothing does that.

**Tried** (`torp_scale.py`: 1,400 volumes of 2013 to 2016, the strongest shear at each report), of 100 reports with 0.006 or more:

| Shear from | surveyed tornadoes | all tornadoes | hail and wind | objects a volume |
|---|---|---|---|---|
| **the paper** | **98** | **92** | **about 65** | |
| median first, window 2,500 m (as it is) | 90 | 83 | 31 | 5.6 |
| no median first, 2,500 m | 93 | 90 | 52 | 8.6 |
| median first, 1,500 m | 91 | 85 | 46 | 9.4 |
| **no median first, 1,500 m** | **95** | **91** | **66** | |

- So the paper's shear seems to come from velocity that wasn't smoothed before, perhaps with a narrower window too. The text allows it: the median is named for the fields "before the algorithm extracts the object-based values" [T 7], and the shear comes from another program. [G] does say that its fields are smoothed first.
- **It isn't shown that this makes the rebuild better.** The largest shear alone tells tornadoes from hail and wind *less* well that way (area 0.78 to 0.84 instead of 0.85). What it brings is a nearer copy: more tornadoes over the threshold, more objects, and perhaps the second round of learning, which breaks down now.
- **Something else that costs skill:** at reports the rebuild takes the strongest shear within 10 km *without* the reflectivity mask, so also noise in clear air. With the mask the largest shear alone reaches an area of 0.86 (surveyed 0.91 instead of 0.89).

**Corrected 2026-12-25 10:52 UTC, my mistake.** The column for hail and wind stood too low here (26, 48, 41, 63). I had taken the reports from the rebuild's learning table. That table keeps one row for a place, so a report whose peak was also an automatic object was missing from it, and those are the ones with a large shear: 56 of 100 of the missing reports have 0.006 or more, 26 of 100 of the others. Now every hail or wind report from hours without a tornado counts (922). The rebuild's session found the difference: its own count has 43 before the repair. So the gap was real but smaller than I had said.

**What became of it: nothing gained.** The rebuild took no median and 2,000 m by the paper's counts (93, 89 and 66 of 100, 9.5 objects a volume). On its learning years, each left out in turn, the area is 0.787, before 0.793. The mask at reports gave 0.006. The two rounds of learning still break down (0.50 to 0.54). **So the small shear wasn't the reason,** and what makes the paper's recipe work for its authors and not for us isn't known.
