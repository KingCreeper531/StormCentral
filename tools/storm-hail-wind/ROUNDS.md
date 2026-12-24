# Hail and wind: the log

Definitions and what decides: `DATA.md`. Every idea is written here before its result is known, at most ten. The same bar for all: at 60 minutes, right marks at as many marks a day as NOAA's version 3 makes at 50% (2 inches: as many as "2 inches on radar" makes), 99% range above zero, and above zero without the three biggest days.

## Where version 3 can be compared
- 74 free days since 2025-08-06, live files.
- 126 free days of 2023, from the storms and models its makers published (`published.py`). They hold only the first half of each storm's life and no short storms, about 40 of 100 storm minutes (first written here: a random 40 of 100; that was wrong, found on 2023-06-15 before any idea was counted). Everybody is counted at just these minutes, so comparisons are fair, but the shares themselves aren't those of ordinary days, and it says nothing about storms that are dying.
- 93 days (53 of them with version 3) are my own check: nothing is counted on them before a version is ready (`check-days.txt`).

## Ideas, written 2026-12-24 before any was run
1. **Trees on the storm's numbers now and over the last 30 minutes.** The numbers of the ProbSevere files and what `features.py` makes of them; not NOAA's chances. One model for each danger. Learned from all days read, each day scored by a model that hasn't learned from it or the 3 days around it.
2. **The same, learned only where people live** (5,000 within 10 km). In empty country hail without a witness teaches "no hail". Counted on all storms like every other idea.
3. **NOAA's chance and mine together:** one small curve on both, fitted on other days. If mine adds nothing to NOAA's, this shows it.

More are added below, with the time, before they are run.
4. **NOAA's own learning material, with the storm's past** (written 21:24 UTC). Version 3's makers published their storms of 2018 to 2022 with version 3's inputs. Their models look at one moment. This one learns from the same storms, but also sees how the numbers changed over the last 30 minutes, and only uses what is in the live files. Nothing of 2023 or later is learned, so no folds are needed. From 2021 on only free days are used.

A trial of the scripts on 38 days (mostly autumn) showed numbers for idea 1 before the days were read. It decides nothing.

## The one number, written 21:57 UTC, before any idea was counted
- **Number:** right marks a day more than NOAA's version 3, next 60 minutes, at as many marks as ProbHail makes at 50% (hail 1 inch: 18.2 a day), ProbWind at 50% (wind: 10.6 a day), and "2 inches on radar" (hail 2 inches: 6.3 a day, against ProbHail, the better of the two there).
- **Days:** the 147 free days with version 3 that aren't check days (97 of 2023, 50 live). Each danger is decided by itself. The live days alone are shown, and have to point the same way.
- **Range:** 99%, 10,000 draws of blocks of 5 days, above zero; and above zero without the three days with the most reports of that danger.
- **What could still be luck:** a useless idea passes the range once in 200. Four ideas for three dangers are 12 looks: a chance of about 6 in 100 that at least one passes by luck; ten ideas would make it 14. And the best of several always looks a little too good. So a pass here is only a lead. The version that is kept is counted once on the 53 check days with version 3, unchanged, before it is frozen: there its difference has to be above zero again, with the 90% range.
- **Idea 4 is counted first.**

## Results
Right marks a day more than NOAA's version 3, 147 days, range 99%; in brackets behind it without the three biggest days.

| Try | Idea | Hail 1 inch (18.2 marks a day) | Wind (10.6) | Hail 2 inches (6.3) | Passed |
|---|---|---|---|---|---|
| – | Hail size on radar | -1.40 [-2.39 to -0.62] | -1.77 [-2.85 to -0.94] | -0.25 [-0.44 to -0.09] | to compare |
| 1 | 4: NOAA's storms of 2018 to 2022 with their past | -0.06 [-0.35 to 0.29] (-0.11) | +0.19 [-0.19 to 0.58] (+0.09) | -0.05 [-0.19 to 0.09] (-0.05) | no |
| 2 | 3: NOAA's chance and idea 4's, one curve | +0.17 [-0.10 to 0.44] (+0.15) | +0.20 [-0.10 to 0.51] (+0.12) | +0.02 [-0.08 to 0.12] (+0.03) | no |
| 3 | 5: on top of that, shape, motion, neighbours | +0.16 [-0.13 to 0.45] (+0.14) | +0.35 [-0.09 to 0.85] (+0.25) | +0.04 [-0.10 to 0.20] (+0.03) | no |
| 4 | 1: trees on the days read here, version 2's inputs | -0.51 [-0.88 to -0.10] (-0.45) | +0.19 [-0.29 to 0.70] (+0.06) | -0.18 [-0.34 to -0.01] (-0.19) | no; worse for hail |
| 5 | 2: the same, learned only where people live | -0.86 [-1.30 to -0.45] (-0.82) | +0.01 [-0.51 to 0.57] (-0.09) | -0.12 [-0.30 to 0.05] (-0.15) | no; worse for hail |
| 6 | 6: NOAA's chance, idea 4's and idea 1's, one curve | +0.08 [-0.18 to 0.38] (+0.11) | **+0.54 [0.07 to 1.08] (+0.43 [0.01 to 0.90])** | +0.06 [-0.06 to 0.18] (+0.05) | **wind: yes, a lead**; hail: no |
| 7 | 7: idea 5 with the wind the radar measures | – | **+0.58 [0.12 to 1.09] (+0.47 [0.03 to 0.98])** | – | **wind: yes, a lead** |
| 8 | 8: idea 6 with the trees of 5 and 7 | – | **+0.75 [0.19 to 1.37] (+0.62 [0.11 to 1.22])** | – | over NOAA yes, over idea 6 no |

