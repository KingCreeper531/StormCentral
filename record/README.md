# How close was the forecast?

Once a day GitHub Actions saves what the app says for the days ahead at about 280 US airports, and later compares it
with what was measured there. The app shows the result under the forecast's source and on `/forecast-record`.

These rules were written before the first number was known. A change to them starts a new count.

A change to our forecast's formula doesn't: the page is about what the app said, and the app then says something else.
Such a change is marked instead. Every saved day has the number of its formula (`src/lib/us-mix.ts`, `MIX_FORMULA`), and
the page says from which day on the new one counts, as long as days from before it are in the count.

| Formula | From | What changed |
|---|---|---|
| 1 | the start | |
| 2 | the first day saved with `"formula": 2` | Lows aren't moved to a place's height any more, and are colder in valleys on dry, calm nights |

## What is saved

- **When:** once a day, at about 14:20 UTC (9:20 AM Eastern, 6:20 AM Pacific). A second run at 17:50 UTC only adds
  what the first one couldn't get. GitHub starts both late or, now and then, not at all, so an outside timer starts the job at
  9:20 AM, 2:20 and 4:20 PM Eastern as well (`shorts/cron-job-org.ts`). Nothing is saved after 23:00 UTC. Each day's file says when it was saved
  (`saved`, one time for each run) and which airports' own forecast came from a later run than the first (`later`).
- **A short day** has ours for fewer than nine airports in ten (252 of 280). Its file says `"short": true`; the airports it has are counted as always.
  Before that mark: December 24 (224 airports), 26 (126), 27 (none) and 28 (98), 2026; Open-Meteo hadn't answered GitHub's machines.
  December 28, 2026 has two times and no `later` yet: 56 airports are from the first (as in commit 947b1dc91 of the data branch), the
  42 others from the second (615ac0bfe). Both runs were started by hand, because GitHub had started none.
- **Ours:** the app's best match, through the app's own code (`src/lib/us-mix.ts`, `src/lib/day-chance.ts`). The job
  asks Open-Meteo only for the figures these need for a high, a low and a chance of rain. `record/ours.test.ts` checks
  that this gives the same result as the app's whole request.
- **The Weather Service's:** the National Weather Service's own forecast for the airport's grid square, read by the app's
  own code (`src/lib/nws-grid.ts`), in the same run. Its chances are for half days; the largest one of the day counts,
  which was right most often of five ways tried on 123 earlier days.
- **For:** tomorrow and the days up to seven ahead: the high, the low and the chance of rain, rounded as the app shows them.
- **Ours for days 8 and 9 too,** since the end of December 2026. The answers held them all along, so nothing more is asked for. They are neither counted nor shown: they are there to find out
  whether a range such as "41°, most likely between 30° and 53°" holds around our own number. The count and its rules stay as they were.

- **What Open-Meteo's best match is made from.** Our US mix was fitted with a best match made from NOAA's HRRR. Open-Meteo's documentation already names another
  model, and nobody tells us when it changes. So once a day, after everything is saved, one small request asks for the best match and the HRRR beside each other at
  ten to twelve airports (as many calls). The day's file says in what share of the next 18 hours both had the same temperature (`hrrr`, 1 on December 30, 2026). On the day this
  falls under half, the run fails once, so that somebody looks. What goes wrong with it costs the record nothing.

## What it is compared with

- The airport's official daily climate report (NWS "CLI", collected by the Iowa Environmental Mesonet), read two days
  later, when corrections are in.
- **A day** is the airport's calendar day. The reports keep standard time all year, so in summer theirs is an hour off
  the forecast's.
- **High and low:** in whole °F. A forecast was close when it was within 3°.
- **Rain:** 0.01 inch or more of rain or melted snow. A trace is no rain. A chance of 50% or more says it will rain;
  the forecast was right when it said so and it did, or when it didn't and it didn't.

## What counts

- Only a case that has all of it: our high, low and chance, the Weather Service's, and all three measured. Both are
  judged by the very same cases. The Weather Service's forecast reaches six days ahead, and the seventh only at some places: for that day only ours is counted.
- A station without a report that day isn't counted. Nothing is filled in.
- A broken report isn't counted either: one whose high or low is more than 25° from both forecasts for tomorrow, like a
  low of 99° in Montana. It is left out for both, at every number of days ahead, and stays in `measured/` as it came.
- A day on which no forecast could be saved is a gap. It stays one, and the page says so. A report that comes late is
  still read for up to ten days: it doesn't change afterwards.
- The figures are for the last 30 measured days. Under 14 counted days the page says only since when it has been counting.
- Near a place: the nearest three airports within 100 miles. The line under the forecast is about the nearest one.
- **Closer or about the same:** one of the two is called closer only when its share is at least two points higher and the
  difference is clear: larger than chance alone gives in 19 of 20 cases. Everything else is "about the same". The page
  says it in the same words and the same size for either.
  - At an airport chance is counted from the days on which only one of the two was right. With `d` such days, a
    difference up to `1 + 1.96 √d` days may be chance. For the three nearest airports together these are added in full,
    because neighbours have the same weather on the same days.
  - For the whole country the days are what varies, not the airports: the limit is 1.96 standard errors of the daily
    differences. Days in a row aren't quite independent, which this doesn't count.
- **When it says about 30%:** a right or wrong at 50% doesn't tell whether a 30% was any good. So for the whole country
  the page also says how often it rained when our chance for tomorrow was 25 to 34%, once there are 100 such forecasts.
- Our worst miss is the high or low for tomorrow that was furthest off, whichever way.

## Files

On the branch `forecast-record-data`, never on main:

| File | What |
|---|---|
| `forecasts/2026-12-26.json` | What was said on that day |
| `measured/2026-12-26.json` | What was measured on it |
| `record.json` | The counts, made again from the others every day; the app reads only this one |

| Here | |
|---|---|
| `airports.json` | The airports, with their Weather Service grid squares |
| `ours.ts` | Our forecast for many places at once |
| `measured.ts` | The climate reports |
| `main.ts` | The run |
| `../src/lib/forecast-record.ts` | The counting |

At most 900 Open-Meteo calls a day are made, counted over all runs; all airports take 561, the rest is for requests that failed. A source that is down makes a warning in the run;
the run fails only when no forecast could be saved three days in a row.
All airports take ten requests, 56 places in each. They go out one after the other on one connection, 2 seconds apart. After one that failed the run waits 3, then 6, then 12 minutes, and leaves the rest to the day's next run; when Open-Meteo says that the hour's or the day's allowance is used up, at once.

Try it: `npx tsx record/main.ts` writes to `record/out/`.
