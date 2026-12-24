# Reach: far away, mountains, false echoes

Written Dec 23, 2026. "Measured" unless marked "calculated". Scripts and results: folder `reach/`. Pictures: `reach/pics/`.
RIGHT, "equal false echo" and "sure" are the words of SCORECARD.md: 50 is chance, a second rain sensor nearby reaches 90. `+` or `-` behind a range means sure.

## Verdict
**Ours wins against both NOAA maps, on the sealed exam nobody tuned for.** RIGHT 84.0, NOAA 79.8 and 79.8, our first version 77.3. With equal false echo ours sees 6.9 points more of the rain than NOAA's lowest-beam map (+3.5 to +12.2) and 17.7 more than the base map the app shows (+12.2 to +23.1). It is better in 12 of 12 storms against each.

That needed three things: a small decision model that learned from ground stations what is rain, one more beam with a mountain table, and NOAA's hourly short forecast as a second opinion.

| row | result |
|---|---|
| 1. far away | **won as shown to 200 km**, past that only with the estimate and few reports (36 in the exam) |
| 2. mountains | **won against the base map. Against the lowest beam only as shown**, sure on tuning and check, not in the exam alone (79.8 against 75.7) |
| 5. false echoes | **won against the base map, as good as the lowest beam**, which is almost clean itself. At wind farms and ridges slightly behind, with a tested way to fix it (section 4) |
| Canada | **lost**, NOAA has Canadian radars. Keep NOAA's map there. |
| strength at rain gauges | **not better, maybe worse**: order 0.43 against 0.52 and 0.56 (about 220 gauges). This job is about where it rains, not how hard. |

It fits today's server.

## 1. Scores before and after
Three sets of cases. The models were never tested on a storm they had learned from.

| | cases | what it was for |
|---|---|---|
| tuning | 51 moments, 26 storms, 9,904 wet reports, 100,694 clear dry places | choosing everything |
| check | 24 moments, 15 other storms (many in the West), 3,087 wet, 49,504 clear places | sealed, opened once with everything frozen |
| exam | the scorecard's 14 sealed moments, 12 storms | opened once, with finished whole maps from the server code |

### Tuning cases
| map | RIGHT | rain seen | dry empty | equal false echo against NOAA lowest beam | against NOAA base | clear places with echo |
|---|---|---|---|---|---|---|
| NOAA base (the app today) | 81.3 | 67.2% | 95.4% | | | 0.24% |
| NOAA lowest beam | 81.7 | 66.2% | 97.2% | | | 0.06% |
| **before:** our first version (30 practice moments; NOAA 81.8 and 81.9 there) | 79.3 | 61.1% | 97.6% | -3.2 (-7.1 to -0.7)- | +6.0 (+3.1 to +8.9)+ | |
| cleaner without the forecast | 83.7 | 70.2% | 97.2% | +4.5 (+2.6 to +6.3)+ | +14.0 (+11.2 to +17.3)+ | 0.08% |
| **cleaner, final rule** | **84.8** | 72.2% | 97.3% | **+7.1 (+5.0 to +9.5)+** | **+16.7 (+13.3 to +20.7)+** | 0.05% |
| **the same, with the estimate where every beam is over 3 km up** | **85.5** | 73.8% | 97.2% | **+7.6 (+5.4 to +9.9)+** | **+17.1 (+13.5 to +21.0)+** | 0.06% |

### Check cases (sealed)
The version before the last rule (section 4) was scored here, once.

| map | RIGHT | rain seen | dry empty | against NOAA lowest beam | against NOAA base | clear places with echo |
|---|---|---|---|---|---|---|
| NOAA base | 76.8 | 56.7% | 96.8% | | | 0.17% |
| NOAA lowest beam | 77.7 | 57.3% | 98.1% | | | 0.09% |
| cleaner | 80.2 | 62.0% | 98.4% | +7.9 (+3.9 to +11.0)+ | +17.2 (+13.4 to +20.7)+ | 0.08% |
| cleaner without the forecast | 79.5 | 61.0% | 98.1% | +3.7 (-0.6 to +6.5) | +12.7 (+8.6 to +16.8)+ | 0.35% |
| with the estimate | 81.8 | 65.2% | 98.3% | +9.8 (+4.5 to +13.9)+ | +19.1 (+14.4 to +23.3)+ | 0.08% |

