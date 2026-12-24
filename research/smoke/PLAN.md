# Smoke, hail and lightning: the rules (written before any real result)

**Question that's left:** at the same energy, wind shear, moisture and freezing height, are storms that grow in smoke different? Not: what smoke does *in all*. Smoke dims the sun and changes the energy, and HRRR feels that; matching on energy takes that part out. This test can't answer "in all".

## Data
Six summers, May to September 2021-2026 (918 days), 29-49N, 105-72W, over land, every full hour 19 to 02 UTC.
- **Storm:** touching radar pixels with at least 40 dBZ at the height of -10C, at least 20 pixels (about 20 km2). MRMS.
- **Hail:** largest MESH within 3 km. Computed from radar, not measured hail.
- **Lightning:** flashes the GOES East mapper saw within 10 km in 6 minutes.
- **Air:** HRRR's analysis 2 or 3 hours before, median within about 60 km.
- **Smoke:** HRRR's smoke in the whole column at that same earlier time, upstream along the 700 mb wind. In smoke: 30 mg/m2 and up. Clean: 10 and less. Between: left out.

## Units
Not storms and not days but smoke episodes, made from the smoke maps alone (`split.py`): 47 units in 29 spells; long spells are cut at their thinnest smoke into pieces of at most 14 days. Half of all the smoke lies in two spells (July-September 2021, July-August 2026). Drawn with a fixed seed: 299 open days, 619 closed. The first draw was thrown away because it had one unit of 75 days; only smoke had been looked at.
Neighboring pieces of one long spell can lie on different sides. So every result is also given with whole spells as the unit.

## The four ideas, one number each
All: smoky storms against clean ones, in percent, after taking out what the surroundings explain (learned from clean storms of other units), against clean storms of the same day within 800 km and 2 hours.
1. Hail size (geometric mean of MESH), same air.
2. Flashes (geometric mean of 1 + flashes in 6 minutes), same air.
3. Hail size, same air and also the same storm size and height of the 50 and 30 dBZ echo.
4. Flashes, the same.

If 1 or 2 shows something and 3 or 4 doesn't, smoke goes together with bigger or taller storms, not with more hail or lightning from the same storm. MESH is computed from the same echo as the heights, so 3 is a narrow question.

## Fake controls
- **Tomorrow's smoke:** storms in clean air, where smoke lies 24 hours later, against storms where it stays clean.
- **Another year's smoke:** the smoke map of the same date in each of the five other years, on storms in clean air.

## What counts (on the closed days)
- **Yes (more or less):** the 95% range, corrected for four ideas (Holm), leaves out zero; and the same direction with a range that leaves out zero when whole spells are the unit; and the same direction without the biggest unit; and neither fake's range leaves out zero, and neither fake is bigger than half the result.
- **No difference that matters:** the whole range, widened for four ideas (98.75%), lies between -9.1% and +10% for hail, -13% and +15% for flashes, and the ranges of both fakes hold zero. If yes and no both fit, it counts as yes, with its small size.
- **Everything else: undecided.**

## Also given, never decisive
Smoke near the ground (10 ug/m3 and up) instead of the column; some smoke (30-60) and much (over 60) apart; only places where the satellite measured the haze too; counting storms more whose surroundings occur both with and without smoke; the plain unmatched difference.

## Made-up data first
Wholly made up (`madeup.txt`) and real storms with made-up smoke (`power.txt`): numbers in README.
The test was to end there if 30% in flashes or 15% in hail couldn't be found 8 times in 10 on the closed days. It can (15% and 7%), so it went on.

# Final rules for the closed days
Written after the open days, before any closed storm was downloaded. `real.py closed` prints the verdicts; nothing in the scripts changes after this. Where this part is stricter than the part above, this part holds.
- Everything above stays, with the same limits (30 and 10 mg/m2, 800 km, 2 hours).
- Made stricter after the open days: "no difference" now uses the wider range. Unchanged: "yes".
- **Errors of the smoke map.** A smoke map that's sometimes wrong shrinks what we find. On the open days the satellite saw haze over 0.4 at 78% of the smoky and 37% of the clean storms, so about 41% of an effect is left (78 minus 37). That's a rough number: ordinary haze counts against the map, and the satellite errs too. It's fixed now and not worked out again on the closed days.
  - **"No difference that matters"** only if the wide range *divided by 0.41* (on the log scale) still fits the limits.
  - If only the undivided range fits: **"no difference we could have seen"**, and no more than that.
