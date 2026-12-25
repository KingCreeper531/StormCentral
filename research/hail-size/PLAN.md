# The rules: what does the radar's hail size mean on the ground?

Written 2026-12-25, before any radar size was put beside any report.

## Data
- **The radar's size:** the list of storm cells that every weather radar makes with each scan (NEXRAD Level III hail index), the number the app shows as "Max hail". From NOAA's archive by years ([SWDI](https://www.ncei.noaa.gov/pub/data/swdi/database-csv/v2/)): ten files are easier on the servers than thousands of requests to Iowa State. That both hold the same numbers is checked on a day before anything is counted.
- **What people found:** the weather service's storm reports of hail (Iowa State's archive, all sizes) and the Storm Prediction Center's yearly list. The larger one counts.
- **Who lives there:** the 2020 census, block groups.
- **2016 to 2025,** days from 12 to 12 UTC.

## Days
Left out: the tornado AI's closed, compare and reserve days and its two-week blocks, and two days on both sides of those blocks. The rest in blocks of five days, drawn into halves with the seed 20261226 (`draw.py`): **one half to choose with, the other opened once.**

## A storm, and half an hour of it
- A storm is a cell that keeps its number at one radar, without a gap of over 15 minutes or a jump of over 15 km. It counts only at the radar nearest to it, 10 to 200 km away.
- Its life is cut into half hours. **The radar's size** of a half hour is the highest in it.
- **A report belongs to a storm** if it lies within 10 km of the storm's place at that time or up to 10 minutes before (hail falls for some minutes, and times are rough). Several storms: the nearest. After the last scan the storm moves on for 10 minutes.
- **The ground's size** is the largest report of that half hour.
- **Enough people:** 10,000 or more within 10 km of its way in that half hour.
- Each storm counts once: its half hours with a report share its weight.

Classes of the radar's size: none, up to 0.75, 1.00, 1.25 to 1.50, 1.75 to 2.00, 2.25 to 2.75, 3.00 and more (inches).

## Three questions
**1. Is the radar's number mostly too large?** For each class from 1.25 up: in how many of 100 storms with a report is the largest report at least 0.25 inch smaller? **Yes** if the whole 95% range lies above 50; **no** if it lies below 50.

**2. What did people find?** For each class: the middle one of the largest reports, and the size that 1 in 10 exceeded. **A class may be used** only if in the second half
- there are 100 storms or more on 30 days or more,
- the middle one is within 0.25 inch of the first half's, and the 1-in-10 size within 0.5 inch,
- and it isn't smaller than in the class below.

**3. The dangerous side.** Of all storms with enough people and 0.75 inch or less on the radar (or none), how many had a report of 1.5 inches or more? And of all reports of 1.5 inches or more, at how many did the radar show 0.75 or less? Counted twice: as assigned, and only where no other cell within 25 km had shown 1 inch or more in the 20 minutes before, because a report can land on the wrong storm.

Ranges are 95%, from drawing the five-day blocks again (4,000 times).

## A fake test
The reports of each day are dealt out again among that day's storms with a report. If the table looks the same, the radar's number says nothing about the size, only that there is hail.

## What the reports can't say
- **Too small for the largest stone:** nobody measures every stone (Blair 2017). So "1 in 10 found more than" is a **lower limit**.
- **Too large for small storms:** hail under 1 inch is seldom reported, because it isn't "severe". So the middle one is too high for small radar sizes. Checked with storms over 100,000 people and with storms of five reports or more.
- **Rounded** to coins and balls: 1.00, 1.75 and 2.75 are too frequent.
- **No report isn't no hail.** How many storms had none is said for each class, and nothing is concluded from it.

## Shown beside it
Season, four regions by longitude (west of 105, 105 to 95, 95 to 85, east of 85), distance (10 to 60, 60 to 120, 120 to 200 km), by day and at night.

## What the app may say
Only for classes that pass question 2, always with the radar's number first and unchanged. **The large size is never hidden or made smaller,** and the 1-in-10 size stands beside the usual one. If question 3 shows more than 1 of 100, the app also has to say that a small number isn't an all-clear. Nothing that lets anybody feel safe.

## Settled while building the table (2026-12-25, before any count)
- **There is no class "none".** The archive lists only cells for which the radar expects some hail, so the lowest class is **up to 0.75**. Reports without a listed storm nearby are counted apart. (Of those, one can't say whether there was a storm without a size or no storm in the list at all.)
- **The archive's 0.50 is two things in Iowa State's list:** "under 0.50" (there 0.01) and 0.50. Both are in the lowest class. All sizes from 0.75 up are the same in both lists (`same.py`, 2018-06-19, 18 to 24 UTC: all 1,875 cells found in both).
- **December 31 is left out** (it runs into the next year's file), and so are days on which the archive has reports beside it but no cells.
- **Question 3, the first share:** a storm counts in the lowest class if it had a half hour with enough people and up to 0.75 on the radar; it is a hit if one of those half hours had a report of 1.5 inches or more. **The second share** counts half hours with such a report. In the strict count the reports with a larger cell beside them are no hits, but stay in the number they are compared with.
- **A size in 10:** the smallest size that at most 1 in 10 of the storms exceeded.
