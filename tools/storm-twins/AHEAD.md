# Does the air a storm runs into say whether it makes a tornado?

**Draft, December 28, 2026. No day has been read for it and nothing counted.** It becomes the rule when the open points at the end are filled from build days, a fresh reader has read it and the keeper of the days has given days.

**The question.** Two storms of the same day rotate alike and stand in like air. Is the low-level shear stronger where the one that makes a tornado is going, in the next 30 to 60 minutes?

## What is known
| Source | What it says | Read |
|---|---|---|
| Wade, Coniglio, Ziegler 2018 (MWR, 28 pairs of balloons near and far from 19 supercells) | Helicity 0 to 1 km is **alike far from** tornadic and quiet supercells, and grows much toward the tornadic ones. Part of the shear beside a storm is the storm's own work | abstract, data and pairs |
| Coffer and others 2025 (WAF, arXiv 2503.15466; supercells of August 2016 to 2023 with HRRR) | Helicity and storm-relative wind are higher for tornadic supercells, taken **at the event's hour, on the inflow side within 40 km**. Not asked: the air on the way, or pairs of one day. They left out HRRR's first version (before August 23, 2016) as poor near storms | methods and discussion |
| Klees and others 2016 (two supercells of June 10, 2010) | The tornadic one had slightly more helicity, and it grew with time | search excerpt only |
| Coniglio and Parker 2020 (balloons of three decades) | Helicity tells tornadic from quiet; no clear growth before the tornado | search excerpt only |
| Mansfield and Davenport 2018 (thesis, 37 supercells of VORTEX2) | Change with time compared; result not seen | search excerpt only, the page is refused here |

We found no study that compares many storms of one day by the air ahead on their measured path. That's no proof that there is none. So the question stays open enough to ask, and it's asked **with what was known at the time.**

**What that changes.** "Ahead minus here", as first proposed, would be wrong: beside a tornado storm "here" may hold the storm's own shear, and the difference would go the wrong way. So the air ahead is
compared with the air **as far away on the other sides.**

## The one number
- **Moment t:** 20 minutes before the first tornado of a storm (its report or the first debris, whichever is earlier). Partners at the same t.
- **Path:** the storm's motion over the last 30 minutes, up to t, from the radar lists. Never from where the tornado was. Slower than 5 m/s or shorter than 20 minutes on the list: left out, both groups alike.
- **Model:** NOAA's HRRR, the newest run begun at least 75 minutes before t (its usual upload; the same for both storms), at the hour nearest to t + 45 minutes. Its helicity 0 to 1 km above ground.
- **AHEAD:** the middle value in a circle of 20 km radius around the place where the storm would be at t + 45 minutes, but at least 40 km from where it is at t.
- **AROUND:** the middle value of three such circles at the same distance from the storm, 90 degrees to the left, 90 to the right, and behind.
- **The number: AHEAD minus AROUND.** Missing in one storm: the pair is out.

## Pairs
- Tornado storm: on the storm lists for 20 minutes or more, 25 to 120 km from a radar at t, no tornado or debris before t.
- Partners, up to 3: same day, same t, same model run, 40 to 400 km away, no tornado and no debris from 60 minutes before t to 60 after, still on the list at t + 30.
- **Alike:** rotation in the lowest scan (mean of the last 4) within 0.5 SD, distance from the radar within 40 km, AROUND within a quarter of the larger one. Chosen before the number is calculated, by a program that doesn't print it.
- A storm is in one side only. Several pairs of one tornado share a weight of 1.

## It passes only if all of this holds
1. The tornado storm has the higher number in **at least 55 of 100** pairs, and the whole **99% range is above 50.** Ranges by drawing whole weather spells (days in a row), 10,000 times.
2. Above 50 in the middle without the three days with the most pairs too.
3. **At least 3 points above two controls:**
   - *the wrong way:* the same number with the path turned by 180 degrees;
   - *false tornadoes:* quiet storms whose rotation first reaches the middle value of tornado storms at that moment, against quiet partners. If they show it as much, it announces rotation, not tornadoes.
4. **Not the model's own storm:** the middle stays above 50 without circles in which the model has rain of 40 dBZ or more.

A no closes it, also for other layers, times or distances. Shown beside it, never as the result: by model version (2 from August 23, 2016, 3 from July 12, 2018), EF2 and stronger, 0 to 500 m and 0 to 3 km,
the helicity for the measured motion.

## Stops before anything closed is opened
- **Hidden pictures:** 100 storms of build days, two viewers, false rotation at most 10 points apart. The first two tries at storm twins failed here. This time the sign doesn't come from the radar, but the match does.
- **Number of pairs:** to see a true 57 of 100 in 8 of 10 cases takes about 600 independent pairs. How many that is with several pairs a day is worked out from the build days, by spells. If the closed part can't give them, it isn't opened.
- **Dealt-out numbers:** the number of another storm of another day in the same season and hour, 1,000 times: at most 1 of 100 rounds may pass points 1 and 2.

## Weak spots known beforehand
- The model often has storms and boundaries in the wrong place, more so 2 to 3 hours into a run. A no can mean that the model doesn't see it, not that it isn't so.
- Tornadoes nobody saw make some partners wrong; that pulls the result toward 50.
- Storm lists change a storm's number and jump; paths over 30 minutes are rough, about 10 km at 45 minutes (to be measured on build days).
- Most storms that make tornadoes have no steady rotation near the ground half an hour before (381 of 468 in our count). Here it's 20 minutes, and weak rotation is let in if both have it.

## Open, to be filled before it's a rule
- [ ] Days: build days and one closed part, from the keeper. From August 23, 2016 on.
- [ ] Error of the path at 45 minutes; the usual upload time of HRRR in those years.
- [ ] SD of the rotation, pairs per day, spread by spells, number of pairs needed.
- [ ] Fresh reader.
