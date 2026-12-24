# Text for the Discoveries page

Two entries, in the form of `website/discoveries.html`. Numbers from `RESULT.md`, `result_open_fronts_repaired.json` and `power.txt`.

**Before publishing:** the studies were only read as search excerpts, because the journals are blocked here. Somebody should open the linked one first.

---

## Entry 1

- **Id:** `first-storm`
- **Mark:** Measured once
- **Meta line:** December 2026, on 503 days of May to September, 2021 to 2026

### Storms start where it rained yesterday, and just as much where it will rain tomorrow

On days without a front nearby, the first storm came up 1.38 times as often over ground that got rain the day before as over dry ground. That looks like proof that wet ground makes storms. But for places where it rained the day *after*, it was 1.52 times, and tomorrow's rain can't cause today's storm.

So the simple comparison can't tell a cause from a habit. Maybe some regions just stay stormy for days. Or wet ground does help, and today's storm wets it for tomorrow too.

**Note:** Dry places get first storms too. Nothing here says where no storm will form.

**Already known:** Studies disagree on whether storms like wet or dry ground better, and it seems to depend on the region. [One well-known study of six continents](https://www.nature.com/articles/nature11377) found more afternoon rain over ground drier than its surroundings. We found no US study that ran the same check with tomorrow's rain.

**Chart:** How much more often the first storm came up there than over dry ground (1 = no difference)

| Bar | Value | Width |
|---|---|---|
| Where it rained yesterday | 1.38 times | 90.8% |
| Where it will rain tomorrow (highlighted) | 1.52 times | 100% |
| Yesterday's rain map, moved 130 miles away | 1.08 times | 71.1% |

**How we tested it**

- **The test:** We looked for the first storm in NOAA's radar data on 594 days: a strong echo with nothing like it within 50 miles since the morning. We compared its place with 60 random places 15 to 95 miles away at the same moment, with similar hills, land and morning air. "Rain" means 0.2 inch or more, "dry" less than 0.04. Then we ran the same calculation with tomorrow's rain, and with yesterday's map moved to the wrong place.
- **More numbers:** 2,291 first storms without a front within 190 miles. Yesterday's rain 1.38 (95% range 1.15 to 1.67), tomorrow's 1.52 (1.28 to 1.81), the moved map 1.08 (0.98 to 1.17). Tomorrow's number isn't clearly higher: yesterday's divided by tomorrow's is 0.90 (0.71 to 1.16). Without the day with the most storms it's the same. For 236 of these storms we had no front map. With most of those maps added and the rest left out, it's 1.33 (1.10 to 1.64) and 1.51 (1.28 to 1.79). The edge between wet and dry ground didn't stand out clearly either: 1.13 (0.91 to 1.41). And yesterday's rain map added next to nothing to the morning forecast of NOAA's HRRR model: 0.16 points on a scale of 100 (-0.04 to 0.38).
- **How sure we are:** That tomorrow's rain shows as much as yesterday's is clear on these days. Whether wet ground helps is undecided, and we can't say how big its effect could be. We didn't repeat it on new days. We had kept 324 back, but they would have been too few to decide it.
- **What it doesn't tell you:** We measured rain, not the moisture in the soil. The land west of 105°W (about Denver), places close to water, the months October to April, storms that form near older ones and how strong a storm gets weren't tested. That the rain map adds little to HRRR doesn't mean the ground doesn't matter: HRRR starts with its own soil.

---

## Entry 2

- **Id:** `more-days`
- **Mark:** Didn't work
- **Meta line:** December 2026, tried on made-up storms

### More days would only have made us surer of a wrong answer

We wanted to try again with soil moisture instead of rain. First we tested the method on made-up storms, where we knew the truth. When the ground did nothing and the weather just stayed stormy in one region, the method still said "wet ground helps" in 15 of 100 tries with 324 days, and in 59 of 100 with 918 days.

So we stopped before using a single new day.

**Note:** More data makes chance smaller. It doesn't fix a comparison that's unfair.

**Already known:** That more data doesn't cure a skewed comparison is basic statistics, not our discovery.

**Chart:** How often the method said "wet ground helps" although it did nothing

| Bar | Value | Width |
|---|---|---|
| With 324 days | 15 of 100 | 15% |
| With 918 days (highlighted) | 59 of 100 | 59% |

**How we tested it**

- **The test:** We put made-up storms on real soil maps of NOAA's HRRR model and let them wet the ground. As a check, the method compared each day's soil map with the one of the same date in other years and with one 8 to 24 days older, because today's storm can't have touched those. The goal, set beforehand, was to find a real effect of 1.25 times in 80 of 100 tries.
- **More numbers:** False "yes" in 15 of 100 tries with 324 days (95% range 11 to 21, 200 tries) and 59 of 100 with 918 days (49 to 68, 100 tries). With no effect and no weather pattern it was 1 of 100 (0 to 4). A real effect of 1.25 was found in 9 of 100 tries with 324 days (6 to 14). For 80 of 100 it took about 3,700 days, or 24 summers (65 to 90, only 40 tries).
- **How sure we are:** That it fails is clear. The exact numbers rest on our assumptions about how good the soil map is, how fast soil dries and how strong the weather pattern is.
- **What it doesn't tell you:** These storms are made up, so this says nothing about real ground and real storms. Other methods weren't tried.
