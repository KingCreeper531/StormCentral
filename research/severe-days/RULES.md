# Chances of severe storms for days 2 to 7: the rules

Written on December 25, 2026, before anything was counted. What is changed later stands at the end, with its date and reason.

The question: can the 20 years of NOAA's ensemble reforecast and the storm reports of those years give chances of severe
storms for days 2 to 7 that are better than the climate of the place and the day, that come true as often as they say, and
that hold for the ensemble NOAA runs today?

## What is forecast

- **The event:** at least one severe report within 25 miles (40.2 km) of a point, from 12 UTC to 12 UTC. Severe: any
  tornado, hail of 1 inch or more, a thunderstorm gust of 50 knots or more or wind damage. The limit for hail is 1 inch in
  every year, although reports were already taken from 0.75 inch before 2010.
- **Significant ones apart:** a tornado of (E)F2 or more, hail of 2 inches or more, a gust of 65 knots or more. Scored on their
  own; a failure there doesn't stop the rest.
- **Points:** every half degree of latitude and longitude on land in the lower 48 states, weighted by their area.
- **Days:** counted as the Storm Prediction Center (SPC) does, from the run of 00 UTC on the day of issue. Day 2 is hours 36
  to 60, day 3 hours 60 to 84, and so on to day 7, hours 156 to 180.
- **Truth:** SPC's file of tornadoes, hail and wind (its times are Central Standard and are moved to UTC), for 2026 NOAA's
  Storm Events. Reports follow roads and people: what is forecast is the chance of a *report*, and the text has to say so.

## What goes in

- NOAA's GEFSv12 reforecast (`noaa-gefs-retrospective`): one run a day at 00 UTC, 2000 to 2019. Five members are used every day,
  also on the Wednesdays that have eleven.
- At 18, 00 and 06 UTC of the forecast day: CAPE, CIN, storm-relative helicity (0 to 3 km), precipitable water, temperature
  and humidity at 2 m, wind at 10 m, pressure at sea level, wind at 850 and 500 hPa, temperature at 700 and 500 hPa, and the
  rain of the last 6 hours. Made from them: wind shear from the ground to 850 and to 500 hPa, the lapse rate from 700 to 500
  hPa, and CAPE times shear.
- Of the members: the mean, how far they differ, and how many are over a limit. Around a point: the same averaged over about
  150 km, as a storm area is easily forecast 100 km off.
- The climate of the point and the day (below). Nothing else: no reports of the days before, no official outlook.

Only fields that today's operational ensemble publishes too.

## Years

| Years | For |
|---|---|
| 2000 to 2014 | learning, and the climate |
| 2015 and 2016 | choosing between versions, and what the official outlook's areas mean in chances |
| 2017 to 2019 | the one final count. Nothing of it is looked at before one version is frozen |
| 2021 to 2025, operational ensemble | whether the learned relation still holds, and how to repair it if not |
| March to August 2026, operational ensemble | that check's final count, once, at the very end |

Whole years, so that no weather pattern is on both sides. At most six versions are tried on the choosing years, and every one
is listed with its score.

## Two ways to learn it

- **A. A weighted sum** (logistic regression) of at most twelve inputs and the climate.
- **B. Boosted trees** with all inputs.

B is only taken if it is better than A on the choosing years beyond chance (below). One form for all days ahead, fitted for
each day apart.

## The opponents

1. **The climate** of that point and that day of the year: how often there was a report from 2000 to 2014, smoothed over 120 km and 15
   days (Gaussian). It is a hard opponent in the months with many storms and an easy one in winter, so scores are given by season too.
2. **One number:** the climate and the ensemble's mean of CAPE times shear, in a weighted sum. If the full versions aren't clearly better
   than this, this is the version.
3. **SPC's outlooks of the same days**, from the archive of the Iowa Environmental Mesonet: day 2, day 3 and days 4 to 8, the first one issued
   on that day after 04 UTC. SPC draws steps (5, 15, 30, 45 %) and leaves most of days 4 to 8 empty, as it only draws from 15 % on.
   Taken literally that would score badly for no fault of its own, so each step, and "no area", counts as the chance it had on
   the choosing years. The literal score is shown beside it.

## The scores

