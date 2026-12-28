# Path 2's chances on 188 days, for version 2 of the join only

Checked and handed over 2026-12-28 09:16 UTC. Rules: `VERSION-2.md` in `tools/tornado-proof` on `tornado-look-test`. **Nothing is counted on these days alone, and nobody looks at tornadoes on them before that count.** Nothing may be learned from them.

- `places.parquet`: places with a chance of 0.01 or more. `day` (12 to 12 UTC), `t` (when it could be known, as `time` in version 4), `lat`, `lon` (moved on to `t`), `east`, `north` (m/s), `id` (the track, unique within a day), `blend` (the chance).
- `days.txt`: all 188 days read. 58 of them have no place of 0.01 or more; they count too.
- SHA-256: `places.parquet` 2b7e58cdaae7a33aff8e27fe88fe8f2839a4e18302521d5b03a50c5f24265268
- SHA-256: `days.txt` 838d536558fcd2b1a9b61cc900f506831d7d894bb3770b36888b64f8559659c1

**Made by** version 4's models, learned from none of these days: each day by its own fold's models, so nothing within 3 days of it (`score.py` on `tornado-early`). The tables behind it were made without the truth; it isn't in any file.

**Different from version 4's files:** no places under 0.01 at all (there one in five was kept), and no truth.

**Quiet days:** 1.97 places a day with a chance of 0.3 or more, against 45 on version 4's days with 4 tornadoes and more, 6.3 with 1 to 3 and 0.31 without any. So a fixed number of marks a day needs a much lower level here than on the 232 days.

**Gaps:** seven days miss 1 to 20 of 381 scans (most on 2025-06-23 and 2023-11-09); on 2025-10-20 the hourly air is missing for 8 of 100 places.
