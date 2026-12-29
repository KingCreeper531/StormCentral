# The next real test, fixed before it begins

Written on 24 December 2026 and made exact the same day after a review. No measurement of a day in it exists yet. The mix goes on for people only after it is passed and somebody else has checked the code.

## What is tested

**One commit for all of it: `bf61f748169ecb19bfb940ae5414ccabf971c48c`.** The program `next-test/next_test.py`, the places in `next-test/places.json` and the app's mixing code (`src/lib/eu-mix.ts`, `src/lib/us-mix.ts` and what they load, bundled from `next-test/mix.ts`) are taken from that commit, whatever has changed since on any branch:

```
git worktree add ../frozen bf61f748169ecb19bfb940ae5414ccabf971c48c && cd ../frozen && npm ci
npx esbuild research/europe-forecast/next-test/mix.ts --bundle --platform=node --format=esm --outfile=/work/mix.mjs
pip install numpy==2.* scipy s3fs omfiles
python research/europe-forecast/next-test/next_test.py /work fetch    2026-12-26 2027-01-22
python research/europe-forecast/next-test/next_test.py /work reports  2026-12-26 2027-01-22
python research/europe-forecast/next-test/next_test.py /work previous 2026-12-26 2027-01-22
MIX_JS=/work/mix.mjs python research/europe-forecast/next-test/next_test.py /work score 2026-12-26 2027-01-22
```

If the mixing code that would go live differs from it by then, the differences must give the same numbers on this test's own forecasts, to 0.01 °C, or the test starts again.

## What the words mean

- **Day**: the day *forecast*, a local calendar day at the place, from 26 December 2026 to 22 January 2027 (28 days). Each is scored for every lead. A forecast for day 5 of 26 December is therefore from 21 December. Those runs are older than this file, but none of the measurements they are held against is.
- **Lead**: the day forecast minus the local date at the moment of the forecast. 0 is today, 1 tomorrow.
- **Forecast**: runs of 00 and 12 UTC. "Now" is eight hours after the run, when it can be had: 08 and 20 UTC.
- **Hours before the run**: the newest earlier run (12, then 24 hours before) gives them, for best match and for the three models alike. So the past half of today is each side's own last forecast of it, not a measurement. The live service does the same with fresher runs.
- **Measured**: airport reports. For each full hour the report nearest to it within 35 minutes. High and low are the largest and smallest of a day's hours. A day at a place counts when 90 % of its hours are there.
- **Error**: the distance between forecast and measured high (or low) in °C, averaged over all places and runs. "Smaller by x %" is 100 × (1 − sum of the mix's errors / sum of best match's), over the same cases.
- **Hours**: only those after "now".
- **Range**: 95 %, from 2,000 draws of the days forecast in blocks of three, seed 0.
- **Best match**: rebuilt from the same stored runs by the rule found in `RESULTS.md`.

## When something is missing

- A run that is missing for best match at a place: that forecast is left out for both. One missing for the mix's models: it stays in, and the mix does what the app would (two models, or best match alone).
- A day counts when at least 150 places have a high for it. If fewer than 24 of the 28 count, the test goes on, day by day, until 28 count.
- At least 170 places have to report on 70 % of the counting days. If fewer do, the test isn't valid. It is then done again on the following 28 days. (230 are asked for; in a dry run on 16 to 21 November 2026 191 did.)
- The stored runs are kept for about 95 days: fetch them by the end of February.
- It is scored once, on 23 January or later. Before that only whether files arrive may be looked at.

## Passed, if all of this holds

1. Highs and lows, each of days 2 to 5: the error is smaller than best match's, with the whole range above zero.
2. Highs and lows for tomorrow: at least 3 % smaller, with the whole range above zero.
3. Highs and lows for today: not more than 1 % larger.
4. Hourly temperature, days 1 to 5 together: smaller, with the whole range above zero.
5. In each region (Nordic and Baltic; Germany, France and the Alps; south and east; French coasts and northern Spain; Poland to Serbia, Iceland and the Netherlands), days 1 to 5 together: highs and lows not more than 2 % larger.
6. Frost for tomorrow (low of 0 °C or less) is found no worse: hits divided by hits, misses and false alarms, not lower than best match's.

If only 5 fails, the mix stays off in that region. If anything else fails, it stays off everywhere.