- **Main one: the Brier skill score against the climate**, for each day ahead, over all points and days. Above 0 is better than the climate.
- **Reliability:** of the points given 0 to 2, 2 to 5, 5 to 10, 10 to 15, 15 to 30, 30 to 45 and 45 % or more, how many had a report.
- **"15 % or more":** how often it was said, how often it came true against the mean chance that was given, and what share of all reports lay in it.
- The same by season and by region (West, Central, East: borders at 105° W and 90° W), and for significant reports.
- **Ranges:** 90 %, by drawing whole blocks of 8 days again 2,000 times. Points of one day are never counted as independent. A gain whose range reaches 0 isn't a gain.

## What a day ahead has to pass, in the final count

1. Its skill against the climate is above 0 with its whole range.
2. "15 % or more" comes true within 5 points of the mean chance given, and so does each step with at least 20 days in it.
3. It isn't clearly worse than SPC's outlook of that day. Where it is, that day isn't offered: the official one is there and better.
4. No region is clearly worse than the climate. One that is gets nothing drawn.
5. The operational check below.

Days 3, 4 and 5 are the ones the result is judged by. Days 6 and 7 are extra, and none of them passes because another did.

## Does it hold for today's ensemble?

The reforecast isn't what runs today. It starts from another analysis, has 5 members a day instead of 31 four times a day, and today's analysis is
better. So a chance that was right for the reforecast can be wrong now. In this order:

1. **The inputs.** For 2021 to 2025, compare the spread of values of every input, by month and region, between the reforecast and the operational
   runs. An input whose values are clearly shifted is brought back (its quantiles mapped), or left out.
2. **The relation.** Score the frozen version, as it is, on the operational runs of 2021 to 2025. Three repairs at most may be compared there: none, mapped inputs,
   and one correction of the chances. Five members first, then all.
3. **Once, at the end:** the repaired version on March to August 2026. It passes when, for days 3 to 5 together, the skill is above 0 with its whole range and
   "15 % or more" comes true between 0.8 and 1.25 times as often as said.
4. **Afterwards:** every outlook is kept and counted in public from its first day, like the automatic outlook for the coming day. When NOAA changes the ensemble,
   it is taken down until step 2 is done again.

## The small first try

Only from the learning years, so that the others stay closed: every 4th day, learned on 2008 to 2012, scored on 2013 and 2014, for days 3, 5
and 7. The climate for it comes from 2000 to 2012. Version A with CAPE, CIN, shear to 500 hPa, helicity, precipitable water, humidity at 2 m,
lapse rate, rain, CAPE times shear and the climate; version B with all inputs and settings fixed beforehand (300 trees, 15 leaves, a learning rate of 0.05, at least 500 cases in a leaf).

**It stops here** if day 3 or day 5 isn't above the climate with its whole range in at least one version. Day 7 only goes into the full run if it is, too.

## What must never come out of it

- Nothing that calms: no "no severe weather this week", no green, no "low risk". Where no area is drawn, it has nothing to say, and says that.
- It gives chances of a report near a place, not of being hit, and says that both are uncertain that far ahead.
- The official outlook leads: it stands first, ours beneath it and marked as an unofficial experiment. Where SPC draws an area, ours can't
  make it look smaller.
- No notification from it, ever.

## What others have done

