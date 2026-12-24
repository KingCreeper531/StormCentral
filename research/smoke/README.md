# Do storms in wildfire smoke make more hail or lightning?

`KNOWN.md` what others found (excerpts only) · `PAGE.md` text for the Discoveries page · `PLAN.md` the rules · this page: how to run it, and the numbers.

## The answer: no clear difference
**Where NOAA's model shows smoke, and at least five storms grew in clean air within 800 km and 2 hours, storms with the same energy had no clear difference: hail numbers from radar +4.3% (-0.7% to +10.4%), flashes +2.6% (-5% to +11%). Of the storms in smoke, 46% had no such partners and aren't in this** (60% on the open days). Those had more smoke, were smaller, and sat farther north in air with less energy.

"No clear difference" isn't "no difference": the test couldn't settle it. It says "goes together with", never "smoke causes", and nothing about how dangerous a storm in smoke is.

The closed days (`closed.txt`, run once on December 24, 2026, nothing repaired, rules as of 9e9a6d16): 201,596 storms on 613 days (6 more days had none); 7,806 in smoke, 4,251 of them compared (164 days, 54 units).

| in smoke against clean | difference (95% range) | tomorrow's smoke (fake) | other years' smoke (fake) | corrected p | verdict by the rules |
|---|---|---|---|---|---|
| 1 hail, same air | +4.3% (-0.7% to +10.4%) | -0.1% (-5% to +5%) | +0.2% (-2% to +2%) | 0.38 | undecided |
| 2 flashes, same air | +2.6% (-4.6% to +10.8%) | -2.0% (-11% to +8%) | -1.4% (-5% to +2%) | 1.00 | no difference we could have seen |
| 3 hail, same air and storm | -0.1% (-1.6% to +1.2%) | +0.4% (-1% to +2%) | 0.0% (-1% to +1%) | 1.00 | no difference that matters |
| 4 flashes, same air and storm | +0.3% (-5.7% to +6.2%) | -3.7% (-11% to +4%) | -1.7% (-4% to +1%) | 1.00 | no difference we could have seen |

- **How big an effect could still hide?** The smoke map is sometimes wrong and leaves roughly 41% of an effect. Allowing for that, with the wide range for four ideas: hail -5% to +33%, flashes -15% to +35%, flashes at the same storm -17% to +20%. That's why 2 and 4 say "we could have seen" and no more.
- **Idea 3 only together with 1:** hail in the same air is undecided; for the same echo, the radar's hail number is the same (-5% to +4% with the map's errors). That number is computed from the echo that's held equal, so it comes out nearly by itself.
- **Real minus tomorrow's smoke:** hail +4.4% (-3% to +13%), flashes +4.7% (-7% to +18%), at the same storm -0.5% (-3% to +2%) and +4.2% (-7% to +15%).

**The hail number leans on one summer.** Without the 2021 spell it's +0.9% (-4% to +8%); without the 2026 spell +7.2% (+2% to +13%). The second range leaves out zero, but the rules needed both, and 2021 also lies among the open days. Whole spells as the unit: +4.3% (-3% to +12%). Without the biggest unit +5.2%, radar distance and habits taken out +4.2% (-0.5% to +10%), without any one radar +2.9% to +4.9%. Flashes: without 2021 +0.9% (-7% to +11%), without 2026 +3.2% (-5% to +12%), whole spells +2.6% (-4% to +9%), without the biggest unit +3.1%, radars out +3.2% (-4% to +12%), without any one radar +0.6% to +3.9%.

**The trap with thick smoke (60 mg/m2 and up).** On the open days it looked like a find: hail +16% (0% to +37%), flashes +30% (+4% to +59%). But where thick smoke only arrived the *next* day, storms already had +27% (+9% to +65%) and +37% (+11% to +73%): the weather that comes with smoke, not something to put down to smoke. On the closed days the flashes turned around (-6%, -17% to +8%). Hail was +6.4% (+0.3% to +14%), and this time tomorrow's smoke showed nothing (-1.4%, -10% to +6%). That's one of many side looks, just off zero and not corrected for them, and the rules fixed beforehand that it decides nothing.

**Plainly compared, with nothing matched,** storms in smoke had 23% fewer flashes and 7% more hail (no ranges worked out). The flashes gap was gone once the air and the day were matched: smoky air was drier and had less energy and more wind shear.

| closed days, storms in smoke (means) | compared | no partners, left out |
|---|---|---|
| number | 4,251 | 3,555 |
| smoke, mg/m2 | 56 | 69 |
| largest hail on radar, mm | 11.0 | 10.5 |
| flashes in 6 minutes | 37 | 26 |
| size, km2 | 107 | 97 |
| energy, J/kg | 1,502 | 1,268 |
| latitude | 40.9 | 43.5 |