## The second count, against the live service's own past

Open-Meteo's `previous-runs-api` gives, for each hour, what best match said 1 to 5 times 24 hours before. The same places and days, highs and lows, days 1 to 5. It is the harder one for the mix: the live service's figure for a day's later hours comes from runs up to a day newer than the mix's. It has no today.

- **The first count fails:** the second changes nothing.
- **The first passes, and in the second the mix is better (its error smaller, whatever the range) on days 2 to 5, highs and lows:** they agree. Passed.
- **The first passes, but in the second the mix isn't better on one or more of days 2 to 5:** they disagree. The mix stays off. First it is found out why (is best match rebuilt wrongly, or is it the fresher runs?), then there is a new test on new days, in which the mix gets runs as fresh.
- **Only tomorrow isn't better in the second:** the mix goes on from day 2, and tomorrow stays best match's until runs as fresh have been compared.
- **The rebuilt best match is off from the live one by more than 10 % in its average error on days 2 to 5:** the first count isn't trusted either, and the reason is looked for before anything goes on.
- **It can't be had for at least 20 of the days:** the first count alone doesn't turn the mix on.

## Also decided by it

- **500 to 750 m:** if the highs of today to day 2 are worse there with the whole range below zero, the fade begins at 500 m.
- **UK and Ireland, second step:** highs only, from ICON, ECMWF's AI model and ECMWF alone, without best match or any other Met Office data, plus a fixed amount by day (today to day 7: 0.68, 0.71, 0.77, 0.87, 0.87, 1.01, 1.00, 1.08 °C). In autumn that was 16 % better for tomorrow (10 to 21). It passes if highs are better on each of days 1 to 3 with the whole range above zero. 20 airports; lows aren't scored.

## Not covered by it

Heat, spring and summer. The rule for 38 °C was chosen on the days it was measured on (June to 6 October 2026). It is to be counted again, unchanged, on the days of June to August 2027: the error, hits, misses and false alarms for highs of 38 and 40 °C or more, for tomorrow to day 4, against best match.

## To repair after the test, before the mix is ever turned on

- Android's background script doesn't notice a refusal by Open-Meteo: it gets a plain error instead of an `HttpError`.
- A server that is broken is asked again at every refresh: remember a failure for an hour, and share a request that is under way.
- Rain at -2 °C or snow at +5 °C: icons and rain stay best match's while the temperature moves.
- A place without a height gives no number.
- With 38.4 °C in best match only the hottest hour is lifted.

## Changed since the freeze: only how the second count's figures are fetched

Written on 25 December 2026, before the first day of the test. The frozen commit is as it was; this stands beside it.

**What:** the step `next_test.py ... previous` isn't run. `next-test/fetch_previous.py`, from this branch, collects the same figures instead:

```
python research/europe-forecast/next-test/fetch_previous.py /work 2026-12-26 2027-01-22
```

**Why:** the frozen step asks for ten places and 30 days at once. On 25 December the service cut such long requests off and then refused more ("Too many concurrent requests"). The new program asks for two places and ten days at a time, one request after the other with pauses, stops at a refusal and goes on where it was when it's started again, over several days if need be.

**What stays the same:** the address, the places, the days, the five values, the files it leaves, and everything that reckons with them: the forecast, `score` and all rules above. Both programs were run against the same made-up service: the files for all 250 places hold the same figures. It comes to about 750 counted calls instead of about 535, as each small piece counts as at least one a place.

**Checked before and after the test:** `git rev-parse bf61f748169ecb19bfb940ae5414ccabf971c48c^{tree}` has to give `b0f78418886721a0a33535cebeddda1db7dd2f82`, and these files of that commit have these SHA-256 sums:

| File | SHA-256 |
|---|---|
| `research/europe-forecast/next-test/next_test.py` | `c86d6d70958caaf956f1401ce1ebe78f91e8a3abb991ad0d56bafb3c5340faba` |
| `research/europe-forecast/next-test/places.json` | `52a696ebc69660e88b5d9bdce28af4c8d74317db85c8014d91dde96658c36c5d` |
| `research/europe-forecast/next-test/mix.ts` | `868e8d938508cd1fc4a8ad24de00e0cc9f886f75f9f76d0186d62a05cd12343d` |
| `src/lib/eu-mix.ts` | `b7ad1185d371f2366d570dfa372f9d5529c6cbb88d3dda56b85342819ae5f2d7` |
| `src/lib/us-mix.ts` | `0657d52238d5318d15c72bdda940e967836240e9963d08d252f792ba926d4a14` |

