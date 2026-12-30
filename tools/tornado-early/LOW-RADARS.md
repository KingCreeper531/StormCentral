# Are versions 1 and 2 as good at radars that scan lower first?

Asked on 2026-12-30 (06:07 UTC) as a safety check before the live proof begins on February 1, 2027. Written before anything was counted. **It changes neither version, whatever comes out.** No number of `GAIN.md`, no gain is claimed, none of the six tries is used.

## What is known already
The keeper found on 2026-12-29 (`UNSEEN.md`, point 10) that 25 radars, 14 in July 2023, make a scan at 0.0 to 0.4 degrees before the usual half degree, and that both versions still read the scans at 0.48 and 0.88 degrees there. So the networks see the same two angles as elsewhere. What can still differ: the second scan comes 34 to 100 seconds later, the radars themselves (many stand high), and NOAA's joined grids and ProbSevere, which may use the lower scan.

## Which days and which lists
- **The 232 used days** (`counted/days.txt` on tornado-together, 82 of 2023, 82 of 2024, 68 of 2025), for both versions. Not the 188 and 119 days that wait for October, no closed day, not `second`, not block 1, nothing of 2026.
- **The marks as they were written:** `counted/one.parquet` (version 1) and `counted/line.parquet` (version 2), chances from folds that hadn't learned the day. Only the frozen strong levels, 0.25 and 0.279. Nothing is learned, chosen or moved.
- The common judge (`tornado-proof/judge.py`): right is a tornado within 10 km of the moved mark, 5 minutes before to 30 minutes after it begins.

## Which radar a place belongs to
- Read are the radars with a storm of version 1 within 150 km that day. A mark, a storm and a tornado (where it touches down) belong to the **nearest radar within 150 km that has a volume within 20 minutes**. Those without one are left out and told.
- That radar is **low** on that day if its volume nearest in time has a scan pattern with an angle below 0.44 degrees, read from the pattern at the head of the file (as `low_scans.py` does), **else usual**.
- **Same region:** a usual radar within 400 km of a radar that is low on the same day (of those read that day).
- **Before and after:** radars that are usual on some of the days and low on later ones.

## What is counted
For low against the same region, each version by itself: storms (version 1's storms with a first chance of 0.004 or more), marks per 100 storms, right of 100 marks, found of 100 tornadoes, early of 100 right marks (before a warning or without one). A tornado is found if any mark of that version is right for it. Days aren't weighted.

Ranges: 10,000 draws of blocks of 5 days in a row, **99%** for the differences.

**The two numbers that speak:** right of 100 marks, and found of 100 tornadoes, low minus same region. **A version is "clearly worse there" only if the whole 99% range of one of them is below zero.** Then a sentence goes into the notes for the proof. Marks per storm and early are shown beside it and decide nothing.

**Too few:** with fewer than 100 marks (for right) or 100 tornadoes (for found) on either side, no verdict is given. In every case the result says how large a fall this count could have missed: the lower end of the range. "Not shown to be worse" is not "as good".

Before and after gets a verdict only with 50 marks and 50 tornadoes on both sides, and is told with a warning: other years, other storms.

**Beside it, without any outcome:** of version 1's rows within 150 km that the network should look at (first chance 0.0112 or more), how many have a value of the network, and how old it is, low against same region (`storms/newer-days.parquet`, the same days). That would show a radar that is read badly even where there are few tornadoes. Told as well: how far the marks are from their radar in both groups, because distance alone makes a difference.

Which radars are low is read first. No mark is laid beside a tornado before the keeper's yes.
