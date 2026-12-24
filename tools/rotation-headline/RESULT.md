# When may a detected rotation lead the page?

## Written down before any result (2026-12-24)
**Days.** 120 free days, ten of each calendar month, drawn by a fixed start number; no compare day, no closed day, nothing of 2026. Five of each month are the first half: the rule is made there. The second half is counted once, after the rule is written down here.

**What the app does today** (`main`, 18fc8d85: `storm-eta.ts`, `opening.ts`, `storm-parse.ts`). A cell of any radar's list with rank 5 and more, or a tornado signature (TVS), leads the page of a place it reaches within 60 minutes, passing up to 10 km to the side (up to 16 km as "passes"). Not when a tornado or severe thunderstorm warning covers the place: then the warning leads. A cell without a motion never leads.

**What is counted.** One headline: such a cell, from 7.5 minutes after its scan (the usual time until the list can be read). It holds 30 minutes and moves with the cell; within 10 km of it no other one begins, so two radars seeing one storm are one headline.
- *The place:* one for each headline, drawn at random in the corridor: 0 to 60 minutes ahead, up to 10 km to either side. Places under a tornado or severe thunderstorm warning at that moment are left out, because the app leads with the warning there.
- *Came true:* within 10 km of the place, from 5 minutes before to 30 minutes after the time told: a tornado; a severe report (thunderstorm wind, hail; Storm Events); a tornado or severe thunderstorm warning in effect.
- *What a rule would lose:* each tornado of these days, at the spot and minute it begins. Would the app have told a rotation there beforehand, how long before, and was there a tornado warning by then? A rule loses it when no cell that still leads told it.

Ranges are 90%, whole days drawn again. Winter is November to March. Tropical: within 500 km of a tropical storm's or hurricane's center (NHC's best tracks).

## The rule, written down after the first half and before the second (2026-12-24)
1. **Leads the page** ("LEAD" in `rules.py`): a rotating cell that is itself inside a tornado or severe thunderstorm warning now; or has a TVS and an echo of 50 dBZ or more; or has an echo of 55 dBZ or more and a top of 30,000 ft or more.
2. **A plain line further down** ("TOLD"): any other rotating cell of 45 dBZ or more.
3. **Not told as a rotating storm:** under 45 dBZ and no warning at the storm, also with a TVS.
4. It never stands above an official warning, whatever kind. (Not counted here: a matter of order, not of chance.)

On the first half, today and with the rule: 31,141 and 6,206 headlines; something came true at 12 and 41 of 100 places. Of 165 tornadoes with a leading rotation beforehand it takes the lead from 18 (2 of EF2 and more); one of these had no warning when it began. All 18 keep the plain line. No tornado had only cells under 45 dBZ.

**The second half confirms it when all three hold:** something came true at 30 of 100 leading headlines or more; the lead is lost for at most 20 of 100 tornadoes that have it today; the plain line is lost for at most 3 of 100. Counted once, and reported whatever comes out.

## The second half: confirmed, one mark narrowly (counted once, 2026-12-24)
| Mark set before | Needed | First half | Second half |
|---|---|---|---|
| Something came true at a leading headline's place | 30 of 100 or more | 41 [35 to 46] | **38 [33 to 42]** |
| Tornadoes that have the lead today and lose it | at most 20 of 100 | 18 of 165 (11) | **24 of 129 (19)** |
| Tornadoes that lose the plain line too | at most 3 of 100 | 0 | **0** |

The price was higher in the second half: 9 of its 24 tornadoes had no warning for the spot when they began (first half: 1 of 18).

## All 120 days
Per 100 headlines, within 10 km of the place, 5 minutes before to 30 after the time told:

| | Headlines | Tornado | Severe report | Tornado warning | Any, or a severe thunderstorm warning |
|---|---|---|---|---|---|
| Today | 62,581 | 0.1 [0.1 to 0.2] | 1.0 [0.8 to 1.2] | 1.2 [0.8 to 1.5] | 11 [10 to 13] |
| Today, winter | 19,200 | 0.2 | 0.6 | 1.5 | 8 [5 to 11] |
| Today, the other months | 43,381 | 0.1 | 1.1 | 1.0 | 13 [11 to 15] |
| The rule: leads | 11,911 | 0.4 [0.3 to 0.6] | 3.9 | 4.3 | 39 [36 to 43] |
| The rule: told at all | 43,123 | 0.2 | 1.4 | 1.7 | 16 [14 to 18] |

**In one paragraph.** At 89 of 100 places where the app leads with a rotating storm, nothing comes of it: no tornado, no severe wind or hail report, no tornado or severe thunderstorm warning. The rule makes 81 of 100 of these headlines go away, and what stays comes true 39 times of 100 instead of 11. 481 tornadoes began on these days; 294 had the lead at their spot beforehand while no warning covered it. The rule takes it from 42 of them (5 of EF2 and more), and all 42 keep the plain line. 32 of the 42 had an official warning for the spot when they began, 4 got one within 4 minutes after, 6 got none. The largest of those six was an EF2 in Greenwood County, Kansas, on 2024-04-16. Under 45 dBZ without a warning at the storm, no tornado's word was lost at all, so that cut costs nothing measurable.

**The notification** picks from the same cells, also where a warning already covers the place. Something came true at 20 of 100 places (first half) and 17 (second); with "leads" for the choice, 58 and 55. "Watch for a tornado warning and be ready to take shelter" goes out for every TVS. Under 45 dBZ something came true at 3 of 100 or fewer, from 50 dBZ on at 46 to 48.

**The 42 tornadoes,** each with place, time, strength and what people would have seen instead: `tables/first-half-extra.txt` and `tables/second-half-extra.txt`.

**For the Discoveries page:** "On 120 days between 2020 and 2025 we checked almost 70,000 times what became of a storm in which the radars' computers saw strong rotation. Within half an hour and 6 miles, about 1 in 5 came with severe wind or hail, a tornado or an official warning. About 1 in 200 came with a tornado." (Followed at the storm itself, also under warnings: 22 of 100 [19 to 25], and 0.5 [0.3 to 0.6]. The same storm can count again after 30 minutes, so these are checks, not storms.)

**What this doesn't say**
- Hurricanes: 629 headlines near tropical storms, no tornado at their places. Six tornadoes began near such storms, and today's app led with none of them either.
- A severe report needs someone who saw it, so empty land and night count as "nothing" too often. The echo is the radar's highest value, and far from a radar the top is rough.
- "At the storm" takes the cell's place 7.5 minutes after its scan, moved on. The app has to do the same.
- An "official warning" is not proof of weather: 39 of 100 is mostly warnings.
