# Step 1: can radar see the swirl at all before the tornado? Rules, written before the first number

**Tornadoes.** NOAA Storm Events 2016 to 2025 (lower 48, joined over county lines), only days in `open-spells.txt`, in an order drawn with seed 1. They are gone through in that order until 100 tornadoes in lines are found. Any distance up to 230 km, any hour, any strength. Reports that name a hurricane, a tropical storm or a depression are left out.

**Radar.** The nearest weather service radar with a volume begun in the 12 minutes before the official start.

**A line, decided by two methods that must agree,** both from that radar's lowest reflectivity picture before the start, both without the tornado's strength, warnings or any wind picture:
1. *Automatic* (`lines.py`): echo of 35 dBZ or more (or, second try, 40 or more), gaps up to 8 km closed; the piece within 10 km of the tornado is at least 100 km long and at least 3 times as long as wide (area divided by length).
2. *By eye:* a reader who sees only the reflectivity picture with the place marked says line, not a line, or unsure. Only "line" counts: a band of strong echo of at least about 100 km that belongs together as one thing, with the place in it or at its edge. Not: single storms next to each other with clear gaps, a clump, a supercell with a ragged tail, or a place in the light rain behind.

How often the two disagree is reported.

**A swirl** (`swirl.py`): in a lowest-tilt wind picture (below 0.75 degrees), unfolded, the place of highest cyclonic shear (plane fitted over 2.5 km across and 1 km along the beam) within 6 km of where the tornado's place was at that moment. That place is the official start point moved back with the line's motion, measured by matching successive reflectivity pictures. It counts as a swirl if half the difference between the fastest wind away and the fastest toward the radar, at most 7 km apart across the beam, is **10 m/s or more**. Also given for 15 m/s. Impossible unfolding counts as not seen, and is counted.

**The number.** In how many of the 100 was there a swirl in the last lowest scan taken at least 1 minute before the official start. Range: 95%, whole days redrawn. By distance: up to 50, 50 to 100, 100 to 150, over 150 km.

**The fake.** The same search in the same scan at up to 4 other spots at the front of the same line, at the same distance from the radar (within 20 km), at least 20 km from the tornado and from any tornado within 45 minutes. A line has shear everywhere, so a search finds "swirls" by chance. **What radar really shows is the number for the tornado against the number for the fakes.** Both are reported, and the third that decides about going on is taken from the plain number AND from the excess, (tornado − fake) / (1 − fake). If only the plain number is over a third, that is the finding.

**By eye as well:** the wind pictures of the 100 and of one fake for each, mixed, marked in the middle and without names, are read by someone who doesn't know which is which.

**Also given:** two scans in a row; the same number at 5, 10, 15, 20 and 30 minutes ahead and after the start, because official times can be off; night and day; the reason when nothing is seen (no wind there, too far, only weak shear).