A. J. Hill, R. S. Schumacher and I. L. Jirak ("A new paradigm for medium-range severe weather forecasts", 2022, [arXiv:2208.02383](https://arxiv.org/abs/2208.02383))
trained random forests on nine years of the same reforecast and tested them on a year and a half of the operational ensemble. The event is
the same as here. They found skill at days 4 and 5, close to the climate after that, chances that were too low from 15 % on, and
that averaging the inputs around a point did as well as thousands of single values. They stopped at one spring for the test, and didn't study what the change
from the reforecast to the operational ensemble does. From that come the averaged inputs, the modest hope for days 6 and 7, and
the check above. The code, the inputs and the choice of years are our own.

## Changes

**December 25, 2026, 09:05 UTC**, after the small first try (2008 to 2014) and before anything of 2000 to 2007, 2015 or later was loaded:

1. **The comparison with SPC.** Our run is taken to be out at 07 UTC: the ensemble is complete to hour 180 by about 06 UTC.
   - *What people had then:* for each forecast day the newest SPC outlook issued before 07 UTC. That is the same night's outlook for day 2, and for
     days 3 to 7 the one of the morning before (then its day 4 to 8), as SPC issues day 3 at about 07:30 and days 4 to 8 at about 09 UTC.
   - *The harder one:* SPC's outlook of the same morning, one to three hours later than ours. People would see ours beside that one all day,
     so **whether a day is offered (point 3 of what it has to pass) is decided against this one.** Both are shown. Nothing issued after 12 UTC counts for either.
   - Same points, same reports, same days. SPC's areas are laid on the points; a point in several counts with the highest.
   - *Same steps:* SPC's day 2 and 3 know 5, 15, 30 and 45 %, days 4 to 8 only 15 and 30 %. For the main comparison ours is cut to the same steps. Each step of either gets
     the chance it had: on 2015 what 2016 showed, and the other way round (for the final years: what 2015 and 2016 showed). Below the lowest step neither
     counts as 0 but as "below 15 %" (or 5 %): the climate of the point and day times one factor, found the same way.
     A day without any SPC area counts like that everywhere.
   - Beside it: ours with its full chances, and at 15 % and at 30 %: how often an area was drawn, how much of it was hit, what share of the reports lay inside.
   - *Clearly better* means: the whole 90 % range of the difference in Brier score is on SPC's side.
2. **High chances.** In the first try 48 % came true 34 times in 100. One correction with two numbers (a straight line in the logit of the chance), for each day ahead,
   learned on 2015 and 2016 only. On those years themselves it's judged crosswise, one year from the other. The final years never go into it.
3. **Significant storms** get one try in a simpler form on 2015 and 2016: a weighted sum of four numbers: their own climate, the chance of any severe report
   from the chosen version, CAPE times shear, and helicity. A day ahead on which that isn't above the climate with its whole range has no chance of significant storms. No second try.
4. **The six versions**, all named now: one number; A; B as in the first try; B with only the numbers for the whole day (no single hours); B with 800 smaller
   steps (31 leaves, learning rate 0.02, at least 1,000 cases in a leaf); and the mean of that one and A. Chosen by the Brier score on 2015 and 2016 over days 2 to 7 together, a simpler one staying
   unless the other is better with its whole range.
5. **Runs:** learning every 3rd day of 2000 to 2014, choosing every 2nd day of 2015 and 2016.
6. **The final years aren't loaded** until the result of 1 to 4 is written down. If SPC is clearly better on days 2 to 7 all, it ends there.

**December 25, 2026, 09:15 UTC**, details left open above, settled while the learning years were still loading and nothing was scored:

7. A step that was drawn on fewer than 3 days of the other year counts together with the one below it, for SPC and for ours alike.
8. The weighted sum for significant storms is fitted crosswise on 2015 and 2016, like the correction of the chances.
9. The versions are tried in the order of change 4, each against the best one so far.

**December 25, 2026, 10:20 UTC**, after a reading of these rules by someone who didn't write them, before any score on 2015 or later:

10. **The pass mark for 2017 to 2019**, in place of points 1 to 4 of "What a day ahead has to pass". The old point 3 let "we can't tell" pass: with a range that is wide enough
    nothing is "clearly worse". Counted once, by `final.py count`, all ranges from blocks of 8 days.
    - **Main question:** days 3, 4 and 5 together, corrected chances, cut to SPC's steps, against SPC's outlook of the same morning, as the difference of the two skills
      against the climate, with a 95 % range.
      *Better than SPC's outlooks of 2017 to 2019:* the whole range above 0, and above 0 in each of the three years.
      *About as good:* the lower end not below minus a quarter of SPC's own skill on 2015 and 2016 on these days, and at most 2 points below. The number is in `frozen.json` before the years are opened.
      (SPC's part doesn't depend on our forecasts and is known already: 2.30 points on these days, so the lower end may not be below -0.57.)
      *Anything else:* "not shown to be as good". Then ours isn't offered for a day ahead and date for which SPC has drawn an area. Where SPC draws nothing at all, it's only offered
      if on those days alone it is better, with its whole 95 % range, than what SPC's empty map says (the climate times a factor in `frozen.json`, learned only on the wholly empty days of 2015 and 2016; the plain climate would be too easy, as these days are
      quieter than usual), and if "15 % or more" comes true 0.8 to 1.25 times as often as said on those days alone, on at least 20 of them. Said on fewer: not offered.
    - **One day ahead by itself** is only called better or worse than SPC with a 99 % range, as six are tried.
    - **Each day ahead against the climate:** the whole 95 % range above 0, and above 0 in each year.
    - **"15 % or more"** comes true 0.8 to 1.25 times as often as said; each step from 5 to 15 % (with at least 20 days) 0.75 to 1.33 times.
    - Ours with full chances, "what people had at 07 UTC", seasons and regions are shown and are never the reason for passing. A region clearly below the climate still gets nothing drawn.
    - More than 2 in 100 runs missing: loaded again before anything is scored. The result is written down whatever it is. There is no second go. If the count breaks off halfway (memory, power), nothing
      has been written and the same commit runs again unchanged; its draws have a fixed seed, so the numbers are the same.
11. **Nothing is learned again** with 2015 and 2016. Those years give the choice of the version, the correction, what the steps mean and the sum for significant storms, all in `frozen.json` with the
    checksums of the models and of the code. `final.py freeze` rehearses the count on them; as they were used for fitting, those numbers flatter and are never published as the result.
12. In place of "if SPC is clearly better on days 2 to 7 all, it ends there": it ends there if SPC is clearly better on days 3 to 5 together on 2015 and 2016.
13. **What is already in the house of the closed years:** SPC's report files hold all years, so `truth.npz` has the reports of 2017 to 2025 too, and `truth.py` prints how many points had one in each year. No forecast
    of 2017 or later was loaded. Of SPC's outlooks a few days of 2018 and 2019 were fetched on the morning of December 25 to see how the files are made, and the file for 2016 reaches to January 12, 2017; none
    was held against reports.
14. **Broken maps.** NOAA's files hold some that can't be: helicity of minus 4 billion everywhere in one member (November 29, 2000, and May 25, 2009, for example), and single points with impossible values. A map with more than 1 in 100 such
    values, or with the same value everywhere (CAPE, CIN and rain only if all other members have clear values), is replaced by the mean of the other members, single values are cut to a limit (`CAN_BE` in `inputs.py`); with fewer than three good members, or if a map didn't load,
    the run isn't kept and is asked for again. Before, a map that didn't load would have become zeros without a word. None had been lost, but the loading was started again from the
    beginning, at 10:07 and once more at 10:16 UTC, so that every run is treated alike. The first try was made without this guard.

**December 29, 2026, 03:40 UTC**, after 2015 and 2016 were scored and the version was frozen (`CHOOSING.md`), before anything of 2017 to 2019 was loaded, asked for by the reader of these rules:

15. **A day ahead that is clearly worse than SPC by itself** (its whole 99 % range below 0, as `final.py` prints it) isn't offered where or when SPC has drawn an area, whatever the main question says.
    Change 10 had dropped this, so good days 3 to 5 would have let a bad day 2, 6 or 7 through.
16. **The highest step that may be shown:** days 5, 6 and 7 only "15 % or more", day 4 nothing above "30 % or more". On 2015 and 2016 higher chances were said too high even after the correction, and
    the pass mark has no part for steps above 15 %. After the count this may only be made stricter.

**December 29, 2026, 06:37 UTC**, AFTER the final count on 2017 to 2019 (`results/final.txt`) and because of it. It only makes stricter, which change 16 allows, and was agreed with the reader of these rules:

17. **Day 2 draws nothing on days for which SPC draws nothing.** On those 403 days "15 % or more" came true in 13.3 of 100 where 20.0 were said, the part of the rules made for this case. It isn't to be repaired with 2017 to 2019:
    those years are used up.

**December 29, 2026, 09:48 UTC**, after March to August 2026 was counted and before anything of the other months was looked at:

18. **September 2026 to February 2027 has rules of its own,** in `WINTER.md`: fall and winter each by itself. Until that count, forecast days of these months are kept but not counted in public. That is the exception to point 4 of "Does it hold for today's ensemble?".
