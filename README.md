# Rotating storm cells, one row per cell and ten minutes

`cells.parquet` (zstd, 141,049 rows). Days run from 12 to 12 UTC; `days.txt` lists the 427 days in it. They are free days (tools/tornado-proof/free-days.txt on tornado-look-test) that are also in tools/storm-twins/open-days.txt on storm-twins and were ready on 2026-12-24. The 200 compare days (`compare-days-left-out.txt`), the closed days and the storm twins' confirmation days are not in it.

**There are no outcomes in it:** no tornado and no report. Made with `tools/tornado-look/v2/chains.py` on branch tornado-ai-2.

**Which cells:** on a radar's storm list with rotation rank 3 or more or a TVS, within 150 km of the nearest working radar, linked by movement. Kept only with a ProbSevere outline within 10 km, and with rank 5 or more in the last 30 minutes, a TVS now, or a chance of 0.003 or more. Weakly rotating neighbours are therefore not complete.

| column | meaning |
|---|---|
| day, cell | day and number of the cell on that day; together they name one cell |
| t | seconds since 1970 when the ProbSevere file was there (up to March 2023: its time plus 2 minutes) |
| lat, lon | place at t: the newest list known then, moved on with the cell's motion |
| east, north | motion, m/s |
| ps_id | NOAA's number of the outline it sits in or next to |
| rank, rank_max30, tvs | rotation rank now, highest of 30 minutes, TVS now |
| cell_vil, cell_top, cell_dbz | from the storm list (top in thousands of feet) |
| radar_km, beam_km | distance to the radar; height of the beam at the outline |
| age_min | minutes since the cell was first listed (at most 120) |
| shear_low_max, shear_low_p98, shear_mid_p98 | azimuthal shear of the outline, 1/s: low levels highest and 98th percentile, middle levels 98th |
| mlcape, mucape, srh01, ebshear, wind13, pwat, wb0, cape1030 | surroundings; days before 2025-08-05 mapped to ProbSevere 3.0's scale (shear and wind in knots, pwat in inches, wb0 in thousands of feet) |
| stp, ehi | made from those, without MLCIN |
| mesh, flash, lja | hail size (inches), flashes a minute, lightning jump |
| outline_km2, outline_long, outline_wide | size of the outline (km², km) |
| km_to_outline | 0 inside |
| cells_in_outline, cells_in_40km | rotating cells in the same outline (this one included), others within 40 km |
| probtor | highest ProbTor (%) within 5 km |
| chance | round 2's model on days it hasn't learned from. It did learn from tornadoes of other days, the twins' confirmation days among them: don't use it to match or test |
| warned | a tornado warning's first polygon held the place at t |
| ps3 | after the change to ProbSevere 3.0 |

Most values are rounded to three digits. The outline's values belong to the whole outline: two cells with the same ps_id and t have the same ones.
