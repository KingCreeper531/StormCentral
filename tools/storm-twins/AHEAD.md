# Does the air a storm runs into say whether it makes a tornado?

**Ended at its first gate, December 28, 2026: too few pairs. Nothing about the air was ever worked out, so nothing here says whether the idea is right or wrong.** The 309 closed days set aside for it went back unread. How it ended: at the end of this page.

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
- [x] Days, from the keeper: build on `teach` (663 days, October 14, 2020 to 2022). Closed part: 309 days from August 2014 on, set aside for this question, shut. Those before August 23, 2016 would be left out (HRRR 1).
- [ ] Error of the path at 45 minutes; the usual upload time of HRRR in those years.
- [ ] SD of the rotation, pairs per day, spread by spells, number of pairs needed.
- [ ] Fresh reader.

## First gate: enough pairs? (written December 28, 2026, before any was counted)
**What has to be visible.** The draft above asked for a true 57 of 100, which takes about 600 independent pairs. The keeper expects that to be out of reach, and so do we. The least that would be worth it is a **true 60 of 100**:
the storm with the more dangerous air ahead is the right one 3 times of 5. Seeing that in 8 of 10 cases, with the whole 99% range above 50, takes **292 independent pairs** ((2.576 + 0.842)² × 0.25 / 0.10²). Less than 60 in one pair wouldn't help
a forecast much, so there's no second, softer number. That's our own choice, not a measured one.

**What is counted,** on `teach` only, from storm lists and tornado records, nothing about the air:
1. First tornadoes of a storm (none within 25 km of its way in the 2 hours before). The storm is a cell of 40 dBZ or more on the list of a radar 25 to 120 km away at t, 20 minutes before, and is found on its own way back 20 minutes earlier; its motion is 5 m/s or more.
2. Of those: with at least one partner at t, same rules, 40 to 400 km away, alive at t + 30, no tornado within 25 km of its way from 60 minutes before t to 60 after.
3. The same for storms with rotation on the lists (rank 3 or more, or a TVS, in the 30 minutes before t) on both sides. This is the count that matters, as the question is about storms that rotate alike. Line 2 is only the outer limit.

**How it's carried over:** tornado storms with a partner per tornado on `teach`, times the 1,679 tornadoes of the 309 days. That's **too high on purpose**: those before August 23, 2016 are still in, nothing is taken off for unlike rotation, unlike air,
missing model runs, false rotation (it stopped both tries before) or for storms of one spell being alike. Each tornado storm counts as one, however many partners it has.

**Verdict:** if line 3 gives fewer than 292, the question ends here and the 309 days stay shut. If it gives more, the losses are counted next (rotation measured from the scans, then the air on the sides), with the same 292.

### The count (December 28, 2026, `ahead_count.py`, `ahead-count.txt`)
On the 254 `teach` days whose lists we have, with 2,021 tornadoes (32 tornado days with 56 tornadoes have no lists here):

| | |
|---|---|
| No storm on the lists that was there 20 minutes earlier | 822 |
| A tornado near its way in the 2 hours before | 597 |
| **Tornado storms** | **602** |
| with a partner, rotating or not | 597, on 196 days |
| both rotate on the lists | **487**, on 170 days, at most 21 on one day |

Carried over to 1,679 tornadoes: **about 405, more than 292.** So this gate doesn't end it by its own rule, and the losses are counted next. It's a limit from above, not a promise: with the losses named beforehand it may still fall short.
Two things were made more generous while writing the program, before its first run: a second radar nearer than 25 km doesn't throw a storm out, and a cell without a motion of its own gets the middle one of its list.

### The end
The question starts with August 23, 2016, when the model's second version came (written in the draft before the count). The keeper of the days gave one number, the sum of tornadoes on the 216 closed days from then on: **1,183.**
That makes at most 487 / 2,021 × 1,183 = **285 pairs, where 292 are needed.** So it ends here, by the limit written before either number was known.

- It's close, but 285 is a limit from above: unlike rotation, unlike air, false rotation and storms of one spell would still come off.
- The two sides were counted from different records (ours joins pieces of a tornado over county lines). With the Storm Prediction Center's record on both sides it's 268 (the keeper's count).
- **What stays:** 20 minutes before their tornado, 822 of 2,021 tornadoes (41 of 100) had no storm on the radars' lists that had been there 20 minutes earlier too. Whoever starts from those lists can't say anything about them.
- **How much data it would take, so that nobody starts it again by mistake:** at least 1,212 tornadoes on days nobody has opened, with the model's second version or newer, and that only if not one pair is lost. If half of the pairs fall away for unlike
  rotation, unlike air or false rotation (a guess, never counted), about 2,400. The country has roughly 1,200 to 1,400 tornadoes in a year, so that's one unopened year at the very least and more likely two. To see a true 57 of 100 instead of 60 it takes twice that.
  Before any start: count the losses on open days first.
