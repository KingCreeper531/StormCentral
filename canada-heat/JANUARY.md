# Canada, the narrower form: the rule for January 2027

Written on December 29, 2026, 06:40 UTC, before January began. It was read off the count against the RRFS (`RULES.md`, at the end), so it has to be shown on hours it wasn't found on.

**The narrower form (N):** the page's temperature is moved as in `RULES.md` (C, the same shares for the hours after), but only where the forecast is under 0 °C, or the airport is under 10 km away. Everywhere else it stays F.
**Hours:** 200 by lot (seed 37) from January 1, 03 UTC, to January 31, 16 UTC, 2027, looked at 10, 30 and 50 minutes after. Loaded in one go in February, when Environment Canada's temperatures of January are there. RRFS and Blend two hours old, places, truth, height, "wet or up to six hours after" as in `RULES.md`.
A place needs 134 of the 200 hours.

**It is built when all of this holds** (95 % ranges, 1,000 draws of whole days):
1. Over the looks that it moves: less error than F by at least 0.1 °C, the whole range above 0.
2. Each of the two parts for itself (under 0 °C with an airport 10 to 20 km away; under 10 km away): less error in the mean, and no loss (the whole range on the wrong side and at least 0.05 °C). A part that fails is left out, and the rest has to pass 1 by itself.
3. East and West of 90° W: no loss. Without any one place the mean is still a gain.
4. An hour after is moved only if its error is smaller with it, the whole range above 0.

If it doesn't pass, it ends there: no third form from the same idea. The line beside freezing rain stays in any case. It holds for November to March only; for April to October there is nothing with the RRFS yet.
