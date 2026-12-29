# Scores of the networks of `tornado-ahead` on its gate's moments

Made blind by the session `tornado-scans`: no truth is in these files, and none was looked at. Only `tornado-ahead` counts on them.

- `dropped-scores-1.parquet`: **dropped, never counted, not to be opened or compared with any outcome.** From the first networks (a5f690d6). They and their control had learned from moments drawn unevenly by the first chance, without a term for it. Settled with the keeper on 2026-12-25, 00:53 UTC, before any count. SHA-256 `9b608bdcb31d4aeb048445d2c237cecfdac3ac6fd3b0b2b0f6636826d618c9bf`.
- `scores2.parquet`: **counted once, by tornado-ahead (gate, 5cbcfce7),** from the networks learned again (`nets2/`, tornado-ahead 0b864759). 4,951 moments, no empty score. SHA-256 `6582b0cd602a53bf5b6339b57d48a978b4ff7c67f022987600eb0e32635034a7`.
- `scores-280b.parquet`: **NEVER USED.** The rehearsal on the 140 days did not pass (2026-12-25, 03:03 UTC, tornado-ahead d16e776b), so these scores never met an outcome and must not be opened against one. half of the 280 other newer days, `handover2` of tornado-ahead at 0ae6d1c, scored with `nets2/`. **No score in it meets an outcome before the rehearsal on the 140 days is through and has passed** (keeper, 2026-12-25, 02:16 UTC); if it does not pass, the file stays unused. 19,888 of 20,414 moments on 84 days, no empty score; 471 have no scan, 55 came too late. SHA-256 `86b4d68d55476b04f0e5ede2060d709e646999310349508b578bbcd5e59e3267`.

## `mark-place/`: a better place for the marks (tornado-scans, `tools/tornado-scans/MARK-PLACE.md`)

What the study read from the radar scans, so that nobody has to load them again. 195 of path 1's older days (2020 to 2022), all of them open and counted there; no newer day and no closed one. No outcome is in these files. `rows.parquet` and `jobs.json.gz` are from `place_read.py rows`, `0` to `3.jsonl.gz` are its readings; unpack them into one folder for `place_count.py`. The study was stopped (17 more right marks, 22 were needed); its one setting is in `place-setting.json` for a later version.
