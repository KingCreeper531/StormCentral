# Storms over Mexico seen from space: the test

Written down before anything was trained or counted. A change after that is listed at the end, with its reason.

## The question

Can a picture made from the weather satellite show where storms are over Mexico, well enough to put on a map for people who have no radar? NOAA's own rain rate from the same satellite could not (ARCHITECTURE.md, "No satellite rain").

The idea is GREMLIN's (Hilburn, Ebert-Uphoff and Miller, arXiv 2004.07906): a small neural network learns from US radar what infrared pictures and lightning look like where it storms. They trained on three warm months east of 105° west, on days with many storm reports, and call it an open question how well it does elsewhere. So a good score in the US proves nothing for Mexico, and quiet days belong in the test.

## The data, all from NOAA's public buckets

- **Satellite**: GOES-19's 5-minute pictures (`ABI-L2-CMIPC`), channels 7, 8, 10, 11, 13 and 15, the newest and channel 13 from 15 and 30 minutes before. They reach south to about 15° north.
- **Lightning**: GOES-19's `GLM-L2-LCFA`, flashes and groups of the last 10 minutes.
- **Truth to learn from**: MRMS `MergedReflectivityQCComposite_00.50`, only within 230 km of a US radar.
- **Truth in Mexico**: the airports' own reports (Iowa Environmental Mesonet's archive). Never used for training.
- Only what was there at the time of the picture goes in: nothing newer than the moment itself.
- A grid of 0.04°, about 4 km, from 14 to 37° north and 118 to 79° west. The highest radar value in a cell counts. Clouds are moved to where they stand over the ground, by a height guessed from their temperature.
- Visible channels, ground height and Puerto Rico aren't in the first version. Each may be tried on the choosing days.

## The days

From 2025-04-08, when GOES-19 had taken over, to 2026-12-26. Whole days at fixed steps, so nobody picks storms: in every 12 days, days 0 and 3 are for **training**, day 6 for **choosing**, day 9 for the **test**. At least two days lie between any two sets.

- Training and choosing: 8 moments a day, 3 hours apart, starting at 0, 1 or 2 UTC in turn.
- Test: 12 moments a day at 45 minutes past the hour, when Mexican airports report, on even and odd hours in turn.
- The test days are opened once, at the end, for all methods together. The network, its cut-offs and this file are pushed before.

## What is compared

1. The network.
2. NOAA's rain rate (`ABI-L2-RRQPEF`), the one that failed: storms from 10 mm/h, rain from 0.5 mm/h.
3. A plain rule: cloud tops colder than a cut-off chosen on the choosing days, or lightning.

If the network doesn't beat the plain rule, the plain rule is the better answer.

## What counts

**Storm**: radar 35 dBZ or more. **Rain**: 20 dBZ or more. The cut-offs are chosen on the choosing days, with radar and with airports.

**Against radar** (south Texas and Arizona within 300 km of the border, and everything together):
- *found*: of the radar's storm cells, how many have a shown one within 10 km;
- *false*: of the shown cells, how many have no radar storm within 10 km.
- The same without the 10 km, as a second line.

**At Mexican airports**, report by report, the nearest one within 10 minutes of the picture:
- *found*: of the reports with thunder at the airport (TS, not VCTS) or heavy rain (+), how many have a shown storm within 15 km, about as far as thunder is heard;
- *false*: of the moments with a shown storm over the airport (within 4 km), how many have no rain, thunder, shower or storm nearby in any report from 30 minutes before to 30 after. Moments without two reports in that hour don't count.
- For rain: the same with any rain, and shown rain over the airport.

Separately for: thunder and heavy rain; steady rain without thunder; May to October and November to April; coast (under 200 m) and highland (over 1,000 m); day and night. A group with fewer than 100 reports, or fewer than 100 shown moments, is "too few to say".

**Ranges**: 95 %, from drawing whole days again 2,000 times.

## What it must reach to be shown at all

For storms, all of these on the test days:
- at least 60 of 100 found and at most 40 of 100 false, against the radars near the border **and** at Mexican airports;
- clearly better than NOAA's rain rate and than the plain rule: hits divided by hits, misses and false alarms together is higher, and the range of the difference stays above zero;
- no storm with frequent lightning left out: where the satellite sees 5 flashes or more in 10 minutes within some 10 km, a storm is always drawn, whatever the network says. False ones from this rule count like any other.

A group that has enough reports and finds fewer than 50 or has more than 50 false isn't shown for that place or season.

Rain has to reach the same 60 and 40 by itself. If only storms do, only storms are shown, and the map says so. If they don't either, that is the answer, and nothing is shown.

## What the test can't tell

An airport is one point, and its report covers the minutes around it. Some report only by day, or leave thunder out. A storm between airports is seen by nobody. Radar near the border is nearer to Mexico's weather than Kansas is, but it isn't the highlands or the tropics.

## Changes

