# Flood water on our map: can it be shown honestly?

Written 2026-12-25 and pushed at 05:27 UTC, before anything was counted. (The two clock times in this file were typed wrong at first, some minutes too late; these are the times of the pushes.) Seen before this: the lists of NOAA's services, and one gauge (Harrisburg, HARP1) to learn the format. Nothing is built, nothing goes into the app.

**The question:** may our 3D map show water standing at the height a river forecast expects, with the buildings in it? A wrong water line can send somebody the wrong way. The worse mistake is dry ground on the map where water comes.

## What there is
| | Covers | How it was made |
|---|---|---|
| **Automatic outlines**, maps.water.noaa.gov, `static_stage_based_catfim`, version 6.2 | 2,570 of 6,152 gauges, 5 miles up and down the river, one outline for each foot from "action" to 5 feet above "major" | Computer: height above the nearest stream, for the whole country. "Experimental", "best approximation" by NOAA's own words |
| **Forecast outlines**, same server, `rfc_based_5day_max_inundation_extent` | An area with 30 of 100 (its text; elsewhere 60) people, downstream of forecast gauges at "action" and higher | The same method, fed with the official river forecast. Updated about every 15 minutes |
| **Engineers' maps**, mapservices.weather.noaa.gov, `NWS_FIM` | 210 gauges | A hydraulic model for that one stretch of river, with a depth picture for each foot. "Should not be used for navigation or permitting" |
| **River gauges**, api.water.noaa.gov | Already in the app | Level now, forecast, flood stages, the height of the gauge's zero |
| **Heights of the ground**, USGS 3DEP | The 48 states | Airborne laser, bare ground |

**None of them knows** flash floods, small streams, rain that can't drain, broken levees, ice or debris, nor what was built since.

## The two counts
**1. Automatic against engineers' (possible now).** 135 gauges have both. For each: the engineers' depth picture for the height of the flood stages "minor", "moderate" and "major", against the automatic outline for the same stage. Only inside the engineers' study boundary. On a grid of 5 m. *(Added at the first run: where the boundary is only a line across the river at each end, ground counts if its nearest river water is more than 100 m from such an end.)*
- *Land* is what the engineers' map shows wet at that stage and not yet at its lowest picture (that is mostly the river itself).
- **Missed:** land the engineers show wet and that lies more than 30 m outside the automatic outline.
- **Too much:** ground in the automatic outline, more than 30 m outside the engineers' water, compared with all of its ground outside the river.
- If the pictures nearest in height differ by more than half a foot, the gauge is left out for that stage and counted as left out.
- The engineers' maps aren't the truth either. That is what count 2 is for.

**2. Both against water marks people measured (needs stn.wim.usgs.gov, asked for).** After floods, USGS measures how high the water stood, by mud lines and seeds on walls. River floods only, marks rated at least fair, within 5 miles of a gauge whose highest level in that flood is known. The map for that level, rounded up to the next foot, as a careful app would.
- **Missed:** marks where the water stood at least 1 foot above the ground, more than 30 m outside the outline. Near (up to 1 mile from the gauge) and far apart.
- **Height:** the water's height by the map minus the mark's.

**2a. Both against outlines drawn from such marks** *(added at 05:48 UTC, before any overlap was looked at, because stn.wim.usgs.gov is allowed now but USGS' server gives no answer).* HighWaterFIM (Munasinghe and others 2026, zenodo.org/records/19394049, CC BY 4.0): 56 outlines of 18 floods, 2010 to 2025, made from filtered high-water marks and the ground's height, 10 m cells. Marks alone only show where water was; these outlines also show where it wasn't, so both mistakes can be counted.
- Every gauge with an automatic outline that lies in one of the 56. Its highest level in that flood is from the gauge's own list of crests at NOAA, with a date inside the flood. No crest listed: left out and counted as left out.
- **A crest between two whole feet: the higher outline,** the careful one. Above the highest outline there is (5 feet above "major"): left out, because then the map has no answer, and counted as that. Below the lowest: left out.
- Only within 3 miles of the gauge (the outlines reach 5 miles along the river) and at most 1 km from the automatic outline, so that other rivers don't count.
- *Land:* all ground but the automatic outline for "action", which is mostly the river. Missed and too much as in count 1, also more than 30 m away. The same for the engineers' picture where there is one, on the same ground.
- The limits below are the same. With so few gauges the ranges will be wide: a source passes only if the whole range fits. The height in 3D can't be tested with it, only with the marks themselves.
- These outlines aren't the truth either: between the marks they are computed, from the same ground heights the automatic ones use. So they flatter the automatic outline, if anything.

## When it may be shown, fixed now
**An outline** (each source by itself):
- missed at most 10 of 100, and the upper end of the 99% range (gauges drawn again) at most 15;
- at most 1 of 10 gauges miss more than 25 of 100;
- too much at most 25 of 100;
- in both counts. If count 2 can't be made, the most that can come out is "maybe".

**Water at a height, in 3D,** needs more: the outline passes, and the height is off by at most 1 foot in the middle and at most 2 feet for 9 of 10 marks. Two feet is the difference between a wet doorstep and a wet living room. If only the outline passes: only the outline, flat on the ground.

**The river forecast's own error comes on top.** Both counts use the level that really came, so they are the best case. This is said in the result.

**The words, whatever comes out:** never "dry" or "safe" outside the line, only "not in NOAA's forecast flood area". Always the source, the time it was made and "Follow official warnings". Flash floods aren't in river maps; a Flash Flood Warning comes first.
