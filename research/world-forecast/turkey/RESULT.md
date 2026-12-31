# Turkey, Cyprus and the Caucasus: the small trial, opened once

31 December 2026. Days 1 to 20 December 2026, 19 stations (15 in Turkey, 3 in Azerbaijan, 1 in Armenia) whose own measurements were never used. Rule, recipe and dry run were committed before (`RULE.md`, `RECIPE.md`, commit 7222f3f75); nothing was changed since. The program's words are in `tr/december.txt`.

**Lows: won. Highs: not won.** For highs, best match stays.

| | Best match, average error | Ours | Smaller by (95 % range) | |
|---|---|---|---|---|
| Lows, day 1 | 1.44 °C | 1.36 °C | 6 % (2 to 10) | met |
| day 3 | 1.65 | 1.57 | 5 % (2 to 9) | met |
| day 5 | 1.86 | 1.69 | 9 % (8 to 11) | met |
| day 7 | 2.53 | 2.33 | 8 % (4 to 13) | met |
| Highs, day 1 | 1.44 | 1.40 | 2 % (-2 to 7) | **not met** |
| day 3 | 1.54 | 1.51 | 2 % (-1 to 7) | **not met** |
| day 5 | 2.14 | 1.87 | 13 % (8 to 19) | met |
| day 7 | 2.47 | 2.12 | 14 % (6 to 22) | met |

Days 1 to 5 together: lows 6.9 % (4 to 10), highs 5.4 % (2 to 10). Better at 15 of 19 stations for lows, none worse by more than 5 %; for highs better at 18 of 19, and at one, station 17077 near Karabük, 13 % worse.

**The gain is small.** For lows it's 0.08 °C on days 1 and 3 and about 0.2 °C on days 5 and 7: far less than in Argentina or India. Best match has ICON-EU here, whose squares of 6.5 km are finer than any model in our mix, and that is where the first days' lead goes. The dry run on open days had said the same: lows won, highs not.

**Tempting, but not a result:** for highs, days 5 and 7 are clearly better. The rule judges days 1, 3, 5 and 7 together, and picking the good days now, with the numbers known, would be choosing by the answer. A recipe that begins on day 5 would need a rule of its own and days nobody has seen.

**Left out:** the run of 13 December, for both sides: the store has no ICON global of that day.

**Not shown:** homes; rain and wind (unchanged); the rest of the year; Cyprus and Georgia on their own (none of their stations was kept away); best match with its fresher runs.

## The final word

For the lows; the highs are counted beside them, and by the rule can't be won any more for this recipe here. Days forecast 11 January to 7 February 2027, once, on 11 February 2027 or later and before 17 February, spread over two days because of the limit of requests, with this folder as it is at the commit that added this file:

```
turkey/setup.sh WORK
WORK/day1.sh      # on the next UTC day: WORK/day2.sh
```

The setup was tried on the open days: it gives the dry run's numbers to the last digit.