- **Idea 4** learned from 1,052 days and does as well as NOAA, not better. Right of 100: hail 38.3 to 38.6, wind 37.2 to 35.4, 2 inches 18.6 to 19.3. On the live days all three are a little below NOAA (-0.10, -0.11, -0.06, none clear). What a storm did over the last half hour is mostly in what it is now.

## More ideas, written 22:11 UTC, before ideas 1 to 3 were counted
- **Idea 3 made exact:** "mine" is idea 4's chance. Logistic curve on both log odds, fitted on the other folds' days.
5. **What neither of the two sees:** small trees on top of idea 3's chance, with the storm's shape, motion and its change, rotation's past, and the neighbours (is it part of a line, does it move faster than the others). Learned on the 147 days themselves, by folds, starting from idea 3's chance. Above all for wind.

- **Ideas 3 and 5** point the right way, nothing more. The curve gives both chances weight (hail: NOAA 0.4, mine 0.7), so they aren't quite the same; but the gain is under half a mark a day. Shape and neighbours help wind most (38.7 of 100 right instead of 35.4), hail not at all.

Written 22:21 UTC, before ideas 1 and 2 were counted:

6. **Three together:** idea 3's curve with idea 1's chance as the third number. Idea 1 learns shape, motion and neighbours from many more days (all that were read), though from version 2's inputs.
7. **The wind the radar measures.** ProbWind knows hail size, lightning, rotation and air, but not how fast the air in the storm moves towards or away from the radar. The lowest scan's velocity (level 3, one file per radar and scan) says that. For storms with a wind chance of 5% and more within 150 km of a radar: the strongest speed and the size of the area over 40 and 50 knots within the outline and 10 km around it, the height of the beam there, and the change against the scan before. On top of idea 5, for wind only. Known limits beforehand: only the part of the wind along the beam is seen, and far away only high above the ground.

- **Idea 1** learned from 347 days. For hail it is worse than NOAA: version 2's files lack the reflectivity high in the storm, which idea 4 uses a lot. For wind it does as well as NOAA with fewer inputs of the air, probably because it knows shape and motion (a guess).
- **Idea 2:** leaving out empty country costs two thirds of the rows and brings nothing, not even where people live for hail (47.4 of 100 right, NOAA 51.0).

- **Idea 6 passes for wind:** 40.5 of 100 marks right, NOAA 35.4, at 10.6 marks a day; 1.5 reports more found a day [0.4 to 2.9]. For hail nothing changes.
- **Trying to break it** (looked at after the count, decides nothing): ahead in all five folds (+0.40, +0.32, +0.55, +0.97, +0.45); at as many marks as NOAA makes at 20, 30, 40 and 60% +0.95, +0.80, +0.63 and +0.19 (the last not clear); for 30 minutes +0.70 [0.16 to 1.33]; better on 47 days and worse on 27.
- **Where it is weak:** most of it comes from March to June (+1.2 a day; July to September +0.4, the rest nothing). On the 50 live days alone +0.18 [-0.17 to 0.62], the same way but not clear: they have no spring. In 2023 alone +0.51 [-0.09 to 1.17]. Measured gusts +0.15 [-0.04 to 0.35], not clear.
- **How much could be luck:** six tries for three dangers are 18 looks, so about 9 in 100 that some useless one passes. That is why it is a lead until the check days say the same.
- **Why it may work** (a guess): the three were learned from different storms with different inputs. NOAA's has the best air and reflectivity, idea 1 the shape, the motion and whole lives of storms.

Written 22:39 UTC, before idea 7 was counted:

8. **Idea 6 with the trees of ideas 5 and 7 on top:** starts from idea 6's chance and sees shape, neighbours and the measured wind. For wind only. If it isn't better than idea 6 by the same bar, idea 6 stays, because it is simpler. No more ideas after this one before the check days.

