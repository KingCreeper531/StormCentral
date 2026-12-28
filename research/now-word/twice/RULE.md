# Two reports in a row: written before the count (December 28, 2026)

Daily names an airport's rain or snow beside a dry forecast only from under 10 km and for 15 minutes, since something fell at the
place in 50 of 100 cases or more only that long. Most airports report once an hour, so in steady snow the sentence stands for a
quarter of an hour and is gone for three quarters. Does it hold longer when the airport's last two reports both had some?

- **Places**: pairs of stations under 10 km apart in the lower 48 whose sensor tells rain from snow (AO2, no PWINO), each station in one
  pair at most, the nearest pairs first (`pairs.py`). Each of the two is the place once, the other the airport.
- **Days**: November 2025; February and March 2026. None of them was in the counts of December 25 (January, April, July, October 2026) or
  of December 28 (December 2025, January and April 2026), nor in the reader's own. These are the two halves.
- **Truth**: whether something falls at the place, to the minute, from the times of begin and end in its hourly reports' remarks.
- **The airport**: the page is looked at every 10 minutes. "Twice": its newest report has rain or snow, and so has its last one before that
  which is at least 20 minutes older, at most 75. Reports that the app takes for a broken sensor don't count (rain or snow under
  CLR or SKC, or without a visibility; freezing rain and thunder are exempt).
- **The forecast**: no archive is asked for it. As on December 28, the share at the full hour beside a dry forecast (54 and 56 of 100 under
  10 km, ranges 47-60 and 50-61, so 55 with 3.3 as its spread) is carried over by how much more often "twice, so many minutes ago" is
  seen at wet places than at dry ones, against "any wet report, 3 to 12 minutes after the hourly one". That takes for granted that a dry
  forecast says the same about both. Where it says more against steady rain than against a shower, the true share is lower.
- **Range**: 1,000 draws of whole days, each with a share of its own drawn from 55 with 3.3; 95 of 100.
- **Asked** of 15 to 30, 30 to 45 and 45 to 60 minutes after the newer report. The sentence stands as long as the share is **50 of 100 or more
  and the lower end 45 or more, in both halves**. It ends at the first of the three that misses. With under 100 wet looks or 10 days in a
  half nothing changes.
- Shown beside it, deciding nothing: the same with one report, rain and snow apart, and how many looks have two.
