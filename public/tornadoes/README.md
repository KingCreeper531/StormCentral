Not for building or testing forecasts: these outcomes are closed to them.

Every tornado of NOAA's Storm Events, for the pages of past tornadoes only. Made by scripts/past-tornadoes, not by hand.
Storms since 2026-12-24 are left out.

No home is singled out, and nothing here may be changed so that one is (withoutHome in src/lib/past-tornadoes/format.ts,
checked over all files by past-tornadoes.test.ts):
- Ratings are counted by block of 200 m and by stretch of about 1 km, only where there are at least three.
- Blocks are only here where at least five touch.
- Where people were hurt or died, a stretch only has a rating when the one before or after has one too, and only when at
  least three are left.
- Where somebody died and the path is up to a mile long, there is no path and no rating, and the place is rounded to about 1 km.
- No comments, photos, names or addresses.
In 3D the map colors no houses on a block or stretch with fewer than ten, and where people were hurt or died on no
stretch with fewer than thirty.