## A third count, for information only

Written on 25 December 2026, before the first day of the test. **It decides nothing.** Whether the mix goes on follows from the first two counts as they are written above. If they disagree, the mix stays off, whatever this one says.

**Why:** the first count gives both sides the runs of 00 and 12 UTC. The live service, against which the second one reckons, had newer ones. This one gives both sides what is newest, as in the app, and so shows how much of a difference between the first two comes from fresher runs.

**How** (`next-test/third_count.py`; the frozen program does the reckoning, with two things put in its place):

- **Moments:** 06, 12 and 18 UTC on every day, instead of eight hours after the runs of 00 and 12 UTC.
- **Where a value comes from:** for each model and each hour, the newest run that has that hour and was there at that moment. A run was there from the time Open-Meteo's own note about it (`created_at` in its `meta.json`) says. Runs up to 40 hours old are looked at, so hours already over come from the newest run that began before them, for best match and for the three models alike.
- **Best match** is put together from these by the same switching between models as in the first count.
- **From AWS only.** No call to Open-Meteo.
- Everything else is the first count's: places, days, leads, what is measured, what counts as missing, error, range. "Now" is the moment itself.

```
python research/europe-forecast/next-test/third_count.py /work fetch 2026-12-26 2027-01-22
MIX_JS=/work/mix.mjs python research/europe-forecast/next-test/third_count.py /work score 2026-12-26 2027-01-22
```

It is run once, after the first two have been judged. It checks by SHA-256 that `next_test.py` beside it is the frozen one.

**What it can't show:** the live service may take in a run some minutes earlier or later than its note says, and may join runs differently.

**What I expect, before counting:**

- The mix is better, but by less than in the first count, because best match's short-range models start every three hours and the mix's three every three to six.
- Most of the difference shows today and tomorrow: highs for tomorrow 3 to 10 % better, days 3 to 5 about 8 to 16 %.
- Lows for tomorrow 5 to 12 % better, days 3 to 5 about 8 to 15 %.
- If the gain is about as large as in the first count, fresher runs aren't the reason for the poorer first look against the live service (`APP-VERSION.md`), and the rebuilt best match has to be looked at again.
- If it is close to nothing on days 2 to 5, the first count flatters the mix, and it shouldn't be used to argue for switching it on.

**Tried out** on 16 to 18 November 2026, days already used up, only to see that it works; its figures aren't given. 2,000 picks of a value were redone in another way, for random places, models and hours at four moments: all the same, and no run was used before it was there. Loading takes about 45 seconds for each day of runs. The program is fixed from here on, SHA-256 `b39ac8327daed76dfc7f6035729c85242760db586d8ed2a6b8537f3c120ba038`.

## Whether the files arrive

`next-test/check_files.py FROM TO [reports]` counts them, reads no temperature and works out no error. Seen on 25 December 2026, before the first day of the test:

- Of the 11 runs of 00 and 12 UTC from 20 December to 25 December 00 UTC, all twelve models have all, except ICON global of **24 December 00 UTC**: nothing of that run is in the bucket. By the rule above ("When something is missing") the forecasts of that one run are left out for both sides at the places whose best match needs it (58 with ICON-D2 and 86 with ICON-EU, of 250). No rule changes.
- On 22 to 24 December, 205 to 209 of the 250 airports had reports for at least 22 of 24 hours (150 are needed).

Seen on 29 December 2026, 09:10 UTC, after the first three days of the test (26 to 28 December):

- All twelve models have all 18 runs of 00 and 12 UTC from 20 to 28 December, except ICON global of **24 December 00 UTC** (known) and, new, of **28 December 00 UTC**: nothing of it was in the bucket. The same rule holds for it, and nothing else changes.
- 207 to 209 of the 250 airports had reports for at least 22 of 24 hours (150 are needed).
- The frozen commit's `fetch` and `reports` steps ran for these days without an error: 214 files of runs, 42 of reports. No error of a forecast was worked out and `score` was not run.
