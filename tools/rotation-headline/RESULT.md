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