### What wasn't tested, and what's weak
- **Storms that never formed.** Smoke dims the sun and may change the energy itself. This compares storms *at the same energy*, and only those that grew.
- **Smoke against smoke-free, not clean, air.** 32% of "clean" storms had satellite haze over 0.4 too (76% of the smoky ones).
- **Real hail on the ground.** The radar's hail number is an estimate. The satellite misses flashes, more of the small ones, and can't tell positive from negative strokes, so the known question about positive strokes stays open here.
- **What smoke is made of, how old it is, how high it lies.** Only the total above each place counted. Near the ground: hail +1.5% (-5% to +10%), flashes -6.4% (-18% to +7%).
- **Not fully fresh.** The 2021 spell lies on both sides of the draw, 54 pairs of neighboring days are split between open and closed, and two spells hold 63% of the closed days' smoke. All days were also used by other tests here, none about smoke as far as their lists tell.
- **Smoky storms were 10.6 km farther from the nearest radar** (105 km on average for clean ones). Taking that out changed little.
- **Missing:** 32 of 4,952 storm hours, on 11 days, are missing in the archive, both times we asked. None of the model's hours are.
- **Papers** in `KNOWN.md` were read only as search excerpts.
- Only May to September 2021-2026, lower 48 states, 29-49N, 105-72W, afternoon and evening.

## Run it
`pip install numpy pandas scipy scikit-learn eccodes h5py urllib3`, set `SMOKE_WORK` to a folder with about 15 GB, then in this folder:
`smokemaps.py` → `radars.py` and `split.py` → `environment.py open 2` and `storms.py open 4` → `aod.py 0 918 4` → `madeup.py 1` → `power.py` → `real.py open`. Closed days: only with `OPENED.md`; `storms.py closed 4`, `storms.py closed 4 again`, `environment.py closed 4`, `real.py closed`.
All downloads share four places, so there are never more than four at a time.

## Before any real result
**Made-up storms** (`madeup.txt`, 66 runs, smoky air got more energy on purpose, so the plain difference was 0.15 to 0.38 with nothing planted):
nothing planted, +0.6% found on average and 2 false alarms in 34 runs; 15 planted, 16.3 found on average, noticed in 32 of 32 (in log points).

**Real storms, made-up smoke** (`power.txt`: another year's smoke map laid over 72,970 storms in clean air). Smallest effect found 8 times in 10, all four ideas counted:

| | open days | closed days (twice the smoke) |
|---|---|---|
| 1 hail, same air | 11% | 7% |
| 2 flashes, same air | 22% | 15% |
| 3 hail, same air and storm | 4% | 3% |
| 4 flashes, same air and storm | 18% | 13% |

That counts only the corrected range. With every condition for a "yes" counted, a fresh reader's rough simulation gives only about half the time at these sizes on the closed days; 8 in 10 needs roughly 13%, 26%, 3% and 19%. And "no difference that matters" can practically not come out for 1, 2 and 4.

That's also if the smoke map is right. If it's wrong by 100 km, about half of an effect is left; by 100 km and a factor of 2, about a third. So a small result can hide a bigger effect.

## A flaw in the data
HRRR's 2021 files give the smoke near the ground in another unit than later ones (numbers a billion times bigger). `environment.py` allows for it. The column, which the test uses, is not affected as far as we can see.

## The open days (`open.txt`): nothing clear
88,437 storms on 299 days; 3,510 in smoke, 1,400 of them with enough clean storms near by on the same day (95 days, 28 units).

| in smoke against clean | difference (95% range) | tomorrow's smoke (fake) | other years' smoke (fake) |
|---|---|---|---|
| 1 hail, same air | +3.9% (-2% to +11%) | +3.5% (-6% to +15%) | -1.5% (-4% to +1%) |
| 2 flashes, same air | +3.8% (-9% to +17%) | +4.8% (-11% to +24%) | -3.2% (-8% to +1%) |
| 3 hail, same air and storm | -1.0% (-3% to +1%) | -0.5% (-4% to +3%) | +0.2% (-1% to +1%) |
| 4 flashes, same air and storm | +2.2% (-7% to +13%) | +4.6% (-6% to +18%) | -2.3% (-6% to +1%) |

Thick smoke (60 mg/m2 and up) looked like something: +16% hail, +30% flashes. But where thick smoke only arrives *tomorrow*, storms had +27% and +37% today. It's the weather that comes with smoke.

Without the 2021 spell, with radar distance and each radar's habit taken out, and without any one radar, all four stay unclear (hail +0.8% to +5.4%, flashes +1.6% to +8.3%, at the same storm -1.6% to -0.7% and +0.2% to +7.4%). The 2026 spell has no open days.

## Can the smoke map be trusted? (`mapcheck.txt`, `check_open.txt`)
On 247 days with enough of both, places HRRR calls smoky were hazier for the satellite than clean ones on 99%. At the storms in smoke the haze was over 0.4 for 78%, under 0.25 for 5%.
But "clean" only means no *smoke*: 37% of clean storms also had haze over 0.4, probably ordinary summer haze or thin cloud taken for haze. So this compares smoke with ordinary air, not with particle-free air; the difference in haze at the storms used is 0.19.
