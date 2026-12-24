# Do balloons and weather stations make the automatic storm outlook better? The result

**No, not by the rules.** Scored on 2026-12-24 on the choosing days (364 days of 2021 to 2024, 2,909 writings, each year with
what was fitted on the others). The proof days stay closed: nothing of them was loaded for this test.

| Each with its best limit | CSI | Reports found | Areas right |
|---|---|---|---|
| Live formula, 13 % | 0.2195 | 60 % | 70 % |
| Refitted, no measurement: weighted sum | 0.2229 | 53 % | 73 % |
| Refitted, no measurement: trees | 0.2262 | 55 % | 72 % |
| Stations: weighted sum | 0.2272 | 53 % | 74 % |
| Stations: trees | 0.2273 | 55 % | 71 % |
| Balloons: weighted sum | 0.2236 | 55 % | 72 % |
| Balloons: trees | 0.2258 | 55 % | 73 % |
| Both: weighted sum | 0.2272 | 54 % | 73 % |
| Both: trees | 0.2268 | 55 % | 71 % |

The best version with measurements (stations, trees) against the best one without: 0.0011 better, 90 % range -0.0009 to
+0.0031. The rules asked for a range above zero.

**Where the rules weren't precise:** they didn't say that there would be two kinds of formula. Within the weighted sums alone
stations do pass (0.0043 better, 0.0029 to 0.0057). The best of each is what counts here, because trees without any
measurement get most of the same gain from the model's own fields.

What else it shows:

- **Stations** know a little that the weighted sum doesn't, most clearly in spring. **Balloons** add next to nothing, also on
  the four writings a day that have them (weighted sum +0.0020, 0.0004 to 0.0036; trees -0.0015, -0.0033 to 0.0003).
- The gain over the live formula is up to 0.008, but with a higher limit that draws a quarter less and finds 4 to 7 points
  fewer reports. With about the same area drawn it is 0.003 to 0.005 for the versions with stations. It would also have missed the
  rules' third point (found no more than 2 points under live).
- The archives make the measurements look a little better than they'd be live.

For fitting, one in a hundred of the squares without a report was used, weighted up; for scoring all of them. Three
writings without a radar file were left out for everyone. The formulas had one setting each; others weren't tried.

So the live outlook stays as it is, and its text goes on naming balloons and stations without counting them in.
Code: `extract.ts`, `fields.py`, `compare.py`, `look.py`.
