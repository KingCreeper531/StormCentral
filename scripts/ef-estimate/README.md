# Can radar and damage photos give a rough EF range?

A test on past tornadoes. Nothing here is part of the app. Pass marks were written before each held-out set was scored (`results/marks-*.md`).

| Test | Result | Marks missed |
| --- | --- | --- |
| Radar alone, 989 held-out tornadoes | right 95.8 %, always "EF0 to EF1" 89.4 % | gain at equal width +1.8 points, needed 2 |
| One photo, 1,246 held-out photos | right 96.9 %, always "EF0 to EF1" 90.6 % | what was hit 58.4 %, needed 60 |
| Photos and radar, 245 held-out tornadoes | right 98.1 %, always "EF0 to EF1" 89.4 % | not clearly better than radar alone (+8 % skill, -1 to +16) |
| "Can't tell" for other pictures | refuses 98 % of ordinary ones, 82 % of 28 lookalikes | refuses 7.8 % of real EF3+, limit 5 |
| Round 2: one photo, small model, 1,119 photos from new judging days | right 95.5 %, always "EF0 to EF1" 88.8 % | what was hit 59.0 %, needed 60 |

In round 2, 38 % of the strong damage (169 photos, 25 tornadoes) got a range that stops below EF3.
The "can't tell" gate of round 2 is not judged yet.

So none passed all of its marks. A single photo never gives a tornado rating: without radar, 58 % of 36 strong tornadoes got a range that stops too low. Never during a tornado: after six minutes of radar that is 56 %.
All held-out sets here have been scored. They can't judge a later version.

Not tested: photos by ordinary people, fakes, AI pictures, finding the tornado without the survey's track.

Data stays out of the repository: NCEI Storm Events, NEXRAD Level II, NOAA Damage Assessment Toolkit thumbnails, Wikimedia's `wit_base`, the census tract file.
Set `EF_DIR` to an empty folder; the scripts read `EF_DIR/data` and run inside `EF_DIR/work`. The 28 lookalikes were picked by eye, so that step isn't scripted.
Order: `events`, `extract.mts` (bundled with esbuild, `@` = `src`), `runfeat`, `cv`, `final_radar`; `datmeta`, `datpick`, `datget`, `embed`, `pcv`, `pfinal`; `match`, `datget3`, `datget10`, `both`, `both_final`; `curve`; `neg2`, `neg3`, `gate`. Round 2: `split2`, `get2`, `capscan`, `capget`, `ord`, `emb3`, `round2`.
