# The rules: from the heaviest rain to the crest

Written 2026-12-25, before any crest was put beside any rain. Looked at until then: lists of files, one gauge's file layout (first and last three hours), the rain files' description.

## Data
- **River levels:** hourly, in UTC, from CAMELSH version 6 (Zenodo 16729675, CC BY 4.0): USGS gauges' own records, 1980 to 2024. One file per gauge.
- **Land above the gauge:** outlines and attributes of the same collection (Zenodo 15066778; from USGS's GAGES-II).
- **Flood stages:** the National Weather Service's, as its river service has them today (api.water.noaa.gov).
- **Rain:** NOAA's hourly analysis AORC 1.1 on a grid of about 1 km (Amazon, noaa-nws-aorc-v1-1-1km), averaged over the outline. Only the 6-day blocks and squares that hold a crest are fetched.

## Gauges
Lower 48 states; up to 2,000 km² above the gauge; a "minor" flood stage in feet; levels for at least three quarters of 2018 to 2021. If there are more than 700: 700 drawn by a fixed seed (20261225), equally from the six size classes (up to 50, 100, 250, 500, 1,000, 2,000 km²) as far as they reach. The closed years have no say in it. Left out:
- a gauge that stands at or above flood stage in more than 5% of the hours of 2018 to 2021 (its zero isn't the weather service's, or it isn't a river that floods from rain),
- **a gauge where rain isn't what makes it crest:** more than 3 of 10 of its high waters in the open years without 10 mm of rain (tide, dams, snowmelt),
- one with fewer than 6 usable high waters in the open years.

## High water and floods
- **Crest:** the highest level within 72 hours before and after; the first hour, if it stands longer. No gap over 3 hours from 96 hours before to 6 hours after. A single hour that sticks out by more than half of the whole rise is a slip and doesn't count.
- **High water:** a crest at or above the level that a gauge reaches 3 times a year on average in the open years, or its flood stage, whichever is lower.
- **Flood:** a crest at or above its "minor" flood stage.
- **The rise begins** at the last hour before the crest at which the level was still within the lowest fifth between the lowest level of the 96 hours before and the crest.

## The heaviest rain, and the number
- Rain averaged over the land above the gauge, from L hours before the rise begins to the crest. L: 6 hours up to 100 km², 12 up to 500, 24 above.
- At least 10 mm in all, else the crest isn't used (and is counted as "without rain").
- **The heaviest rain** is the 3 hours in a row with the most. **The number is the hours from the middle of these to the crest.** Below 0.5 it's set to 0.5; the hourly data can't tell less.
- Beside it: counted from the middle of all the rain in that window.

## Two halves
**2018 to 2021 are for building. 2022 to 2024 are closed** and opened once, after the last rules and a list of every gauge's number are pushed. Until then the reading script cuts each gauge's record at 2022-01-01 and no rain after it is fetched. (Those years hold days that are closed or kept back for this project's tornado tests. Nothing about tornadoes or storms' marks is read or told here.)

## A gauge's number and its band
- **Own number:** the median over the gauge's high waters in the open years.
- **Right** means: within 2 hours of it, or within a third of it, whichever is more. So 6 hours means 4 to 8, 12 means 8 to 16.
- **The simplest guess:** the median of all high waters of that size class (every gauge weighs the same).

## Three questions, three main numbers, on the floods of 2022 to 2024
| | yes | no |
|---|---|---|
| **1. How often is the gauge's own number right?** | at least 2 of 3, and the range's lower end at least 60% | the range's upper end under 50% |
| **2. How much more often than the simplest guess?** | at least 5 points, and the range above 0 | the whole range within 5 points of 0, or below |
| **3. At gauges picked beforehand, how often is it right?** Picked: at least 8 high waters in the open years, and at least 8 of 10 of them right by the number from the others. | at least 3 of 4, and the range's lower end at least 70%; and at least one gauge in five is picked | the range's upper end under 70%, or fewer gauges |

Anything else is undecided. **Ranges are 98.3%** (three questions), from drawing five-day blocks of the whole country again 2,000 times, and by drawing gauges again; the wider one counts. Each also without its biggest block.

**A line on the flood warning's page may be proposed only by question 3,** and only for picked gauges.

## Also shown
- How much it varies from flood to flood at one gauge (the middle 8 of 10, as a multiple of its number), by size class.
- **What tells it best,** in the open years only, each gauge judged by a rule made without it: area alone; with slope, shape, length of the river, built-up land, dams; with what's known of the storm (how much in 3 hours, how long, how high the river stood before). Then the best one without the storm, once, on the closed years: that's the number for a river without a record of its own.
- **When it starts:** the hours from the heaviest rain to flood stage. A crest is not when the water comes.
- By size class, region, season, floods against other high waters, and basins with many dams.
- A circle of the same area around the outline's middle in place of the outline: how much worse.

## Fake tests
- **Numbers dealt out:** each gauge gets the number of another one of its size class. The advantage in question 2 has to vanish.
- **The wrong rain:** the same calculation with the rain of ten days earlier. It shows how often "right" comes by chance, because the window ends at the crest.

## Made-up data first
Rivers with a lag that's known, with and without differences from flood to flood, with rain in one and in several bursts, and with clocks and levels a little off: does the calculation find the lag, and how wide is its own error? And a country in which all rivers of one size are alike: question 2 must say "no".

## What the numbers can't say
- **It looks back from a crest.** Most heavy rain brings none. "It crests 6 hours after" is only about when it does.
- The heaviest rain can only be told once it's over. More rain moves the crest.
- The rain is an analysis, not the truth. Its hours are least sure in mountains and in the West.
- Gauges with a flood stage aren't a random pick of rivers.

## What may be said
Never that there's time. The water is over the bank before the crest, and in small basins it can come within minutes. If a line comes out of this, it stands with "Never drive or walk through water on a road", gives a range and not a number, and gives way to a forecast of the weather service.
