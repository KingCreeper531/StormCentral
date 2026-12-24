# Summer round: what was found, and rules to agree on

Written on December 24, 2026. **Nothing here has been scored on new moments, and none have been drawn yet.** All numbers below are from the 37 learning moments from May to September.

## What was found
The first exam said that NOAA's base map is ahead from May to September. The reasons, one after the other:

1. **Evening out, the wind farm rule and moving the storms aren't it.** From 15 dBZ the evening out helps in summer (79 with it, 76.5 without). The farm rule and moving change it by 0.4 points at most.
2. **NOAA's map doesn't read the same rain stronger.** Where both have it within 2 km, ours is 0 to 2 dB stronger.
3. **Ours usually has that rain, but a little beside the station.** Where NOAA's map shows 15 dBZ at a rainy station and ours less, ours has 15 dBZ within 2 km in 189 of 261 cases. In 33 it has nothing.
4. **The score rewards painting more.** Ours painted 2 km fatter on every side would gain 3.8 points from 5 dBZ and 6.4 from 15 and "win" the summer. So would adding 5 dB to everything. Neither makes the map better: it would show rain where none falls, and storms larger than they are.
5. **So every map was given the same.**

| May to September, ours minus NOAA's base map | From 5 dBZ | From 15 dBZ |
|---|---|---|
| Score as in the exam | -0.4 (-1.4 to +0.5) | -0.9 (-1.8 to -0.1) |
| Score, all maps painted 2 km fatter | +0.2 (-0.5 to +1.1) | -1.5 (-2.2 to -0.9) |
| Rain seen when both paint equally many dry places | **+14.1 (+11.9 to +16.2)** | **+11.0 (+8.7 to +13.2)** |

From 5 dBZ the two are about level. From 15 dBZ NOAA's map stays surely ahead in the score, also at equal width. When both paint equally many dry places, ours sees much more of the rain.

## What I propose
**No change to the map for summer.** The changes that would win the old score are tricks. Mixing NOAA's map in near our echo gains less than simply painting fatter (82.4 against 83.2 from 15 dBZ, at equally many dry places).

**A fresh test of the map as it is**, with both measures side by side:
- The map: commit 812c516a, frozen before the draw.
- **30 new moments, May to September 2024**, drawn by the same program with start number 101: 10 each for the West, the middle and the East, no day used before (learning, exam, storm days, wind farms, present second), at least 3 days apart in one part of the country.
- **Main measure: rain seen when both maps paint equally many dry places**, from 5 and from 15 dBZ, against both of NOAA's maps. Ours is better only where the 95% range lies above zero.
- **Beside it, in the same table: the old score**, as shown. If NOAA is surely ahead there, that is said too, in the same sentence.
- Limits: no patch of 45 dBZ and more that NOAA's maps have nothing like; inside warnings at most 3 dB weaker than the base map as people see it; storm cores of 45 dBZ kept to 98%.
- Opened once. No second draw.

**What the app may say afterwards:** if ours is surely better in the main measure and NOAA surely ahead in the score, then: "From May to September NOAA's map catches more of the rain, but also paints twice as many dry places." The sentence that is in the app now stays until then.

## What speaks against this
- **I chose the main measure after seeing that ours does well in it** on the learning moments. It was in the exam's tables from the start, but not as the main one. That's why both have to stand side by side.
- Equal dry places are reached by raising the limit of the map that paints more. People don't do that when they look at a map: they see NOAA's wide echo as it is.
- Stations tell what falls on one spot. A map that has the shower 2 km beside it is counted as wrong, though most people would call it right.

---

# Decided on December 24, 2026, before anything was drawn
The test is as proposed above, with one change: **both measures decide.**

In summer (May to September) our map is used only if both hold:

- **(a)** The rain seen when both maps paint equally many dry places is ahead of NOAA's, with the whole 95% range above zero. At 5 **and** at 15 dBZ, against the base map **and** against the lowest beam: four comparisons, all of them.
- **(b)** The old score is behind NOAA's base map by no more than 1.0 point at 5 dBZ and 2.0 points at 15 dBZ. The value itself counts; its range is written beside it.

And the limits, as in the first exam: no patch of 45 dBZ and more that NOAA's maps have nothing like; storm cores of 45 dBZ kept to 98%; inside tornado and severe thunderstorm warnings in force at those seconds, what people see is at most 3 dB weaker than the base map. A miss inside a warning is looked at and its reason given; it fails the limit unless the storm stands within 6 km of the warning at that strength.

**If anything fails, May to September falls back to NOAA's map,** and the app says so in plain words.

**What people read names both results either way.** Never "better than NOAA in summer" if the old score is behind.

How the moments are drawn: 30, from May 1 to September 30, 2024, start number 101, 10 each for the West, the middle and the East, by the first exam's program and its rule for enough rain (12% lowered to 6%, at least 12 stations). Left out: every day of any earlier set and the days beside it, and days less than 3 days from another one in the same part of the country. If NOAA's files for a moment are missing, the program draws the next one before anything is scored, and that is written down.

The range: 1,000 redraws of whole days, as before. Opened once, no second draw.

---

# Result: May to September falls back to NOAA's map
Opened once, on December 24, 2026. 30 moments on 20 days, 3,474 stations with rain or snow, 56,096 dry ones. The complete table is `numbers/summer-test.txt`.

| May to September 2024 | From 5 dBZ | From 15 dBZ | |
|---|---|---|---|
| **(a)** Rain seen at equally many dry places, ours minus base map | +13.6 (+10.6 to +16.6) | +11.6 (+7.7 to +15.5) | holds |
| **(a)** The same, ours minus lowest beam | +5.3 (+3.1 to +8.1) | +1.8 (-0.9 to +6.5) | **fails at 15** |
| **(b)** Old score, ours minus base map | -0.5 (-1.8 to +0.5) | -0.7 (-1.8 to +0.2) | holds |

| Limits | | |
|---|---|---|
| Patches of 45 dBZ and more that NOAA's maps have nothing like | 2 (1 and 2 km2, up to 49.5 dBZ) | **fails** |
| Storm cores kept | 99.8% | holds |
| Inside 99 warnings, more than 3 dB weaker than the base map | 0 | holds |

- **One of the two patches is a real shower** near Greenville, South Carolina (`summer-two-patches.png`): NOAA's map has it a few kilometres back, where it was before it moved, and weaker. By the rule it counts all the same. The other is a small echo over the sea off Key West that neither of NOAA's maps has. Nobody can say what it was.
- Without the patches the result would be the same: the lead over the lowest beam from 15 dBZ isn't sure.
- NOAA's base map catches moderate and heavy rain more often (94 against 91% from 5 dBZ, 88 against 85% from 15). It also paints where it's dry with rain nearby in 24% of the places, ours in 13%.
- Only 44 of 153 days were left to draw from, because earlier tests used the others. 13 of the 30 moments are the wettest hour the program found, not one with enough rain by the first rule; that was fixed before the draw. Summer days in the West are therefore mostly thin.
- When the rules were written, "against both of NOAA's maps" was read strictly: all four comparisons in (a). That reading was written down before the draw.

These 30 moments are used up now.
