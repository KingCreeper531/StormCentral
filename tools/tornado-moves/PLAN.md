# How a storm moves and whom it meets: the plan

An experiment, not a warning. Bound by `../tornado-proof/RULES.md` and `GAIN.md` (branch `tornado-look-test`). Written before any of these numbers was put beside a tornado.

**The question:** at storms with nearly the same chance of "net-line", do these numbers say anything about a tornado still to come in the next 30 minutes?

**Not all of it is new.** Path 1's first step already has a simple form of the motion, from the middles of ProbSevere's outlines (`offmean_right`, `offmean_speed`, `turned`, `slowed`) and of the neighbours (`near40`, `near100`, `c_near40`). So "net-line" knows some of it. The gate asks what is left.

## Where it comes from
**This machine's network refuses the hosts of the papers** (repository.library.noaa.gov, par.nsf.gov, the Storm Prediction Center's). None was read in full; all numbers here are from search summaries.
- **Motion:** "Scan-by-Scan Storm-Motion Deviations for Concurrent Tornadic and Nontornadic Supercells" (Weather and Forecasting, 2022; 171 cases): tornado storms were 1.9 to 2.0 m/s further off the foretold motion than neighbours without, larger in about 80 of 100 cases, and growing before the tornado in 62 to 70 of 100.
- **Mergers, for:** Lee, Jewett and Wilhelmson (2006), one outbreak: 54 of 100 tornadoes within 15 minutes of a merger. Rogers and Weiss (2008): 63 of 91 reports on ten days.
- **Mergers, weaker or against:** Rogers (2012), 669 strong tornadoes: 27 of 100. Flournoy and others (2022), 342 supercells: about half had a merger; weak rotation tended to grow afterwards, strong rotation to weaken. A later comment on it (authors not seen in the summary) found the same changes at random times without a merger. Lyza and Flournoy (2023): the longest tornadoes of April 27, 2011 had fewer mergers.
- **Place:** Beveridge, Houser and Marzola (2018): the southernmost storm of a line was not clearly the one with more tornadoes. Atkins and others (1999, named in another paper): more tornadoes along old outflow boundaries.

## The eight numbers
From the radars' storm lists (known 7.5 minutes after their minute) and NOAA's national radar pictures every 6 minutes (known from their upload), 30 seconds before the row's time. `measure.py`.

| Number | Expected |
|---|---|
| 1. `right`: how far the storm moves to the right of the ordinary storms' motion, m/s | more |
| 2. `along`: how much faster it is in their direction, m/s | less |
| 3. `right_more`: `right` of the last 20 minutes minus the 40 before | more |
| 4. `met`: another cell became one with it in the pictures of the last half hour (yes or no) | yes |
| 5. `meets`: another cell comes within 4 km in the next 18 minutes if both move on (yes or no) | yes |
| 6. `crowd`: share of the ground 15 to 60 km around with 40 dBZ and more | less |
| 7. `inflow`: share with 30 dBZ and more 12 to 50 km out, from straight ahead to 120 degrees right | less |
| 8. `end`: strong echo to its right minus to its left, up to 100 km, -1 to 1 (at a south end: below 0) | less |

- **Ordinary storms:** listed cells of 40 dBZ and more, rotation rank below 3, no TVS, 10 to 150 km away, in the last 15 minutes; the middle of their motions, from five on.
- **The storm's own motion:** the mean of the list's motion and a straight line through its places of the last half hour, **only while the cell keeps its number.** Checked on 14 days without any tornado: in 25 of 100 half hours the number changes. The line is then 6.7 m/s and more off the list's motion instead of 1.6, and the list's motion itself jumps by 6.3 instead of 1.1. Such rows have no number 1 to 3.
- **A cell** in the pictures: 40 dBZ and more in one piece, 32 km2 and more, 50 dBZ somewhere. **A merger:** two pictures with another cell of its own that comes nearer and lies at most 15 km from the storm's place, then one with most of it inside the storm's cell, and not apart again in the next one, if there is one yet.
- A first version (45 dBZ, without the limits on distance and core) was thrown away after eight series of pictures: most of its "mergers" were parts of one rain line touching. No tornado was looked at.
- **Only described, if number 4 passes:** size, side and time of the merger.
- **Not measured:** a thin line of weak echo (outflow). The cleaned pictures don't show it; the raw ones are 5 to 7 MB each, three to five times as much, and would need a detector of their own. Long lines of storms belong to `tornado-lines`.

## The gate (140 days of `storms/chosen-140.txt`, agreed with the keeper)
- One row for each storm and 10 minutes with a "net-line" chance of 0.01 or more.
- **Truth:** a tornado that touches down in the next 30 minutes within 10 km of the moving place, put where a listed storm's tornado usually is (`at_tornado`). Rows with a tornado near that had already begun are left out.
- Numbers 1 to 3 and 6 to 8 as ranks on a bell curve; 4 and 5 as yes or no. Measured: the odds ratio (for one standard deviation, or yes against no) with the "net-line" chance as a smooth curve (`gate.py`). Ranges: 1,000 draws of 5-day blocks.
- **Stands out:** clear of 1 after Holm's correction over the eight (95%); at least 1.15 or at most 0.87 for a standard deviation, at least 1.5 or at most 0.67 for yes or no; the expected direction; the same direction in both halves of the days (drawn by block, start number 1) and without the three days with the most such tornadoes. One against the expected direction is reported and opens nothing.
- **If none stands out, this ends here.**

## The count, only then
Agreed with the keeper: one named version, once, on the 280 other days of `newer-days.txt`, with `gain.py`. Path 1's own inputs of "net-line" plus the numbers that passed, second step learned anew in the usual folds on the 420 days, 3 days clear. **The one number:** right marks at 2.7 a day minus those of "net-line", both at the better place; the 99.5% range (10,000 draws) above zero, and above zero without the three biggest days.
