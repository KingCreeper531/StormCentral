# What the choosing years 2015 and 2016 showed

**These numbers flatter.** The version was chosen, corrected and scored on the same two years. They decide which version goes to
the final count, and nothing else. The result is the count on 2017 to 2019, which are still closed: not one of their files is loaded.

Everything printed is in `results/choosing.txt`; the frozen version is `frozen.json`; `results/rehearsal.txt` is the final count's own
script run on 2015 and 2016, to see that it works from end to end.

**Chosen: "B, finer"**, by the rule written beforehand (RULES.md). Days 2 to 7 together, against the climate:

| version | gain (90 % range) |
|---|---|
| one number | +2.0 % (1.5 to 2.6) |
| A, the weighted sum | +3.5 % (2.8 to 4.2) |
| B, whole-day numbers | +6.1 % (5.6 to 6.7) |
| B, as in the first try | +6.6 % (6.1 to 7.2) |
| **B, finer** | **+6.8 % (6.2 to 7.4)** |
| mean of B finer and A | +6.2 % (5.7 to 6.9) |

**Against the outlooks of the Storm Prediction Center** of the same morning, both cut into the same steps:

| day | SPC against the climate | ours, same steps | ours minus SPC | "15 % or more": SPC | "15 % or more": ours |
|---|---|---|---|---|---|
| 2 | +6.8 % | +11.4 % | +4.9 % (3.8 to 6.1) | 110 days, 26 % came true, 23 % of the reports | 195 days, 25 %, 46 % |
| 3 | +4.6 % | +9.1 % | +4.7 % (3.5 to 5.9) | 87 days, 25 %, 17 % | 197 days, 24 %, 41 % |
| 4 | +1.6 % | +4.7 % | +3.2 % (2.1 to 4.1) | 49 days, 25 %, 10 % | 184 days, 22 %, 33 % |
| 5 | +0.3 % | +2.6 % | +2.3 % (1.5 to 3.0) | 31 days, 15 %, 4 % | 164 days, 20 %, 25 % |
| 6 | +0.1 % | +1.1 % | +1.0 % (0.6 to 1.4) | 6 days, 32 %, 2 % | 139 days, 18 %, 14 % |
| 7 | 0.0 % | +0.5 % | +0.5 % (0.2 to 0.9) | 2 days, 22 %, 0 % | 121 days, 16 %, 9 % |

What counts against it, or is weak:

- SPC draws an area for days 4 to 8 only from 15 % up and only when it is sure enough; saying little is its way, not a mistake. Much of
  our lead there is that we say something on more days.
- High chances are said too high from day 5 on. Corrected, "about 52 %" came true 18 % of the time on day 5 (8 days), "about 34 %"
  17 % on day 6, "about 35 %" 14 % on day 7. From day 5 on nothing above "15 % or more" is worth showing.
- Winter isn't clearly better than the climate on days 4, 6 and 7. The West gains least (+6.4 % on day 2, +1.0 % on day 7).
- Significant storms: above their climate on all six days, but by little (+3.1 % on day 2, +0.4 % on day 7), and the high steps are overdone.
- In the rehearsal day 2 fails one part: on days without any SPC area "15 % or more" came up on 16 days, and the rule asks for 20. It
  only matters if ours isn't better than SPC's on day 2.

**The data.** 2,188 runs were asked for (1,825 to learn, 363 to choose), 2,179 are in. Nine couldn't be loaded and are left out:
2001-11-15, 2004-05-18, 2004-10-24, 2006-01-14, 2006-02-16, 2006-03-18, 2006-07-16, 2006-09-26 (learning) and 2016-04-05 (choosing). Maps of theirs didn't load,
also when asked again; for the four that aren't of 2006 NOAA's own files are cut short. Every day ahead was learned from 1,817 runs (`results/learned.txt`).
258 runs had at least one broken map (values that can't be, or flat), 295 maps in all; each of those is
replaced by the mean of the other members' maps for that hour, and the runs stay in:

| year | runs | with a broken map | | year | runs | with a broken map |
|---|---|---|---|---|---|---|
| 2000 | 122 | 12 | | 2009 | 122 | 18 |
| 2001 | 121 | 13 | | 2010 | 122 | 15 |
| 2002 | 122 | 10 | | 2011 | 121 | 14 |
| 2003 | 121 | 14 | | 2012 | 122 | 12 |
| 2004 | 120 | 10 | | 2013 | 122 | 18 |
| 2005 | 122 | 13 | | 2014 | 120 | 20 |
| 2006 | 117 | 10 | | 2015 | 183 | 27 |
| 2007 | 121 | 16 | | 2016 | 179 | 19 |
| 2008 | 122 | 17 | | | | |
