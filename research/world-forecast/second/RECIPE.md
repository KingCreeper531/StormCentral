# The second recipe, fixed

29 December 2026, chosen by `RULE.md` (pushed before) from 282 candidates on learning stations and open days. All tries: `s2/choose.txt`; the code: `s2/second.py`. No new request was made for it.

**It is the first recipe with its safeguard (`../argentina/RECIPE.md`), and:**

1. The region's middle is the **median** of its learning stations, not the mean.
2. What one station differs from it is **cut at 2 times** the region's usual spread (at least 0.2 °C).
3. Where no station is near, the region's middle counts only as far as its stations **agree in direction**: not at all up to 60 % on one side, fully from 80 %.

**What it brings is little.** Station results made worse by more than 5 %, as they lie and lonely together: 4.9 % instead of 5.6 % with the first recipe, at the same gain (20.6 against 20.3 %). The best candidate had 4.6 %; by the rule the one with more gain among those within 1 point was taken.

**The dry run on open days, kept-away stations** (`s2/dry.txt`; nothing was changed after it):

| | Highs, days 1 to 5 | Lows, days 1 to 5 | |
|---|---|---|---|
| India and neighbours | 24 % better (20 to 28) | 8 % better (5 to 11) | both would be won |
| Argentina with southern Brazil | 22 % (17 to 28) | 9 % (6 to 11) | both |
| Southern Africa | 19 % (15 to 23) | 4 % (0 to 7) | **highs only** |

Southern Africa's lows still fail: 5 of 20 stations worse by more than 15 % (Nampula 61 %, Cape Agulhas 56 %, Chimoio 53 %, Hermanus 44 %, Pemba 22 %). With the first recipe it was 64 to 86 % at four of them. So the two causes were real, but taking them out isn't enough. Surat's lows in India are still nearly twice as bad.

**One difference in the counting:** when a learning station is judged for the safeguard, its own error no longer enters the region's middle. In the first recipe it did, with the weight of one station among all. Without the safeguard both programs give the same numbers for the kept-away places.

## The test

`setup.sh WORK` puts everything into a work folder; `day1.sh` there loads India and southern Africa, `day2.sh` on the next day the rest, and makes three counts: the first recipe's for India and for Argentina, as fixed before, and this one's for all three regions. About 93,000 and 43,000 requests to the store. Days forecast 11 January to 7 February 2027. The runs are kept for about 95 days: start on 9 February, at the latest on 14 February.

It was rehearsed in an empty folder with the open days' files: the same numbers came out for all three counts.