### Exam (sealed)
| map | RIGHT | rain seen | dry empty | against NOAA lowest beam | against NOAA base | clear sky empty | dry near rain empty |
|---|---|---|---|---|---|---|---|
| NOAA base | 79.8 | 63.1% | 96.6% | -10.1 (-14.8 to -4.7)- | | 99.5% | 75.1% |
| NOAA lowest beam | 79.8 | 61.5% | 98.2% | | +10.1 (+4.7 to +14.8)+ | 100.0% | 84.1% |
| **before:** our first version | 77.3 | 56.6% | 98.1% | -6.5 (-12.8 to -1.9)- | +3.7 (-1.9 to +8.9) | 99.7% | 84.7% |
| **cleaner, final rule** | **83.3** | 68.4% | 98.2% | **+7.1 (+3.4 to +11.8)+** | **+17.1 (+11.9 to +22.0)+** | 100.0% | 80.6% |
| **with the estimate** | **84.0** | 69.8% | 98.2% | **+6.9 (+3.5 to +12.2)+** | **+17.7 (+12.2 to +23.1)+** | 100.0% | 80.4% |

1,692 wet reports, 26,532 dry. The stick was run twice in a row on the same maps, once for each NOAA map as the yardstick; both lines are in `stick/exam_uses.log`.
- Better in 12 of 12 storms against each NOAA map (at equal false echo).
- Snow: 52.0% seen, NOAA 42.3 (base) and 48.0%. Light rain 79.7%, NOAA 73.4 and 70.6%.
- 150 to 200 km out: 75.8 against 68.0 and 69.7, sure as shown. Past 200 km 71.0 against 60.4 and 58.8, only 36 reports.
- Mountains: 79.8 against 71.4 (sure) and 75.7 (not sure). At equal false echo +11.1 (sure) and +2.4 (not sure).
- **Not better:** dry places near rain. Ours is empty at 80.4%, NOAA's lowest beam at 84.1% (not sure): our rain areas are a little too wide. Summer storms as shown 85.9, NOAA's base map 90.0 (one storm).
- As good as the tuning cases promised (+7.6 and +17.1), so little was learned by heart.

### By place (RIGHT; tuning / check)
| | wet reports | NOAA base | NOAA lowest beam | ours | with the estimate |
|---|---|---|---|---|---|
| 0 to 50 km from a radar | 2,307 / 655 | 85.1 / 80.8 | 83.9 / 80.3 | 89.0 / 84.8 | 89.1 / 85.0 |
| 50 to 100 km | 4,077 / 1,112 | 83.7 / 79.2 | 84.1 / 79.4 | 87.4 / 82.8 | 87.4 / 82.9 |
| 100 to 150 km | 2,549 / 805 | 79.4 / 76.3 | 80.3 / 78.1 | 82.3 / 79.0 | 82.6 / 79.6 |
| 150 to 200 km | 773 / 371 | 68.5 / 67.7 | 70.5 / 69.7 | 72.2 / 72.8 | **75.6 / 79.2** |
| past 200 km | 198 / 144 | 59.2 / 64.4 | 62.2 / 68.5 | 59.3 / 65.1 | **74.3 / 75.1** |
| mountains (500 m and more) | 1,266 / 752 | 74.8 / 74.2 | 77.4 / 77.1 | 79.4 / 78.6 | **82.1 / 81.6** |
| mountains in the West | 1,053 / 695 | 73.1 / 74.1 | 76.1 / 77.1 | 78.2 / 78.5 | **81.4 / 81.6** |
Tuning is the final rule. The check column is the version before the last rule, with the estimate that also reads satellites (section 3).
In the mountains the lead over the lowest beam is sure as shown (with the estimate, both sets), but not at equal false echo (+2.8 and +3.5).

## 2. Far away and mountains: what the beams can and can't give
35% of US land has no beam lower than 3 km above the sea, in the West 68% (calculated from the beam heights and the mountain tables).

**The rain is under the beams.** Share of rainy stations where a map or a beam has 5 dBZ and more:

| distance to the radar | wet reports | NOAA lowest beam | our raw lowest scan | any radar at any of 6 heights | no echo of any strength in ours |
|---|---|---|---|---|---|
| 150 to 200 km | 773 | 46% | 42% | 46% | 51% |
| past 200 km | 198 | 27% | 17% | 21% | 81% |

So out there no cleaning and no extra beam can win it. Something else has to say that it rains: section 3.

