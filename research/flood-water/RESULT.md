# Flood water around the buildings: an honest no

Counted 2026-12-25 by `PLAN.md`. **NOAA's flood outlines are not good enough to put water around buildings on our map as a forecast.** The automatic ones fail both counts. The engineers' maps aren't proven either way.

## 1. Automatic outlines against the engineers' maps (129 gauges, `count1.txt`)
Ground more than 30 m on the wrong side, of 100, 99% ranges. The limits: missed at most 10 with the range up to 15, too much at most 25, at most 10 of 100 gauges that miss more than 25.

| Flood stage | Missed, all ground | Missed, mean of gauges | Gauges that miss more than 25 | Too much, all ground | Too much, mean | |
|---|---|---|---|---|---|---|
| Minor (107 gauges) | 9.8 [7 to 15] | 12.0 [8 to 16] | **16 of 100** | **50.6 [26 to 71]** | 24.9 [19 to 31] | **fails** |
| Moderate (126) | 9.2 [6 to 13] | 8.2 [6 to 11] | 9 of 100 | **30.3 [15 to 49]** | 18.6 [14 to 23] | fails by all ground, passes by gauges |
| Major (129) | 8.1 [5 to 13] | 6.8 [5 to 9] | 5 of 100 | 23.0 [12 to 37] | 15.8 [12 to 20] | passes |

`PLAN.md` didn't say which way of adding up counts, so both are here. It makes no difference for the answer: minor floods, which are the most common, fail by both.

## 2a. Against real floods (outlines from measured high-water marks, `count2a.txt`)
28 times a gauge with a map had a crest listed in one of these floods.
- **11 of 28 times the water rose higher than NOAA's highest outline. The map ends when it matters most.** On the Guadalupe in July 2025 the outlines end at 25 and 27 feet; both gauges reached 37.5. For one more there is no outline at all.
- **In the other 16, a third of the flooded ground was shown as not flooded:** missed 34 of 100 [19 to 48], mean of gauges 30 [13 to 48]. 7 of 16 gauges miss more than 25. Too much: 5 of 100 [0 to 15].
- **Is that unfair?** Partly, so it was looked at on maps afterwards (`maps.png`: dark blue the river, blue right, red missed, yellow too much). At two gauges the stretch NOAA mapped ends inside our 3 miles, with a straight edge in the middle of the water. In Monroe, Louisiana, most of the red lies away from the river, where a river map can't see it. Without these three and Hurricane Harvey: **still 24 of 100 missed [13 to 45]** at 10 gauges, 3 of them more than 25. The limit was 10.
- **Such floods come from more than one river.** In Bloomsburg 2011 (bmbp1) the side valley is red. The automatic map missed 40 of 100 there, the engineers' map 36.
- These are big floods, because USGS measures marks after big ones. And the outlines from marks are computed between the marks, not surveyed.

## Why the 3D picture would be worse than the outline
Water standing at a height against a house says: up to here. **The height wasn't tested, and the outline alone fails already.** The counts use the level that really came; the forecast's own error comes on top. And a sharp water line in 3D looks surer than NOAA's own words, "experimental" and "best approximation".

## Not tested
- **The marks themselves:** stn.wim.usgs.gov is allowed, but USGS' server gave no answer at any try (error 522, 05:29 to 05:50 UTC; at 10:59 UTC "not found", error 404). So the engineers' maps stay unproven against measured marks, and we stopped asking.
- **The engineers' maps**, 210 gauges, with depths: only two could be compared with real floods, 36 and 93 of 100 missed, much of it away from the mapped river. That is too little for a yes or a no.
- NOAA's live forecast outlines themselves. They use the same method with one more step, the forecast, so there is no reason to expect better.
- Hawaii, Alaska and the coast.

## What could be shown honestly instead
1. **The gauge in 3D, not the flood:** a post at the gauge's own place with the level now, the forecast crest and the flood stages marked on it. That is what NOAA forecasts, at the one place it is made for. No water anywhere else.
2. **The weather service's own sentences** for that level, which it writes per gauge, for example for Harrisburg at 32 feet: "Widespread flooding occurs on both banks." They are in the feed the app already uses.
3. **A link to NOAA's map** at water.noaa.gov, with its own warnings around it.
4. **A past flood, named and dated,** from the outlines made of measured marks (CC BY 4.0): "This is where the water stood in September 2011." That is history, not a forecast, and it must say so. Its own errors would have to be checked first.

**The words for any of them:** never "dry" or "safe". "Flash floods don't show on river gauges." "Follow official warnings." A Flash Flood Warning comes first.

## What would change the answer
If USGS' server ever has them again: its water marks against the engineers' maps: outline and height, by the rule in `PLAN.md`. If they pass, water in 3D could be shown at those of the 210 gauges, and only up to the highest level they were made for. The automatic outlines stay a no.

Sources: NOAA National Water Center, NOAA/NWS flood inundation maps, USGS; HighWaterFIM by Munasinghe, Baruah, Devi, Chen and Cohen (2026), zenodo.org/records/19394049, CC BY 4.0.
