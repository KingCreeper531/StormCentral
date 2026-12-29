# Argentina with southern Brazil: the rule, before any number

29 December 2026. When this is pushed, the stations of this region haven't been drawn, and nothing of this region's December has been loaded or counted. (Seen before: the step 1 table of raw errors for October and November, in which some of these stations were, and how often stations report, from the files of the whole year.)

`../RULE.md` holds in full, with these points made exact:

- **Region:** Argentina, Uruguay, Paraguay, and Brazil south of 20° S.
- **Stations:** all good ones (80 % of the open days). Up to 40 are drawn as in `../RULE.md`; every second drawn is kept away. If fewer than 30 can be drawn, the region is too thin and the trial isn't made.
- **What it has to beat:** ECMWF's 9 km model with the height corrected. That is best match there by Open-Meteo's own program.
- **Open days:** 1 October to 27 November 2026. **Closed days:** 1 to 20 December 2026, opened once. **Final word:** 11 January to 7 February 2027.
- **Recipe:** India's, unchanged, plus one safeguard, which is chosen on learning stations and open days alone (India's 67 and this region's), and committed before December is opened here.

## The safeguard, and what it has to do

India's trial made some places worse (highs in Bhopal, lows in Mumbai and Surat). So before anything goes to people the recipe has to know where it doesn't help. Candidates, no others:

1. *Coast:* a station's correction counts less for a place whose distance to the sea is of another kind (coast against inland).
2. *No shown gain, no change:* where the recipe, tried on the learning stations around a place over the past days, brings no gain, the place keeps best match, in steps between the two.
3. Both.
4. *None*, if none of them helps on learning stations.

Chosen by, on open days and at learning stations that don't use their own measurements: first the share of stations made worse by more than 5 % (days 1, 3, 5 and 7, highs and lows), as small as possible; it may cost at most 2 points of the average gain in either region.

**On the closed days it is counted twice:** the recipe with the safeguard decides (all points of `../RULE.md`). India's recipe without it is counted beside it, to see whether the safeguard does its work: it does if not more kept-away stations are made worse by more than 5 % than without it. If it fails in that, it is said so, and nothing goes to people before a better one is found.

India's 20 stations aren't used for this again. India's final count on 10 February stays as it was fixed, without the safeguard.
