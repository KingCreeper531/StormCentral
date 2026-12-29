# The rule, fixed before anything is counted

Written on 29 December 2026. When this file was first pushed, stations had been listed and file sizes added up, but no forecast had been held against a measurement anywhere outside Europe and the US for this study.

## The question

Is a forecast mixed by us, from free global models and corrected with stations, better than what the app shows today? It is asked for each region on its own. There is no one number for the globe.

## What it has to beat

Today's answer: Open-Meteo's best match, moved to the height of the place with 0.65 °C per 100 m. Outside the 48 states the app adds no correction of its own.

It is rebuilt from stored 00 UTC runs. Which model best match takes in a region has to be shown with answers of the live service that were kept at the time. A region where that hasn't been shown is marked "stand-in", and nothing is decided there.

## Regions

Decided by country, in this order, first match counts:

1. Canada
2. Mexico, Central America, Caribbean
3. Brazil
4. the rest of South America
5. Turkey, Caucasus, Iran, Iraq, Levant
6. Arabian peninsula and North Africa
7. West and Central Africa
8. East and southern Africa
9. India, Pakistan, Bangladesh, Nepal, Sri Lanka
10. South-east Asia
11. China, Mongolia, Korea, Japan, Taiwan
12. Russia, Kazakhstan and Central Asia
13. Australia, New Zealand, Pacific

Europe has its own test, which goes on unchanged (`own-europe-forecast`, 26 December to 22 January). The US has its own server.

## Stations

- From NOAA's GHCNh, the hourly archive: airport reports and synoptic reports.
- A station can be drawn if its height is known, is below 2,500 m, and it reported on at least 80 % of the open days.
- At most 40 for each region. The first is the one with the smallest SHA-256 of its number; each next one is the station farthest from all drawn so far. No station is swapped after its errors were seen.
- Left out: ships, platforms, stations whose position is more than 300 m in height away from the model's ground. How many that is gets reported.
- Every second drawn station (2nd, 4th, …) is **kept away**: its measurements are never used for learning. It stands for a home or a village without a thermometer, and it is the number that decides.

## Days

- A day is the local calendar day at the station. Day 1 is tomorrow, seen from the 00 UTC run's date.
- **Open days**, for learning, choosing and for the table of today's errors: 1 October to 27 November 2026.
- **Closed days of the small trial**: 1 to 20 December 2026. Opened once, after the recipe is committed.
- **The final word**: 28 days, 11 January to 7 February 2027. They haven't happened yet.
- This is one season. A region that wins has won from October to February, and has to be looked at again in the other half of the year.

## Measured

- High and low: the largest and smallest of the day's reports on the hours that both have; a day needs at least 8 reports, none more than 3 hours apart. The forecast is read at the same hours. With reports every 3 hours that isn't the true high, but it is the same for both sides.
- Wind: the strongest reported mean wind of the day, the same way.
- Rain yes or no: 1 mm or more in the local day, only at stations and days where the reported amounts cover the day. Where a region has fewer than 100 wet days it says "too few".
- Values that the archive marks as wrong are left out; so are highs more than 25 °C off *both* forecasts. How many is reported.

## Better means

For days 1, 3, 5 and 7, over the kept-away stations. The range is 95 %, from 2,000 draws of the days in blocks of three.

Ours has **won a region** if all of this holds:

1. Highs and lows: the average error is smaller on each of days 1, 3, 5 and 7, and on days 1, 3 and 5 the whole range is above zero.
2. Highs and lows, days 1 to 5 together: at least 5 % smaller.
3. Wind: not more than 2 % larger.
4. Rain yes or no: hits divided by hits, misses and false alarms, not lower by more than 0.02.
5. No country with 5 or more kept-away stations has highs or lows more than 3 % worse.
6. At least 15 kept-away stations and 80 % of the days count.

Only there can it become the default, and only after the final word says the same. If one point fails, best match stays in that region, and the table says which point it was.

## What this can't show

Places far from any station, mountains above 2,500 m, single storms, the other half of the year, and the live service's fresher runs during the day.
