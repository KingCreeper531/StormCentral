# Low sound before tornadoes: the rule, written before the count (December 30, 2026)

**Question.** Two storms rotate about equally strongly on radar, equally far from a microphone. One makes a tornado, the other doesn't. In the 30 minutes before touchdown, does the sound tell which one it is?

**Known before.** One small tornado near Perkins, Oklahoma (May 11, 2017), measured from 18.7 km: more low sound from 7 to 8 minutes before (arXiv 1809.00038). NOAA's earlier network reported many signals near tornadic storms, without a published count of false alarms that was found. Computed storms (Coffer and Parker 2022, 0.1 to 2 Hz) sounded alike with and without a tornado to come. Two conference abstracts of 2021 speak of searching the USArray recordings; no count over them was found. One of them (archive.aps.org) couldn't be opened from here.

**Seen before this rule.** 16 tornadoes on days to choose on, no control. The recordings come mostly whole. In calm air the band 5 to 15 Hz rises smoothly over half an hour or more while a storm comes near; in wind both bands follow the gusts. So nearness and wind have to be equal, or anything looks like a signal.

## Data
- Microphones: networks TA and N4, channel BDF, 40 samples a second, 2010 to 2016, east of 107 W. Nothing after December 31, 2016.
- Tornadoes: SPC's list. Rotation: NCEI's list of the radars' mesocyclones (MDA), strength 5 or more, within 80 nautical miles of the radar.
- **Case**: first tornado within 50 km of a running microphone (no other within 50 km of it in the 90 minutes before), with a listed rotation within 15 km of touchdown from 15 minutes before to 5 after. One per microphone and 30 minutes.
- **Control**: the strongest listed rotation of its hour within 50 km of a microphone, with no tornado within 75 km of it and none within 50 km of the microphone from 90 minutes before to 60 after. Its time takes the place of touchdown.
- By radar alone (no sound looked at) 4 controls per case were picked, 2 more with a report of hail of 1 inch or more or of damaging wind within 20 km and 30 minutes. Each is used for one case. 479 cases, 1,916 and 936 controls.

## Days
Blocks of 7 days (12 to 12 UTC, counted from January 1, 2010). Every third block is to **choose** on (164 cases, 89 days), the others are to **count** on, once (315 cases, 146 days). A case only meets controls of the same part.

## Measure
Power in pieces of 25.6 s. Bands: **a** 0.5 to 5 Hz, **b** 5 to 15 Hz. For a stretch of time the quiet quarter counts (the 25th percentile of the pieces, in dB): gusts come and go, a steady sound stays. Either as **level** or as **change** against the same microphone 90 to 35 minutes before. Stretch: the last 30 minutes or the last 10. That makes 8 measures. More sound must mean tornado; the reverse doesn't count.

Travel time: distance at touchdown divided by 340 m/s; the stretch ends with the sound that set out at touchdown. The same without travel time is told beside it.

Left out: less than 90 % of the 30 minutes or 80 % of the hour before recorded, or the instrument at its limit.

## Match
A case is compared with up to 4 controls of its part that lie within: distance 6 km; strength 2 ranks; largest rotation 8 knots; lowest-level rotation 12 knots; radar range 25 nautical miles; nearest rotation to the microphone 30 to 20 minutes before within 25 km, in the last 10 minutes within 15 km (beyond 75 km counts as 75); **wind**: median power at 0.04 to 0.12 Hz, where wind drives the pressure at the ground, within 3 dB in the last 30 minutes and 5 dB in the hour before. If fewer than 60 % of the usable cases to choose on find a control, all limits are widened by half, for both parts.

Few of these stations had a wind gauge, so the microphone's own wind noise stands for the wind. It may also hold pressure waves of the storm itself; the result without wind matching is therefore told as well.

## Count
The right storm of two, each case with the same weight; chance is 50. Range: 95 %, by drawing the 7-day blocks anew 2,000 times, for cases and controls together.
On the days to choose on, the measure with the highest figure under the full match is taken. It alone is counted on the other days, once.

- Lower end below 55: **closed**, whatever the parts say.
- Lower end 55 or more and figure 60 or more: worth going on; thunder must then be told apart first.
- Anything between: a weak signal, not worth it alone.
- If the measure reaches the bar on radar alone but not with wind matched, the answer is no.

Told beside it, without weight for the bar: without wind matching; no rotation within 20 km of the microphone at any time; only controls with hail or wind reports; EF1+, EF2+; 0 to 15, 15 to 30, 30 to 50 km; the three 10-minute pieces; the other seven measures.

**Not covered.** One microphone can't tell where a sound comes from, as an array can. Thunder is not matched. Touchdown times in SPC's list can be off by minutes. Storms with an earlier tornado nearby are left out.
