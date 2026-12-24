# The recipe and the pass mark, fixed before the proof days were opened

Written on 24 December 2026, after looking at target days up to 25 November 2026 only. The proof days are 26 November to 23 December 2026: runs of 26 November and later. No table has been made from them when this file is committed.

**Compared with:** Open-Meteo's best match, rebuilt from the stored 00 UTC runs with the same switching between models and the same grid cells as the live service.

**Two mixes, neither with UK Met Office data (its license is share-alike):**
- *Full*: IFS 9 km, AIFS, ICON-EU, ICON global, ICON-D2, MET Norway, KNMI, DMI, ARPEGE, GEM, GFS, AROME.
- *Small*: IFS, AIFS, ICON-EU, ICON global.

**Weights:** never negative, adding up to 1; by day ahead and by six regions (which short-range model best match uses there); learned from the last 30 runs whose day was already over.

**Correction:** the average past error of each model at the airport, older days counting less (20 days), pulled towards zero (4 days).
- *Airport*: with the airport's own past errors.
- *Elsewhere*: without them. The errors of other airports nearby and at a similar height are used (300 km, 200 m). This is the honest number for a home or a village.

**Hourly temperature and wind** elsewhere: weights only, no correction.

**Rain:** chance is the softened share of models, amount is their median, no fitting. **Gusts:** the mean of the models times a factor fixed on the choice days.

**The mix has won if**, for both highs and lows, the *elsewhere* error is smaller than that of best match on each of the days 1 to 5, with the whole 95 % range above zero (drawn by days in blocks of three). Everything else is reported, whatever it says.

**Left out:** 11 oil and gas platforms, a mountain summit, a place with a wrong position, and Svalbard. Found on the choice days: they made the mix look better than it is.