## The count on the check days: the rule, written 22:47 UTC
Before ideas 7 and 8 were counted, and before anything was counted on the check days.
- **One version, for wind only, once.** Idea 8 if its difference to idea 6 passes the bar (99% range above zero on the 147 days, also without the three biggest days); otherwise idea 6. Nothing for hail, because nothing passed there.
- **Days:** the 53 check days with version 3 (29 of 2023, 24 live). The models and the curve have learned from none of them, nor from the 3 days around them.
- **It holds if all three are true,** at as many marks as ProbWind makes at 50% on these days, next 60 minutes:
  1. right marks a day over NOAA's version 3: the 90% range lies above zero (10,000 draws of blocks of 5 days);
  2. without the three days with the most wind reports the middle value is still above zero;
  3. for measured gusts of 58 mph and more it isn't worse: middle value zero or more.
- **What to expect:** 53 days are few. Even if the gain is as large as on the 147 days, the first point is missed about every second time. A miss means "not shown", and it ends there all the same: no second count, no final test for it.
- **How it is said, whatever comes:** "NOAA's own chance, improved". Never "better than NOAA" on its own: NOAA's number is one of its parts.

## Ideas 7 and 8, and which version goes to the check days (23:22 UTC)
- **Idea 7:** the wind the radar measures says something new. Against the same trees without it (idea 5) +0.24 [0.03 to 0.47], without the three biggest days +0.22 [0.02 to 0.44]. Measured gusts: +0.23 [0.02 to 0.43] over NOAA.
- **Idea 8** has the best numbers, 42.5 of 100 right to NOAA's 35.4. Over idea 6 it is +0.20 [-0.02 to 0.47], 90% range [0.06 to 0.37]: not through the bar set for it beforehand.
- **So idea 6 goes to the check days,** as the rule says, though idea 8 looks better. Taking the best-looking row is just what the rule is there to prevent. The measured wind stays a lead for later work, on other days.
- Live days alone: idea 7 +0.31 [-0.15 to 0.95], idea 8 +0.26 [-0.23 to 0.97], idea 6 +0.18 [-0.17 to 0.62], none clear.

## The check days (counted once, 2026-12-24 23:22 UTC, code 7c66aee)
Idea 6, wind, next 60 minutes, 53 days with 3,683 wind reports, 8.9 marks a day.

| Point of the rule | Result | Met |
|---|---|---|
| 1. Right marks a day over NOAA, 90% range above zero | +0.42 [0.05 to 0.81]; 40.2 of 100 right, NOAA 35.5 | yes, narrowly |
| 2. Above zero without the three biggest days | +0.19 [-0.08 to 0.47] | yes (middle value) |
| 3. Measured gusts not worse | +0.12 [-0.04 to 0.29] | yes |

- **It holds, but only just.** The 99% range is -0.12 to 1.06. Without the three biggest days less than half of the gain is left. Counted apart, neither part is clear: 29 days of 2023 +0.20 [-0.36 to 0.70], 24 live days +0.27 [-0.05 to 0.69].
- The share of right marks is nearly the same as on the 147 days (40.5 and 35.4 there), so the gain wasn't only picked luck.
- To be called "NOAA's own chance, improved", for wind. For hail nothing holds; there NOAA's number is the best there is here.

## Frozen, 23:27 UTC
`final/`: idea 6 for wind, its rule for the final test, its hashes. Waits for a yes before the keeper runs it.

**A mistake on the way:** while the scripts were tried out, the closed day 2025-09-04 was typed in as a free one. Its files were loaded and deleted again; the script had stopped before any chance or count. The keeper knows. Both scripts now refuse closed days.

## Can the final test answer the question? (after the freeze, before any final day)
Chance that a real gain is shown (90% range above zero), drawn from the 147 days:

| Days | Gain as large as seen | Two thirds of it | Half of it |
|---|---|---|---|
| The 56 final days, 30 of them March to September | 49 to 52 of 100 | – | – |
| 60 days of March to June | 99 | 77 | 52 |
| 120 days of March to June | 100 | 96 | 81 |
| 120 days of March to September | 99 | 79 | 54 |

So the 56 days would miss a real gain about every second time. Better, and proposed: keep them for a stronger version, and count the frozen one once on all days of March 1 to June 30, 2027. It can't know those days, and the scripts read the public archive afterwards, by real upload times. The gain in spring is an average of 46 days only (+1.2 a day), so it may well be smaller.

**Decided 2026-12-24, 23:36 UTC: spring 2027.** The frozen version is counted once on March 1 to June 30, 2027 (`final/README.md`); the 56 days stay closed.

**A correction:** the published wind model follows the live ProbWind at 0.95 on 17 days (0.97 on five others), not 0.98 as measured on one day of August 2025. Three of its inputs aren't in our tables of the live files (cloud growth, size of lightning groups, and the highest mid-level rotation, for which a lower number stands in), which probably explains most of it. On the days of 2023 all of them were there.
