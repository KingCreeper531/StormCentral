# How good is it live?

Rules, written on 28 December 2026 at 10:31 UTC, before the first count. Nothing is trained or changed by this.

1. **What**: every estimate the public server shows from the scan of 10:21 UTC on, for at least six hours, kept as it came. It says one thing for the whole hour, so for 10, 30 and 60 minutes the same program is run again on the same scans, and only counted when its map for the hour equals the server's in at least 99.5 % of the cells.
2. **Against**: the radar that followed (the same MRMS picture, within 90 seconds of the minute), "the picture stays as it is", "the picture only moves" (optical flow, the network's own motion) and Future radar's real code. Rain or none is 20 dBZ, moderate 35, heavy 45. The app shows only the first two; heavy is the network's own number that nobody sees.
3. **Score**: hits / (hits + misses + false alarms), with the cut-offs of chosen.json that were fixed in December, and hits and false alarms beside it. For the hour: said against came, in tenths. Worse means: lower by the middle value and in at least 95 of 100 redrawings of 5-degree blocks; "from which minute on" is the first of 10, 20, 30, 45 and 60 minutes from which it's worse and stays so.
4. **Snow and slow, wide rain**: cold is a wet-bulb temperature at the ground of 0 °C or less (MRMS), mixed 0 to 1.5, warm above. Wide is a 5-degree block with 20 dBZ on at least a tenth of it and 45 dBZ on less than a hundredth of that; slow, when its motion is under 35 km/h. The box of today's storm (37 to 48 N, 83 to 66 W) is counted apart.
5. **One storm is one storm**: its hours aren't independent, and nothing general is claimed from today alone. So the same groups are counted on the 51 days of 2025 already here (October to March, whole days redrawn). `net_a` wasn't trained on them; its cut-offs were chosen on 26 of them.

Changes after the first count: of the 51 days, the 25 that lie in October to March were counted, as winter is the question. The first five estimates said rain too often in cold air, so `told.py` counts on the same 25 days how often each tenth came true, by temperature.
