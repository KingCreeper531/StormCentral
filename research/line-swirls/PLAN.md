# Which swirl of the line makes the tornado? The plan

Written 2026-12-24, after step 1 (`RESULT-STEP1.md`) and before any sign of any swirl was computed. The marks: [excerpt] only a search excerpt was read (`KNOWN.md`), [own] own choice.

**Question.** A line has several swirls at the same minute. One makes its first tornado about ten minutes later. Is something about it different from the other swirls of that line?

## A set
- **Tornadoes:** 2016 to 2025, in a line by the two methods of `STEP1.md` (automatic, then by eye on the reflectivity picture alone), 15 to 100 km from the nearest radar, no tropical systems, no tornado of the same swirl in the hour before.
- **T** is the official start. **Zero** is the last lowest scan between 13 and 8 minutes before T. That leaves room for official times that are some minutes off. [own]
- **A swirl:** cyclonic, 10 m/s or more at zero, at most 7 km between its fastest winds, and found again (within 3 km of where the line's motion puts it) in at least one of the two lowest scans before. Found by the same search over the whole line, which isn't told where the tornado is.
- **The tornado's swirl:** the strongest one within 6 km of the tornado's place moved back to zero. None there: the tornado is counted as "nothing to compare", and left out.
- **The others:** all other swirls of the same piece of echo in the same scan, within 25 km of the same distance from the radar, and at least 20 km from every known tornado between 45 minutes before and 60 minutes after zero, moved along with the line.
- A set needs at least one other swirl.

## Four signs, each one number, only from scans up to zero
1. **Narrow** (tornado swirl narrower): distance between its fastest winds away and toward, middle value of the last three lowest scans. [excerpt: PERiLS 2025]
2. **Deep** (deeper): height of the highest tilt up to which it is found without more than one gap (8 m/s or more, within 4 km), in the last full volume before zero ended. [excerpt: 2024 study]
3. **Wind shear across the line right there** (more): the change of wind from the ground to 700 hPa in the weather model HRRR (last full hour, middle value 20 to 60 km ahead), the part of it at right angles to the line's front within 15 km of the swirl. On one line this differs mainly by how the front is turned, so it also holds the "bulge" of the three ingredients. [excerpt: Gibbs 2021]
4. **Heavy rain core** (more): the specific differential phase that is exceeded by the highest 5% of the echo within 5 km, lowest scan. [excerpt: 2024 study]

**The yardstick, no discovery:** the swirl's strength. It's accounted for in every comparison and shown by itself.

**Leads, never findings:** how fast the width shrinks, winds converging under the swirl, wind rushing in behind it, a notch in the echo, its place left or right of the bulge.

## The calculation
Conditional logistic regression (`clogit.py`, from the storm-twins test): one tornado swirl against the others of its set, the odds for one standard deviation of the sign. **Accounted for:** strength (mean of the last three lowest scans) and distance from the radar. Ranges are 95%, from whole spells. A set only compares within itself, so the day's weather drops out.

**On made-up data** (`madeup.py`, `madeup-assumed.txt`; assumed: 3 to 4 swirls in a set):
- No effect and ideal data: p below 0.0125 in 0 to 2 of 100 rounds. Without strength and distance, a sign that does nothing looks real in 54 to 98 of 100.
- **The trap:** with strength measured with an error of 0.4 SD, 20% hidden tornadoes among the others and 15% of labels on the wrong swirl, a sign that does **nothing** comes out at odds of about 1.13, and is "significant" in 18 of 100 rounds with 400 sets. More data makes that worse.
- So a sign must beat **1.15**, not 1. (The limit is set again, only upward, once the real sets and the real measuring error are known, on made-up data.)
- Power in the strictest of four tests, against 1 and with wrong labels: a true effect of 1.35 is seen in 41% of rounds with 100 sets, 76% with 200, 98% with 400. Against 1.15 it's less; worked out for the real sets before the closed days.

## What counts, on the closed days
**Yes,** a sign tells them apart, if all hold:
- p below 0.05 after Holm over the four, **tested against odds of 1.15**, in the direction written above;
- the same direction without strength and distance accounted for, with the second measure of strength (shear instead of speed), and without the biggest spell;
- clearly more than in the fakes: the range of the difference is above zero.

**No:** the whole 95% range is below 1.35. Then what it could still be is given.
**Undecided:** everything else, or fewer than 90 sets.

**Said beside every yes:** in how many of 100 sets the tornado's swirl comes first by strength alone, and by strength with the sign. If that hardly moves, the sign is real but no use.

## Fakes
1. **The wrong swirl:** the tornado's swirl is taken out and one of the others, drawn at random, is called the tornado. Must give 1.
2. **Merely getting stronger:** on the same lines, among swirls without a tornado, the "event" is the first scan in which a swirl's strength reaches the middle value of tornado swirls at T. Zero is again 8 to 13 minutes before. A sign as large here announces strength, not a tornado.
3. **The wrong time:** the same tornado swirls 40 to 60 minutes before T, where they exist. Shown, not deciding, because a real difference could already be there.

## Checks on open days, before the closed ones
- Balance in the sets: distance, beam height, share of missing wind, echo at the place.
- 60 swirls (30 of each kind, mixed) are looked at without knowing which is which: how many are really wind folding or a shear line?
- The measuring error of strength, from one scan to the next 1 to 2 minutes later.
- **Hidden tornadoes:** the result again with 10, 20 and 30% of the others taken for unfound tornadoes; with tornadoes of EF1 and more; with places where more people live.
- **Times:** zero moved 5 minutes earlier and later.

## Added on 2026-12-24 after the first plan, before any sign was computed

**Is the answer made by the surveyors?** They go where radar showed something or where a warning was out. A sign that draws surveyors would then look like a sign of tornadoes. Four tests, all on both halves of the days:
1. *People:* sets are split at the middle value of people within 10 km of the swirl's path in the 30 minutes after zero (census 2020). Among many people a tornado is found whatever radar showed. If surveyors make the answer, the odds are larger among few people. **A yes needs the same direction and at least two thirds of the effect (log odds) among many people**, with both the tornado's swirl and the others from places with many people.
2. *Warned at zero or not:* where no warning was out, fewer surveys were sent because of radar. The direction must hold there.
3. *Strength of the tornado:* EF1 and more alone; those leave damage that's noticed anyway.
4. *Years:* 2016 to 2020 against 2021 to 2025. Only shown: radar, warnings and surveys all changed in between.

These can show that surveyors do **not** make the answer. If a sign fails test 1, it's called "undecided: could be the surveyors", not "found".

**Is it more than the warning already says?** At zero, was the swirl inside a tornado warning in effect (Iowa State's archive of warning polygons)? A yes also needs odds whose range stays above 1.15 with "inside a tornado warning" accounted for. Said beside it: how many of the tornado swirls, and how many of the others, were inside a warning at zero, and how well the warning alone picks out the right swirl. If a sign only holds without the warning, the finding is "forecasters already use this".

**Similar strength.** Accounting for strength by calculation leans on its measurement. So a yes must also hold (same direction, odds of at least 1.15) with only those others whose strength is within 3 m/s of the tornado's swirl.

**How large must an effect be to be seen?** Worked out on the real sets' sizes with made-up signs, before any sign is computed, for passing the 1.15 bar in the strictest of four tests. If only odds above 2 can be seen in 80 of 100 cases, that's said before going on.

## Stop
- The wrong swirl shows something, or more than 1 in 5 looked-at swirls are false in one group and not in the other: repair once on open days, else end.
- On the open days all four signs are as large in "merely getting stronger": the closed days stay closed, and that's the result.

## Not covered
Tornadoes with no swirl ten minutes before (about 4 of 10 in step 1), beyond 100 km, tropical systems, and those nobody found. **No result may say a swirl is harmless:** an unremarkable swirl can make a tornado, and a warning always counts.

## Added after the sets were counted, before the line was read by eye and before any sign

**By eye, for the 480 sets not read in step 1:** two readers, who are told nothing but the rule in `STEP1.md`, each read every picture (reflectivity only, own numbers, mixed). 48 pictures already read in step 1 are mixed in, to see whether they read alike. **Line = both say line.** The result with "at least one says line" is shown beside it. The sets among the first 231 keep their reading from step 1.

## Repaired on open days (2026-12-24)

- **The others were picked more loosely than the tornado's swirl.** The tornado's swirl is the strongest within 6 km; the others could stand 3 km from a stronger one. Now every other swirl must also be the strongest within 6 km of itself. That leaves 405 sets and a mean of 2.8 others instead of 3.7. The four signs hardly changed (narrow 1.09 to 1.07, deep 1.73 to 1.71, shear across the front 1.49 to 1.47, rain core 1.59 to 1.58).

## The stop rule was touched: false swirls (2026-12-24, open days)

60 swirls, 30 of each kind and mixed, were looked at by two blind readers (`look60.csv`; alike in 54 of 60). **False** (noise, folding, edge of the data): 11 and 11 of the 30 others, but only 5 and 4 of the 30 tornado swirls. That's more than 1 in 5 in one group and not in the other, so the rule above holds: **repair once on open days, else end.** The danger: "reaches higher" and "heavier rain core" could just say "this one is real". Many of the rest (11 to 14 in each group) are a long band of wind change and no swirl by itself.

**The repair, written before its result:** a swirl counts only if it passes a check of the scan at zero (`real.py`: is there wind and echo at its two fastest places, how ragged is the wind). The limits are set on 180 more blind readings plus these 60, looking only at false or not false, never at tornado or sign. The check is the same for every swirl; a tornado's swirl that fails it takes its set out. Then 60 new swirls that passed, 30 of each kind, are read blind by two readers. If again more than 1 in 5 are false in one group and not in the other, or in both, the closed days stay closed and that's the result. The signs are worked out again only after that.

**What came of it:** 60 new swirls that passed: 3 and 2 of 30 tornado swirls false, 1 and 1 of 30 others (`look60b.csv`). The repair holds. 280 sets on 139 days are left. All tested signs shrank; see `FINAL-RULES.md`, which holds from here on.

## A swirl of its own, or a spot on a band of wind change? (asked for by the fresh reader; written before the readings)

Two blind readers look at **all 903 real swirls** of the 280 open sets, mixed, without knowing the set, the tornado or the signs, and say: swirl (of its own), shearline (a stronger spot on a long band), false, unsure. **"Own"** is the share of the two readers that say swirl: 0, 0.5 or 1. The one test "together" is worked out again with own accounted for, beside strength and distance. **It must stay at 1.15 or more, with the whole range (from redrawn spells) above 1.** If it doesn't, the closed days stay closed and that's the result. If it does, the same is asked on the closed days, read before any result there. No other coding of the readings decides anything.
