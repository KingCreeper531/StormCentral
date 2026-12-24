# Do balloons and weather stations make the automatic storm outlook better? The rules

Written on 2026-12-24, before anything for this test was loaded. Changes after that are listed at the end, with the date
and the reason. Whatever comes out, the outlook that's live stays as it is: a better version would be a second outlook
with its own name, its own test and its own count from its own first day.

## The question

The outlook knows the HRRR run, the radar of now and the climatology. Balloons and stations are only named in its text.
Does the chance get better when it also knows how far they differ from the model? The expectation is "hardly": the HRRR
has taken in most of these measurements already.

## Days

Whole days from 12 to 12 UTC that neither the outlook nor its proof has used: always the day two after one of theirs.

- **Choosing days**: every fourth day from 2021-01-04 through 2024-12-29. Anything may be tried on them. What is fitted is
  scored on years it hasn't seen.
- **Proof days**: every fourth day from 2025-01-04 through 2026-12-18. Nothing of them is loaded for this test until one
  version is frozen and pushed. It is scored on them once.

The severe reports, the squares, the areas, the window (2 to 7 hours after the run) and the scores are those of
`../RULES.md`. So are the eight runs a day.

## What may be used

An outlook is written 1:15 after its run's time. It may use only what was there by then:

- **Stations**: the airport stations' newest report between 0:40 and 1:05 after the run's time: temperature, dew point,
  wind. Held against the same run's forecast for 1 hour after its time.
- **Balloons**: the newest of 0 or 12 UTC that is at least 1:15 old when the outlook is written, and at most 8 hours, as
  in the live text. Held against the 1-hour forecast of the run before the balloon's hour, which didn't know it.
  That leaves four of the eight writings with balloons (runs of 15, 18, 3 and 6 UTC); the others have none.

Archives hold reports that came late. That makes this test a little kinder to the measurements than real life.

## What is compared

1. **Live**: the frozen formula of the outlook with its limit of 13 %.
2. **Refitted**: a weighted sum that knows the live formula's chance and a few of the model's own fields, but no measurement.
3. **Measured**: the same with the differences between measurement and model: stations alone, balloons alone, both.

Without the second one, a gain from fitting once more would pass for one from the measurements. The limits of 2 and 3 are
chosen on the choosing days, each for its best overlap (CSI).

## When it's worth something

First on the choosing days, each year scored with a formula fitted on the others: the best "measured" version must beat
both others in CSI, with the 90 % range of the difference (whole days drawn again, 1,000 times) above zero. If not, the
answer is no, the proof days stay closed, and that is reported.

If so, one version is frozen, and on the proof days all of these have to hold:

1. CSI better than "live" and than "refitted", each with the 90 % range of the difference above zero.
2. Better than "live" by at least 0.005. Less isn't worth more data that can fail.
3. Areas right and reports found each no more than 2 points under "live".
4. On quiet days (0 to 4 reports) no more than one area every two days.

Balloons are also scored alone on the four writings that have them, and stations by season, for information only.
