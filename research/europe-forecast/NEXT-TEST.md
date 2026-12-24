# The next real test, fixed before it begins

Written on 24 December 2026. No measurement of a day in it exists yet. The mix goes on for people only after it is passed and somebody else has checked the code.

**What is tested:** the app's own code (`src/lib/eu-mix.ts` as committed together with this file), run on stored model runs. Nothing in it may be changed until the test is over; a change starts the test again.

**Days:** 28, from 26 December 2026 to 22 January 2027. Runs of 00 and 12 UTC from 25 December on. Evaluated once, on 23 January or later. An earlier look is allowed only to see that files arrive, without errors being worked out. If more than 4 of the days are missing, the test goes on until there are 28.

**Places:** the airports of the first test in the mix's area, without the 14 taken out then. At least 200 have to report.

**Compared with:** best match, rebuilt from the same runs as before. Where the live service's own past forecasts can be had, they are used as a check of that.

**Ranges:** 95 %, drawn by days in blocks of three. All figures for the runs of 00 and 12 UTC together.

## Passed, if all of this holds

1. Highs and lows, each of days 2 to 5: the error is smaller than best match's, with the whole range above zero.
2. Highs and lows for tomorrow: at least 3 % smaller, with the whole range above zero.
3. Highs and lows for today: not more than 1 % larger.
4. Hourly temperature, days 1 to 5 together: smaller, with the whole range above zero.
5. In each region (Nordic and Baltic; Germany, France and the Alps; south and east; French coasts and northern Spain; Poland to Serbia, Iceland and the Netherlands), days 1 to 5 together: highs and lows not more than 2 % larger.
6. Frost for tomorrow (low of 0 °C or less) is found no worse: hits divided by hits, misses and false alarms, not lower than best match's.

If only 5 fails, the mix stays off in that region. If anything else fails, it stays off everywhere.

## Also decided by it

- **500 to 750 m:** if the highs of today to day 2 are worse there with the whole range below zero, the fade begins at 500 m.
- **UK and Ireland, second step:** highs only, from ICON, ECMWF's AI model and ECMWF alone, without best match or any other Met Office data, plus a fixed amount by day (today to day 7: 0.68, 0.71, 0.77, 0.87, 0.87, 1.01, 1.00, 1.08 °C). In autumn that was 16 % better for tomorrow (10 to 21). It passes if highs are better on each of days 1 to 3 with the whole range above zero. Lows are only reported.

## Not covered by it

Heat, spring and summer. The rule for 38 °C was chosen on the days it was measured on (June to 6 October 2026). It is to be counted again, unchanged, on the days of June to August 2027: the error, hits, misses and false alarms for highs of 38 and 40 °C or more, for tomorrow to day 4, against best match.
