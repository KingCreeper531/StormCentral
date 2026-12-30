# Path 2's chances on 21 days, for the brake of version 3's package only

Handed over 2026-12-30, asked for by path 1 (`version-3/PACKAGE.md` on `tornado-ai-2`, `VERSION-3.md` point 8 on `tornado-look-test`). No outcome was looked at for it, and none is in it. Nothing may be learned from these days.

- `places.parquet`: 11,723 places with a chance of 0.01 or more. `day` (12 to 12 UTC), `time` (when it could be known, seconds since 1970 UTC, as in version 4), `track` (unique within a day), `lat`, `lon` (moved on to `time`), `east`, `north` (m/s), `blend` (the chance).
- `days.txt`: all 21 days. 2 of them have no place of 0.01 or more; they count too.
- SHA-256: `places.parquet` 81dc53fb12436cc5adf10c8110301fc4fea39c59a449b5dd8effe4d074860156
- SHA-256: `days.txt` 7bf680bfe73c8f4bcb87aa5cb50276614dda39d78363790c0f4864cccdc7aaef

**Made by** version 4's kept models, each day by its own fold's models (`score.py` on `tornado-early`). Version 4 learned from none of these days. On three days it learned from in other folds the same models give version 4's chances again (farthest apart 4e-13). The tables behind it were made anew without the truth.

**Not wholly fresh:** 18 of these days were in version 1 of this path's table and all 21 in version 2, with their truth, and settings of this path were chosen then. Versions 3 and 4 don't have them.

**Late grids:** on 2024-07-01 and 2025-06-09 about half of the scans came late in bunches. Then only the newest counts, as always in version 4.
