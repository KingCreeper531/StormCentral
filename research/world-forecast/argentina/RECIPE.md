# Argentina with southern Brazil: recipe and safeguard, fixed before December was opened

29 December 2026. Chosen on days up to 27 November and on learning stations alone. No day of December has been loaded or counted for this region when this is committed.

**Stations:** 346 listed, 62 good (Argentina 43, southern Brazil 16, Paraguay 2, Uruguay 1), 40 drawn, 20 kept away (13 in Argentina, 7 in Brazil).

**Recipe:** India's, unchanged (`../india/RECIPE.md`): four models, each corrected from stations nearby and by the region's mean, mixed by their past errors. Wind and rain stay as best match has them.

**The safeguard,** by the rule in `RULE.md` (all tries in `safeguard.txt`): both parts.
1. *Coast.* Each place has a number for how near the sea is, exp(-km/60). A station counts less the more this number differs: exp(-(difference/0.3)²).
2. *No shown gain, no change.* From the last weeks, how much smaller our error was at the learning stations around a place (the same weights, with the region's mean pulling a little). Up to 5 % gain the place keeps best match, from 20 % it gets all of ours, in between a part.

On learning stations and open days it leaves 9 of 218 results (a station's highs or lows) worse by more than 5 %, instead of 16. It costs 0.8 points of the average gain in India and 1.8 in Argentina. **That is a small help, not a cure:** most of what went wrong at single stations can't be seen from their neighbors.

A dry run of the count on open days and kept-away stations was made to test the program; nothing was changed after it.

**The count, once** (from this folder, with the models' height files in `static/`):

```
python ar/fetch.py 2026-11-27 2026-12-19
python ar/daily.py 2026-09-27 2026-12-19 2026-12-20 ar/december.npz
python ar/trial.py ar/december.npz 2026-12-01 2026-12-20
```
