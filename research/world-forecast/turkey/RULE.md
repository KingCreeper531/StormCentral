# Turkey, Cyprus and the Caucasus: the rule and the recipe, before any number

30 December 2026. When this is pushed, the stations of this region haven't been drawn and none of its forecasts has been loaded for this trial. (Seen before: the step 1 table of raw errors for October and November, in which some of these stations were with ECMWF's model as a stand-in, and how often stations report.)

`../RULE.md` holds, with highs and lows judged apart as in `../second/RULE.md`, and these points made exact:

- **Region:** Turkey, Cyprus, Georgia, Armenia, Azerbaijan. All of it lies in ICON-EU's area.
- **Stations:** all good ones (80 % of the open days). Up to 40 are drawn as in `../RULE.md`, every second one is kept away. Fewer than 30: no trial.
- **What it has to beat:** best match as Open-Meteo's own program has it there: **ICON-EU as far as it goes (5 days), then ICON global (7.5 days), then ECMWF 9 km.** Rebuilt from the stored 00 UTC runs, each model on its own square and moved to the station's height, 0.65 °C per 100 m. A run in which one of the three is missing is left out for both sides.
- **Recipe:** the second one, to the last number (`../second/RECIPE.md`), with its four models: ECMWF 9 km, its AI model, GFS, ICON global. **ICON-EU is not in the mix.** Where the recipe keeps best match (its safeguard), that is the best match above. Nothing is chosen for this region.
- **Open days** for learning: 1 October to 27 November 2026. **Closed days:** 1 to 20 December 2026, opened once, after a dry run on open days is committed; if that looks bad, December is counted all the same. **Final word:** 11 January to 7 February 2027.
- **Won** is judged apart for highs and lows, by the points in `../second/RULE.md`.

**It is harder here than elsewhere:** ICON-EU has squares of 6.5 km, finer than any model in the mix, and the first days are its best. A loss for days 1 and 3 is possible, and would mean that best match stays.

**Requests to the store:** temperature only, paced over hours, at most 100,000 a day. The open days are loaded on 30 December, December's not before 31 December.