**Mountain table per radar: works, build it.** For each of 143 radars, each half degree and each km: which of the 6 lowest beams get past the ground (from the app's elevation tiles), how much of the lowest one is cut, and the ground's height. Where the lowest beam is hidden, the next free one is drawn.
- At the 502 rainy stations behind mountains ours went from 48% seen to 55%. NOAA's lowest beam has 56%, its base map 46%.
- It is needed at 66 radars, and at 52 of them for more than 1% of their area.

**Several beams everywhere: only one more is worth it.** Tested on 46 moments, without the forecast, change against NOAA's lowest beam at equal false echo:

| what the cleaner reads | |
|---|---|
| lowest scan only | -16.9 |
| and the classes (rain, birds, ground) | +0.7 |
| and storm tops, correlation, neighbourhood (22 numbers) | +1.5 |
| and the mountain table | +1.9 |
| and the table of places that always echo | +2.1 |
| **and the 1.3 degree beam with its classes** | **+4.1** |
| or the 0.9 degree beam instead | +2.5 |
| or all beams up to 3.1 degrees | +3.5 |
| the neighbour radars, or the satellite | no gain |

**The hole over the radar: closed.** Within 2.2 km the scan is empty. It is filled from the ring around it and the 1.3 degree beam. 187 wet reports: 55% seen before, 75% after, NOAA 57 and 58%. Check cases: 69% against 51 and 53% (only 45 reports).

## 3. Where no beam reaches: is NOAA's map underneath the honest best?
**No. An estimate from NOAA's own hourly short forecast (HRRR) is closer to the truth, and it can be drawn as what it is.** Places where every beam is over 3 km above the ground, 953 wet reports, tuning cases:

| shown there | RIGHT | rain seen | dry empty | equal false echo against NOAA lowest beam |
|---|---|---|---|---|
| NOAA base | 66.7 | 36.9% | 96.4% | -3.3 (-6.4 to +0.8) |
| NOAA lowest beam | 69.0 | 42.0% | 96.0% | |
| ours, nothing else | 69.4 | 40.9% | 97.9% | +9.6 (+3.5 to +15.2)+ |
| ours, NOAA base under it (the build today) | 70.9 | 46.1% | 95.7% | +2.9 (-0.2 to +6.4) |
| ours, NOAA lowest beam under it | 72.2 | 49.0% | 95.5% | +4.9 (+1.7 to +7.5)+ |
| **ours with the estimate** | **76.6** | 57.4% | 95.9% | **+14.0 (+6.2 to +20.6)+** |
| ours with the estimate, NOAA lowest beam under it | 78.0 | 62.1% | 93.8% | +4.3 (-0.5 to +8.3) |

On the sealed check cases (540 wet): 78.9 against 70.0 (lowest beam) and 66.8 (base), +18.4 (+1.5 to +29.5)+.
NOAA's map under the estimate shows more rain, and more false echo with it. So: the estimate first, NOAA's map as the way back when ours is missing.

What the estimate can be made of, rain seen at equal false echo in the same places (NOAA lowest beam 42.0%):

| | |
|---|---|
| satellite clouds alone | 20.5% |
| satellite and lightning | 21.2% |
| NOAA's satellite rain product | 14.7% |
| short forecast | 55.1%, sure |
| satellite, lightning and forecast | 57.0%, sure |
| **what the radar still sees, with the forecast (no satellite)** | in the table above |
| the same with the satellite | 60.1%, sure |

- **Satellite and lightning alone don't work**: half as good as NOAA's map. Clouds hide whether rain reaches the ground. They add 1.6 points to RIGHT on top of the forecast (78.2 against 76.6) and cost 10 to 17 MB per look. Leave them out at first.
- Near radars the forecast alone is far worse than any radar map (-24 where a beam is under 1 km). It must never draw anything there.
- **How it has to look:** hatched, no radar colors, no dBZ number, one strength. Legend: "Estimate: no radar beam is low enough here". Pointer: "Rain or snow likely, estimate. The lowest beam is 3.4 km up."

## 4. False echoes
**What works: a small decision model in place of the rules in `clean.ts`.** 100 little trees read 51 numbers for each km and give the likelihood that rain or snow reaches the ground there. They learned from stations. 89 kB, no graphics card.

Clear places (every station around was dry all hour), share with echo of 5 dBZ and more:

| | places | raw lowest scan | NOAA base | NOAA lowest beam | ours |
|---|---|---|---|---|---|
| all tuning moments | 100,694 | 12.55% | 0.24% | 0.06% | 0.05% |
| winter | 38,887 | | 0.339% | 0.067% | 0.003%* |
| summer half | 29,072 | | 0.320% | 0.117% | 0.062%* |
| ten clear or birdy nights | 24,546 | | 0.037% | 0.020% | 0.004%* |
| check: six clear nights | 15,000 | | 0.10% | 0.10% | 0.01%* |
| exam: dry stations under a clear sky | 14,086 | | 0.5% | 0.0% | 0.0% |

*Before the safety rule below. All tuning moments: 0.05% with it, 0.02% without. The raw share is from the 34 moments there were at first.

- **Birds and clear nights: as good as or better than NOAA, little left to win.** NOAA is almost clean there too.
- **Winter clutter: better.**
- **Wind farms, ridges, towers: solved in the main, one rule to add.** A table from 24 random scans says how often each spot echoes: 55,000 km2 do in half of all scans or more. Four clear nights of the check set, only places with every station within 75 km dry (42,000 km2 of them; raw radar shows echo on 83% of it in the one night I drew raw):

  | echo of 5 / 20 dBZ and more | NOAA base | NOAA lowest beam | ours |
  |---|---|---|---|
  | Oct 5, 2025 (birds) | 0.03 / 0.01% | 0.03 / 0.01% | 0.35 / 0.18% |
  | Nov 6, 2025 | 0.19 / 0.08% | 0.48 / 0.35% | 0.56 / 0.15% |
  | Feb 5, 2026 (winter) | 0.19 / 0.00% | 0.02 / 0.01% | 0.28 / 0.28% |
  | Jul 28, 2026 | 0.48 / 0.11% | 0.12 / 0.10% | 0.38 / 0.17% |

  So ours is slightly **behind** there. The rest comes from the safety rule below, which looks a second time without the forecast. Leaving that second look out where echo stands in half of all scans makes Oct 5 0.03 / 0.01%, the same as NOAA, and loses 1 of the 102 storms the rule is for. **Build it that way.** Only that one night was made with it, and the exam map didn't have it yet.
  The strongest spots, probably wind farms: 38.11, -121.81 (45 km from Sacramento's radar, usually 35 dBZ), 43.54, -111.83 (near Idaho Falls), 33.94, -101.65 (north of Lubbock), 41.45, -94.27 (southwest of Des Moines), 47.32, -97.99 (northwest of Fargo). The full list comes from `reach/code/habit2.py`.
- **Rain over those places isn't lost.** Where echo stands in half of all random scans, ours sees 76.8% of the rain, NOAA 58.7 and 68.1% (138 wet reports).
- **One loss:** Sep 28, 2026, 3 PM Eastern, false echo on 1.07% of the clear places, NOAA none. Without the forecast it was 5.6%. I haven't looked for the reason, because that is a check case.

**The forecast mustn't hide a storm it didn't expect.** It gave the largest gain of all, but where it had no rain at all, ours showed less than NOAA: echo of 15 dBZ and more over 102 rainy stations was kept at 65.3%, NOAA's lowest beam 75.5%, base 86.7%. That is dangerous on a day when storms pop up. So: **echo of 15 dBZ and more is judged a second time without the forecast, and either verdict can keep it.** Now 85.7%. Price: clear places with echo 0.02% to 0.05%, still under NOAA. Raw echo of 30 dBZ and more over a rainy station was never removed (19 cases). Weak rain the forecast missed still suffers: 17.3% seen, NOAA 18.5%.

## 5. Airport radars (TDWR)
**What NOAA's maps show:** no sign of them. The scorecard found the normal radar's height in the lowest-beam map at 67 of 67 airport checks, and the base map looked like the normal radar in 66 of 69. The fresh job came to the same with another method. NSSL's text may be about what the system can take, not what these maps show.
**What they give us:** within 90 km of one, tuning cases (2,136 wet): RIGHT 86.7 to 88.0, +3.0 (+0.6 to +7.3)+ over ours without them. Within 50 km +4.4 (+1.0 to +7.8)+. In the check cases only +0.5 (-9.4 to +5.7), not sure (398 wet). For the whole country +0.1.
So they aren't needed for reach. Their gain is age (see fresh.md) and the low view at about 45 cities. Second step, not first.

## 6. Canada
**NOAA's maps use Canadian radars, ours can't, and it shows.** Scored at Canada's own airport stations (hourly reports, up to 25 minutes after the map): 8 moments, 5 of them exam storms, 3,520 reports, 377 wet.

| from the nearest US radar | wet / dry | NOAA base, rain seen / dry empty | NOAA lowest beam | ours | with the estimate |
|---|---|---|---|---|---|
| under 150 km | 42 / 424 | 74 / 85.4% | 67 / 86.1% | 74 / 86.8% | 74 / 86.8% |
| 150 to 250 km | 31 / 458 | 45 / 88.4% | 55 / 89.5% | **26** / 94.5% | 52 / 90.4% |
| 250 to 460 km | 70 / 852 | 44 / 90.4% | 40 / 90.6% | **1** / 99.9% | 27 / 93.9% |
| farther | 234 / 1,409 | 4 / 98.4% | 6 / 98.5% | 0 | 0 |

- In Canada, ours is as good as NOAA to 150 km from our radars. From there on NOAA wins, clearly past 250 km. The estimate closes the gap to 250 km, not beyond.
- For the US it means little: a Canadian radar would see lower at 13 of 2,230 US stations, and over 54,000 km2 of US land (1.5% of the land north of 40 degrees), 16,000 of it by a km and more (calculated from the beam heights). The stations it would help most: northern Minnesota (Baudette, International Falls, Flag Island), Sault Ste. Marie and Ogdensburg.
- For Canada it means everything: outside the US, north of 40 degrees and within our radars' reach (2.1 million km2, land and sea) our beams are over 3 km up on 78%. Canadian radars would bring half of that under 3 km (calculated).
- **What is needed:** Canada's radar service offers full scans as files, but as a paid service, from $1,600 a month for 1 to 5 radars plus a set-up fee (found by a web search, I couldn't open the page). Its free server has pictures of the rain rate, no scans. It would be `dd.weather.gc.ca`; the related `api.weather.gc.ca` is refused here, so I didn't try.
- **Honest best today: in Canada, ours stops where our beams are over 3 km up, and NOAA's map shows from there on, not our estimate.**

## 7. What it costs
Measured with the server code (`reach/ts/map.ts`, `map_cost.ts`) on one core of the shared, busy test computer, every radar of the country, 20 moments. **It fits today's server.**

| | today's build | this |
|---|---|---|
| processor per scan | about 6% of a core in all (fresh.md) | 350 to 500 ms: reading 25 to 35, the 51 numbers 200 to 270, trees 100 to 200, drawing 20. At 25 scans a minute (measured count) **15 to 21% of one core** (calculated) |
| memory | limit 400 MB | **364 MB at most** (with the build's own limit of 160 MB for JavaScript). Too close: set the limit to 600 MB |
| disk | pieces | 237 MB of tables more, models 0.2 MB |
| traffic in | 7 GB a day | **18.5 GB a day** (measured file sizes and counts): 7.9 for correlation and the 1.3 degree beam everywhere, 3.6 for four more beams at 66 radars, 0.04 for the forecast |
| limits in `vps/setup.sh` | CPUQuota 50%, MemoryMax 400M | 100% and 600M, otherwise a start takes over 2 minutes for all radars |

- Making one picture of the whole country at 0.005 degrees costs 4.5 s and 1.1 GB on top. The app doesn't need it: it joins the pieces itself.
- The forecast: 1 s of processor and 1.7 MB, once an hour.
- The satellite and lightning would cost 10 to 17 MB and up to 50 MB per look. Left out.

## 8. What didn't work
- Satellite, lightning and NOAA's satellite rain as an estimate without a forecast (section 3).
- All tilts everywhere, and the neighbour radars' view of the same place: more traffic, no better.
- A smaller model (40 trees of 8 leaves): +0.2 instead of about +2.
- The rules of `clean.ts` with the tilt past the mountains: 79.6, still a sure loss (-3.0) against the lowest beam. The rules throw away weak rain. The holes were the smaller problem.
- Past 200 km, radar alone: 59.3 against 62.2.

## 9. Steps to build it
In `mosaic/` of the worktree. Every step can be scored alone with the stick.

1. **Tables.** Add the output of `reach/code/tables.py` (what mountains hide at 6 beams, always-echo places, ground height) as a download for the server, 52 MB packed (`reach/data/tab.tar.gz`), 237 MB on its disk. It takes the place of `hidden.json`. Not into the repository. Make it again when a radar moves, and the always-echo part twice a year (new wind farms).
2. **More files in `watch.ts`.** To N0B, N0H and EET come N0C, N1B and N1H for every radar, and NAB, NBB, N2B, N3B for the 66 radars with hidden beams. Never wait for them: the test used what was there at that second, also from the round before. The lowest scan alone decides when a piece goes out.
3. **`clean.ts` becomes the decision model.** `reach/ts/likely.ts` and `reach/ts/map.ts` do it already, on the app's own file reader, and give the same as the test (8 of 2,061 stations differ). Keep today's rules as the way back when classes or tables are missing.
4. **The next free beam past mountains** in `pack.ts`, in place of HIDDEN, and the ring over the radar in place of the deaf hole. The pointer has to name the beam's height.
5. **`forecast.ts`, new:** once an hour three rain fields for two hours from the HRRR store, 1.7 MB, read by `reach/ts/grib.ts`. If it is over 3 hours old, use the model without the forecast by itself. That one still beats both NOAA maps on the tuning cases.
6. **The safety rule** of section 4: 15 dBZ and more is judged a second time without the forecast. Not where echo stands in half of all random scans (wind farms). A test in `clean.test.ts` must hold it, with one of the 102 cases.
7. **The estimate as its own layer:** one bit for each km in the piece, drawn hatched, with its own legend line and readout. A switch to turn it off. Never in rain totals, alerts or "strongest echo".
8. **Two weeks in the shadow.** The server makes both versions, the app shows today's. The stick scores every storm by itself. Switch over when it beats both NOAA maps there too.
9. **Learn again every season** from new storms, never from the exam. Keep new storms aside as the next exam.
10. Later: airport radars at 45 cities, together with the fresh job's use of them.

## 10. Rows that aren't won, and the road
| row | now | shortest honest road |
|---|---|---|
| past 200 km, equal false echo | +9.1, not sure (198 wet reports); as shown sure | more cases: collect a winter, about 5 times as many reports. No new data needed. |
| mountains against the lowest beam at equal false echo | +2.8, not sure; as shown sure | more cases from the West; reports from mountain stations that aren't at airports (they mostly give amounts, not minutes). More radars there would help everyone: nobody has them. |
| weak rain the forecast missed | 17.3% seen, NOAA 18.5% | a fresher forecast (the 15-minute one, same store), and the satellite as a second opinion. Not tested. |
| airport radars | sure on tuning, not on check | 30 more storm hours near the 45 cities. |
| strength at rain gauges | order 0.43, NOAA base 0.52, lowest beam 0.56, our first version 0.46 (exam, about 220 gauges, no test of how sure) | find the reason first. Two suspects, not tested: ours shows single 250 m spots where NOAA's are evened out, and weak echo is lifted. Score with evened-out values and without the lift. |
| Canada | section 6 | Canada's radar files, a paid service, and a host that is refused here. |
| the sea past our radars | nothing to score with | ships and buoys report no rain by the minute. **NOAA's map underneath is the honest best there.** |

## Pictures
- `reach/pics/west.png`: rain and mountain snow in the West, Dec 26, 2025 (exam). Ours with the estimate hatched, NOAA's two maps, and the stations that had rain.
- `reach/pics/east.png`: snow and rain in the East, Dec 16, 2026 (exam). It also shows what ours misses over Canada.
- `reach/pics/birds.png`: Oct 5, 2025, birds over the middle of the country. Raw radar, ours, NOAA.

## 11. Limits
- The classes of the newest scan were used even when they came up to about half a minute after the map's moment. A real server has to use the ones before for that long, as fresh.md describes.
- The rule for wind farms (section 4) was added after the exam. It takes echo away at 55,000 km2 only, so it can't change the exam much, but it wasn't in it.
- The truth is airport stations. They stand in valleys, near cities, and not on the sea. Mountain tops aren't tested.
- The check set was first started by mistake before its table was written. It stopped before reading anything. Both starts are in `reach/check_uses.log`.
- The last rule (section 4) was made after the check set was opened, from the tuning cases only. Its sealed test is the exam.
- A forecast is in our map now. Some of what people see near the edge of rain is "likely" and not "measured". Every echo drawn as radar still needs echo within about 1.2 km on a real beam; the forecast alone draws only hatched places.
- Weak echo is lifted to at most 10 dBZ where rain is likely, so that it can be seen. That is a choice, not a measurement. Leave it out of rain totals.
- 24 random scans decide what "always echoes". Rare clutter isn't in the table.
- Only the mainland. The HRRR also covers Alaska in a map of its own; Hawaii, Puerto Rico and Guam have none.
