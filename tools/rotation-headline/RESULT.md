# When may a detected rotation lead the page?

## Written down before any result (2026-12-24)
**Days.** 120 free days, ten of each calendar month, drawn by a fixed start number; no compare day, no closed day, nothing of 2026. Five of each month are the first half: the rule is made there. The second half is counted once, after the rule is written down here.

**What the app does today** (`main`, 18fc8d85: `storm-eta.ts`, `opening.ts`, `storm-parse.ts`). A cell of any radar's list with rank 5 and more, or a tornado signature (TVS), leads the page of a place it reaches within 60 minutes, passing up to 10 km to the side (up to 16 km as "passes"). Not when a tornado or severe thunderstorm warning covers the place: then the warning leads. A cell without a motion never leads.

**What is counted.** One headline: such a cell, from 7.5 minutes after its scan (the usual time until the list can be read). It holds 30 minutes and moves with the cell; within 10 km of it no other one begins, so two radars seeing one storm are one headline.
- *The place:* one for each headline, drawn at random in the corridor: 0 to 60 minutes ahead, up to 10 km to either side. Places under a tornado or severe thunderstorm warning at that moment are left out, because the app leads with the warning there.
- *Came true:* within 10 km of the place, from 5 minutes before to 30 minutes after the time told: a tornado; a severe report (thunderstorm wind, hail; Storm Events); a tornado or severe thunderstorm warning in effect.
- *What a rule would lose:* each tornado of these days, at the spot and minute it begins. Would the app have told a rotation there beforehand, how long before, and was there a tornado warning by then? A rule loses it when no cell that still leads told it.

Ranges are 90%, whole days drawn again. Winter is November to March. Tropical: within 500 km of a tropical storm's or hurricane's center (NHC's best tracks).
