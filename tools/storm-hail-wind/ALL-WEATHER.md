# "All weather": what would come next

Written 2026-12-24. "Seen" means: files listed or counted here on free days of 2021, 2022, 2024 and 2025. Everything marked **guess** is one.

## What hail and wind taught
- **NOAA's newest numbers are hard to beat.** Eight ideas for hail and wind: for hail none passed, for wind small gains (about 5 right marks of 100 more), partly by including NOAA's own number.
- **What helped was information NOAA doesn't use** (the wind the radar measures) and joining models learned from different storms. Learning again from the same numbers only reached a tie.
- **The witness is the limit.** So the best next danger is one that an instrument measures everywhere.

## Danger by danger

| | Free data | Truth | To beat | Chance of a gain |
|---|---|---|---|---|
| **Lightning** | MRMS grids of cloud-to-ground strokes every few minutes (seen in all four years); flash rate per storm in ProbSevere; HRRR's lightning field (seen in one file) | **The strokes themselves: measured, day and night, no witness.** Storm Events is useless here: 789 entries on 1,160 days, mostly damage | NOAA's grids of the chance in the next 30 minutes (seen: 716 to 720 files a day in 2022, 2024 and 2025; none on the day of 2021) and 60 minutes (folder seen) | **The best first step.** Millions of measured examples, a clear opponent, small files (15 to 23 MB a day) |
| **Flash flood** | MRMS rain, radar only every 2 minutes and with gauges every hour; how rain compares with what the ground can take (FLASH, every 2 minutes) and modelled stream flow (every 10 minutes); all seen in all four years | Storm Events: 14,412 flash floods on 1,160 days, each with a place. The same witness problem, and the time is often that of the call (**guess**) | FLASH's own fields over a limit; warnings only to compare, never as an input | Middling. The rain is measured well, the ground isn't known, reports are uneven |
| **Snow and ice** | HRRR: snow, freezing rain, ice pellets, snow depth (seen in one file); MRMS kind of precipitation every 2 minutes (seen) | Storm Events has it **by zone, without a place** (10,090 winter storms, 7,172 heavy snow, 747 ice storms): fine for "this county today", useless for a minute and a point. Measured snow depth and airport reports would be needed; not looked at here | HRRR itself, and NOAA's blend of models (NBM, not looked at) | A different job: hours and areas instead of storms and minutes. Correcting HRRR at measured places is the usual way. Ice is rare: few cases |
| **Wind, again** | As here, and the measured radar wind | Reports; better: gusts measured at airports (not looked at) | ProbWind | The lead of ideas 6 to 8. As an **area** around and ahead of the storm, not a mark on it: 29 of 100 wind reports lie more than 5 km from any storm, 47 of 100 of those at 5 to 15 km beside it and 43 ahead |

## One model with several answers, or one for each?
**Not tested here; what follows is reasoning.**
- **For:** hail, wind, tornado and lightning come from the same storms and the same pictures. One network would look once and answer several times, which saves computing. Rare dangers could borrow from frequent ones: hail of 2 inches has 3,000 reports on the free days, wind 60,000.
- **Against:** the dangers have different truths and different holes. Reports teach who reports; mixed with measured lightning, that could spread or be softened, nobody knows which. Snow and floods live on hours and areas and don't fit in.
- **Trees can't share.** With trees, one model for each danger is right, and it was cheap here.
- **My advice (guess):** separate models first, for lightning and wind. Then one try of a shared network for the storm dangers (tornado, hail, wind, lightning) against the separate ones, on the same days. Never snow and floods in the same model.

## What a small machine can do
**Measured here, 4 processor cores, 16 GB, no graphics card:**
- Reading ProbSevere: about 8 seconds a day of weather, so 413 days in an hour.
- Three models of idea 4, 2.7 million rows with 121 columns: about 8 minutes.
- Radar velocity for 147 days: about an hour, most of it reading files.

**So** everything with trees (lightning by storm, wind, floods from rain fields) fits on a computer without a graphics card. What takes time is fetching, not learning.

**RTX 3060 Ti with 8 GB (guesses, nothing was run on one):**
- Small networks on pictures around a storm or a place, as in the tornado path, should be easy: that one was learned without a graphics card.
- A picture-to-picture network of moderate size for the next hour of lightning or rain, learned on cut-out squares of a few hundred points, should fit in 8 GB with small batches, and take hours to a few days.
- A weather model for the whole country, or one that starts from raw radar of all stations, doesn't fit. The data alone would be too much: one MRMS rain field takes about 500 MB a day.

## The order I would take
1. **Lightning, next 30 and 60 minutes,** against NOAA's own grids. Measured truth, one day to a first honest answer (**guess**).
2. **Wind as an area,** with the measured radar wind, on spring days nobody has used.
3. **Flash flood,** by the same rules as here: first what FLASH alone does, then whether anything adds to it.
4. **Snow and ice** as a separate project, by county and hour.
5. **Hail:** show NOAA's ProbHail. Where people live it comes true fairly well (said 45, came 38 of 100), and nothing tried here was better.
