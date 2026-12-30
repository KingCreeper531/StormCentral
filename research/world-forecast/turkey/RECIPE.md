# Turkey, Cyprus and the Caucasus: stations and dry run, before December is opened

30 December 2026. No day of December has been loaded or counted for this region when this is committed.

**Stations:** 190 listed, 132 good, 40 drawn. Three were left out, as the rule says, because they lie more than 300 m above or below ECMWF's ground (Sirnak, Iskenderun, Artvin): 128 stay, 19 of them kept away (15 in Turkey, 3 in Azerbaijan, 1 in Armenia).

**Best match, rebuilt:** checked on the open days: ICON-EU alone for days 1 to 4, ICON global for nearly all of day 5 and all of day 6, ICON global and then ECMWF for day 7. The store has ICON-EU from 7 October only, so best match, and with it the safeguard's memory, begins there.

**The recipe** is the second one. Its program was changed in one point only: best match stands beside the four models instead of being one of them. For Argentina it gives the same numbers as before, to the last digit (`tr/same.py`).

**The dry run on open days** (25 October to 27 November, `tr/dry.txt`), kept-away stations. By it, **lows would be won, highs would not:**

| | Day 1 | Day 3 | Day 5 | Day 7 | Days 1 to 5 |
|---|---|---|---|---|---|
| Highs, smaller by | 6 % (0 to 14), **not met** | 11 % (4 to 17) | 20 % (14 to 25) | 10 % (0 to 20) | 12 % (7 to 18) |
| Lows, smaller by | 4 % (2 to 5) | 5 % (3 to 7) | 7 % (5 to 9) | 7 % (5 to 10) | 5.2 % (4 to 6) |

The highs' range for day 1 touches zero. Nothing is changed because of it; December is counted all the same.

**The count, once,** on 31 December or later:

```
python tr/fetch.py tr 2026-11-27 2026-12-19
python tr/daily.py tr 2026-09-27 2026-12-19 2026-12-20 tr/december.npz
python tr/test.py 2026-12-01 2026-12-20 december.npz
```
