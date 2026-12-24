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
- **No difference that matters:** the whole range lies within 10% for hail, 15% for flashes, and the fakes are quiet.
- **Everything else: undecided.**

## Also given, never decisive
Smoke near the ground (10 ug/m3 and up) instead of the column; some smoke (30-60) and much (over 60) apart; only places where the satellite measured the haze too; counting storms more whose surroundings occur both with and without smoke; the plain unmatched difference.

## Made-up data first
- Wholly made up (`madeup.py`, results in `madeup.txt`): see README.
- Real storms, made-up smoke (`power.py`): see README.
If an effect of 30% in flashes or 15% in hail couldn't be found 8 times in 10 on the closed days, the test ends there: can't be decided.
