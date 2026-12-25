# Lows in valleys: the result

Opened once on December 24, 2026: 91 days, 2,171 places the rule had never seen (airports, SNOTEL and RAWS). °F, 90% range over days.

| Mark set beforehand | Tomorrow | Three days ahead | |
|---|---|---|---|
| Where the rule takes off 1° or more: miss falls by 0.2° at least, range above 0 | 3.30 to 3.05, gain 0.24 (0.18 to 0.31) | 3.54 to 3.30, gain 0.24 (0.18 to 0.30) | met |
| Over all places not worse | gain 0.09 (0.07 to 0.10) | gain 0.08 (0.06 to 0.09) | met |
| No group worse by more than 0.1° | every group gains | every group gains | met |
| Lean on those nights within 0.5° | +1.43 to -0.15 | +1.32 to -0.14 | met |

- Two parts: not moving the low to the place's height, and taking some off in valleys on dry, calm nights. On those nights the
  second one gives 0.14 and 0.13 of the 0.24.
- The first part matters most where the place lies far from the grid's height: 200 m or more above it, 4.40 to 3.07; 200 m or
  more below it, 5.14 to 4.31. The valley part alone makes places far above the grid 0.10 worse; the two together stay far better.
- At airports alone the gain on those nights is 0.19 (0.12 to 0.25) and 0.18 (0.12 to 0.25), just under the 0.2 set for all places together.
- Afterwards the Pacific states lean 0.3 to 0.6° too cold and the Rockies 0.4 to 0.6° too warm.
- Broken reports were told from the bare grid value (more than 25° off), not from hourly readings as first written: the
  mountain stations' weren't downloaded.
- "As shipped" is rebuilt from NOAA's files the way Open-Meteo does it, not Open-Meteo's own answers.

## The live check, December 25, 2026

`live-check/live.txt`: with `elevation=nan` Open-Meteo gives the National Blend's bare temperature of the nearest grid square, and that square's height as `elevation` (36 of 36 places, within 0.09 °C).

The study had copied Open-Meteo's usual pick instead: a neighbouring square closer to the place's height when the nearest is more than 100 m off. That is another square at 570 of 4,321 places. So the frozen rule was run again with the nearest square on the same test days and held-out places (`nearest-lows.txt`), nothing tuned; the test days had been opened before. Tomorrow's low, average miss: live 2.66 °F, rule with the study's square 2.57, with the nearest 2.54 (better than live by 0.13, 90% range 0.11 to 0.15); at the 263 held-out places on land whose square differs 3.14, 2.97 and 2.74.

Highs (`nearest-highs.txt`, the Blend alone, less its mean lean) change by 0.01 °F over all, for the better. Where the nearest square is sea (11 to 19 places) the lows came closer, and highs were about as close but 1.6 °F cooler.