- **The two big spells** (S04, July-September 2021; S29, July-August 2026): "yes" only if the 95% range also leaves out zero without each of them, one after the other, same direction.
- **Radars:** "yes" only if the range also leaves out zero, same direction, once the distance to the nearest radar is known to the model and each radar's own habit in that year is taken out (learned from clean storms); and if no single radar left out turns the direction around. Smoky storms were 7.5 km farther from the nearest radar than clean ones on the open days (106 km on average).
- Tried on the open days and **not** taken over, with its numbers in `open.txt`: thick smoke (60+) had +16% hail and +30% flashes, but the smoke of *tomorrow* did "better" (+27% and +37%). So that's the weather that comes with such smoke. It's printed again for the closed days with its fakes and decides nothing.
- Also printed, decides nothing: near-ground smoke, some smoke, satellite haze, overlap weights, nothing matched.
- **Fakes, sharper** (after a fresh reader's simulation: with "at most half as big", weather alone that tomorrow's smoke shows too would still have passed as "yes" in 9 to 15% of tries; now 4 to 5%): "yes" needs the *difference* between the real result and tomorrow's smoke to leave out zero at 95%, same direction, whole units drawn together. Other years' smoke must still be at most half as big, and both fakes must still hold zero.
- **Ideas 3 and 4 are never told without 1 and 2 in the same sentence.** MESH is computed from the very echo that's held equal, so a "no" for 3 comes out nearly by itself. It's told as "for the same echo, the radar's hail number is the same", never as "smoke makes no difference to hail".
- **What the closed days can still show** (the reader's rough simulation with the open days' errors): with all conditions counted, "yes" comes out only about half the time at the effects README calls "8 times in 10" (7%, 15%, 3%, 13%). About 8 in 10 needs roughly 13% for hail, 26% for flashes, 3% for hail at the same storm, 19% for flashes at the same storm. Because of the 0.41, "no difference that matters" can practically not come out for 1, 2 and 4, even if smoke does nothing.
- **Not fully fresh:** the 2021 spell lies on both sides of the draw, and 54 pairs of neighboring days are split between open and closed (the common rules want neighbors together; cutting the long spells broke that). S04 and S29 are 63% of the closed days' smoke. This goes into the result. All 918 days also appear in lists of other tests here (`used_elsewhere` in `days.csv`, `used.py`); as far as their lists tell, none of them was about smoke.
- **Doors:** `storms.py`, `environment.py` and `real.py` refuse closed days without `OPENED.md`. `real.py` stops unless every day is there, and if more than 1% of the model's hours are missing. Before the doors got their lock, about half of the closed days' model air (`environment.py`: surroundings and smoke, also the model's own radar echo, which no calculation uses) had been downloaded; nobody looked at it, and nothing was calculated from it.
- **Missing hours:** after the first load, every day with a missing radar or lightning hour is loaded once more (`storms.py closed 4 again`), before any result. What's still missing is counted and told. (Open days: 9 hours on 6 days were missing in the archive, both times.) Files that failed because of the network, not the archive, are listed in `network-failed.txt`; if there are any, they are loaded before the result.
- Closed days are run once. If the program breaks, the repair is written down here.
- **The final sentence**, at most: "Where NOAA's model shows smoke, and at least five storms grew in clean air within 800 km and 2 hours, storms with the same energy had X% (range) more/less/no clear difference. Most storms in smoke (60% on the open days) had no such partners and aren't in this." The kept and the dropped storms are shown side by side. Also in the text: at the same energy, not in all; the trap with thick smoke. Not "smoke causes", nothing about where it's safe.
