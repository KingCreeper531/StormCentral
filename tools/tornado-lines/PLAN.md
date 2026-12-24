# Lines of storms seen the way forecasters see them: the plan

An experiment, not a warning. Bound by `../tornado-proof/RULES.md` and `GAIN.md` (branch `tornado-look-test`). Written before any number about a line was put beside a tornado.

## The question
At places of path 2 (`../tornado-early`) that lie at the front of a line of storms: does the line itself say anything about a tornado in the next 30 minutes that path 2's chance doesn't say already?

## Where the idea comes from
The "three ingredients" for small whirls in lines, which National Weather Service forecasters use: (A) cold outflow and low-level wind shear nearly in balance, or the shear slightly ahead; (B) 0-3 km shear of 30 knots and more across the line; (C) a surge or bow, from a jet of air behind or stronger outflow.
- **Read here:** the National Weather Service sheet "Three Ingredients Method for Mesovortex Genesis, Intensification, and Tornadogenesis in a QLCS" (weather.gov/media/crp/Mesovortex.pdf).
- **Named after them, not read in full:** Schaumann and Przybylinski (2012, conference paper, the method); Gibbs (2021, Journal of Operational Meteorology), who tested it and found some skill at short notice, most for clear lines. The training host training.weather.gov is refused by this machine's network.
- **Balance** as in Rotunno, Klemp and Weisman (1988), from memory: the speed of the cold air against the change of wind with height across the line.

## Places on a line
- Rain of 40 dBZ and more in one piece (gaps up to about 10 km closed), at least 100 km long, its length squared at least 5 times its area; the place at most 10 km from it.
- Its front is the side it moves to. If the piece moves mostly along itself (less than 2 m/s across), the front isn't clear and the place is left out.
- The place lies between 10 km ahead of the front edge and 25 km behind it.
- Path 2's chance is 0.01 or more.

These limits were set by looking at nine pictures of four days, without any tornado.

## The nine numbers
All from files uploaded at least 30 s before the row's time: the newest radar picture, the one 16 minutes before it, and HRRR's 2-hour forecast 40 km ahead of the front edge. The front edge is the foremost 40 dBZ for every 2 km along the line.

| Number | Expected |
|---|---|
| 1. shear from 10 m to 3 km across the front edge, where it faces at the place | more |
| 2. the same along the edge, whatever its sign | less |
| 3. shear from the ground to 1 km across the edge | more |
| 4. out of balance: the front's speed against the ground wind ahead, minus number 1, whatever its sign | less |
| 5. bulge: how far the edge is ahead of the straight line between its neighbours 20 to 45 km to both sides | more |
| 6. how much faster than those neighbours in 16 minutes, which is also how much the bend has grown | more |
| 7. rain 5 to 20 km behind the edge against the same strip 15 to 40 km to both sides (a notch is less) | less |
| 8. distance to the nearest end of the line (logarithm) | open |
| 9. how many of the three ingredients: number 1 at 30 knots and more; number 4 at most 5 m/s; bulge of 5 km and more or 3 m/s faster | more |

**Not measured:** the place of a crossing boundary, the jet behind the line itself (only its traces, 5 to 7), the cold air's real strength (only the front's speed). HRRR's lines aren't where the real ones are, so the wind 40 km ahead can already be disturbed by the model's own storms.

## The gate
As in `tools/tornado-sky/PLAN.md` (branch `tornado-sky`). Truth: a tornado that begins in the next 30 minutes within 10 km of the moving place; places whose tornado had already begun are left out. Each number as ranks on a bell curve. Measured: the odds ratio for one standard deviation more, with path 2's chance accounted for as a smooth curve; ranges from 1,000 draws of 5-day blocks.

**Stands out** means all of these: clear of 1 after Holm's correction over the nine (95%); an odds ratio of at least 1.15 or at most 0.87; the same direction in both halves of the days (halves drawn with start number 1). One that stands out against the direction expected is reported but opens nothing. If none passes, this ends here, and no idea is counted.

## Days (agreed with the proof keeper, 2026-12-24 21:45 UTC)
- **Gate:** path 2's open days of version 2 of its table, held-out chances only, without the 71 days of `tornado-missed` (`not-these.txt`): about 98. The exact list, the seeds and the smallest effect that can be seen are pushed before a tornado is read. 49 of them also belong to path 2's try 2, so nothing is said here about how good its chance is on them.
- **Already used to try the measuring code, without any tornado:** 2022-03-10, 2023-02-27, 2023-07-11, 2024-05-27.
- **Count, only if the gate passes:** once, on the 119 days of `../tornado-early/to-read/first.txt`, after path 2 has counted its try 2. Only the columns that passed. Right marks at 2.7 a day, path 2's trees with and without them, the usual folds 3 days clear, the 99% range from 10,000 draws of 5-day blocks, and above zero without the three biggest days as well.

## What can be reached at all
By the keeper's count about a third of path 2's marks at 2.7 a day lie in a line at least 100 km long (38 of 119 on 44 days, `../tornado-proof/WIDER.md`). In an earlier test of this kind the 99% range was about 10 of 100 right marks to each side (`tornado-far`: 95 right marks to 92, -6 to 15). If all of a gain comes from lines, their right marks would have to rise by very roughly a third to show. So a number can pass the gate and still not show in the count. Then it is a lead, not a gain.