**2026-12-28, before the network was trained and before any test day was opened:**
- *False at airports*: "moments without two reports in that hour don't count" is gone. Mexico's airports report once an hour, so it left 1,140 of 27,557 moments on the choosing days. Now one report within 10 minutes of the picture is enough, and any other within half an hour is read too. That is the stricter way for us: a shower between two reports counts as false.
- *Choosing days* get 12 more moments a day at 45 minutes past, like the test: at the full hour few airports have just reported (2,051 reports against 27,557). The ones at the full hour are used against radar, those at 45 at the airports.
- Counted on the choosing days' reports, the test will have about 200 with thunder or heavy rain, nearly all from May to October. November to April will be "too few to say".

**2026-12-28, after the first network was counted on the choosing days, before any test day was opened:**
- *What the first network did there* (5,000 steps, storm cut-off 0.35): near the border 60 of 100 found and 15 false, at Mexico's airports 81 found and 40 false. NOAA's rain rate: 22 and 38, 44 and 47. The plain rule at its best cut-off, 200 K: 38 and 5, 66 and 32. Rain doesn't get below 49 false at the airports at any cut-off tried.
- *"Clearly better"* didn't say where. It is read the strict way: near the border **and** at the airports, the range of the difference has to stay above zero in both. On the choosing days the first network had that near the border (+0.17, 0.14 to 0.20) and not at the airports (+0.02, -0.04 to 0.09).
- *One more network, and no third*: it also sees channel 5 (near infrared, by day), and learns from 8 more moments on the same training days, 90 minutes after the first ones. The better of the two on the choosing days goes to the test.

**2026-12-29, what goes to the test, written before any test day was opened:**
- *The last network* (7,000 steps, `network.npz`) on the choosing days, found / false of 100, near the border and at Mexico's airports. The first one is beside it at the same cut-off.

  | storms | border | airports | hits by hits, misses and false alarms, airports |
  |---|---|---|---|
  | last network, 0.35 | 60 / 14 | 84 / 40 | 0.54 |
  | first network, 0.35 | 60 / 15 | 81 / 40 | 0.53 |
  | plain rule, 200 K or lightning | 38 / 5 | 66 / 32 | 0.51 |
  | NOAA's rain rate, 10 mm/h | 22 / 37 | 44 / 47 | 0.31 |

- *The last network at 0.35 goes in.* It is the only cut-off tried that keeps both 60 and 40 at both places, and only just (60.4 and 39.5).
- *It isn't clearly better than the plain rule at the airports*, not on the choosing days either: +0.035, from -0.031 to +0.098. Near the border it is, by 0.15 at least.
- *The plain rule at 200 K* (its best at the airports) and *NOAA's rain rate at 10 mm/h* are counted on the same moments. Rain goes in with the network at 0.7, for the record: on the choosing days half of it was false.
- *What follows from the test*, with no other cut-off, network or rule afterwards:
  1. The network is shown only if it reaches everything under "What it must reach", at the airports and near the border, the clear lead over the plain rule in both places among it.
  2. If only that lead is missing, the plain rule is the better answer, and is shown only if it reaches 60 and 40 at both places by itself. On the choosing days it doesn't: near the border it finds 38.
  3. Otherwise nothing is shown, and the numbers are written down here.

## The verdict, 2026-12-29: nothing is shown

**From the choosing days, by the rule above. The test days were never opened.** The network reaches 60 and 40 at both places, but isn't clearly better than the plain rule at Mexico's airports, and the plain rule finds too few storms near the border. The test could only have confirmed that. Unopened, its days can still judge a better method, once: `fetch.py` and the others ask for `OPEN_TEST=1` before they load any of them.

95 % ranges in brackets, whole days drawn again (`final.py`):

| storms, of 100 | found | false |
|---|---|---|
| network, near the border | 61 (51 to 69) | 14 (11 to 17) |
| network, airports | 84 (76 to 90) | 39 (34 to 45) |
| plain rule, near the border | 38 (29 to 48) | 5 (4 to 6) |
| plain rule, airports | 66 (57 to 74) | 31 (22 to 41) |
| rain rate, near the border | 22 (14 to 32) | 38 (29 to 51) |
| rain rate, airports | 44 (36 to 52) | 47 (38 to 57) |

(The border's numbers here are from the moments at :45 alone, those in the table before from both sets.) These numbers flatter the network a little: its cut-off was chosen on the same days. By day 44 of 100 shown storms were false (37 to 51), over the airports all of them together 39. November to April had 7 reports, too few to say. Any rain at the airports: 69 found, 51 false.

**What a picture would have cost** every 10 minutes: some 48 MB to download (channel 5 alone 14.5 MB, by day; the lightning 11 MB), so some 6 GB a day; 3 seconds of one processor core; 0.7 GB of memory while it runs, measured on another computer than the server.

**What a next try needs:** another kind of input, not a third network on the same one. Seen from above, a cold cloud top says little of the rain under it, and training longer, on twice the moments and with channel 5, moved the airports' score only from 0.53 to 0.54. Untried ideas: radars in Mexico to learn from and to be measured by (the weather service was asked), the air's moisture and lift from a weather model, the red visible channel's fine texture by day, or microwave satellites, which see the rain itself but pass only a few times a day. Such a method is chosen on the choosing days again, and must be clearly ahead of the plain rule there before the test days are opened.
