# Warnings at night: the first half (2026-12-25 10:37 UTC, closed half still shut)

9,862 tornadoes on 1,324 days, 1,849 of them at night on 406 days. All tables: `first.txt`. Ranges of the three numbers 98.3%.

| held equal | at night | the same tornadoes by day | difference |
|---|---|---|---|
| 1. 5 minutes or more of warning | 41.9 of 100 | 45.3 | **-3.4 points [-8.1 to +1.2]** |
| 2a. radar's list noticed it, silent radar counts as missed | 75.5 | 64.0 | **+11.5 [+5.5 to +16.5]** |
| 2b. the same, silent radar left out | 77.8 | 68.6 | **+9.2 [+3.7 to +13.9]** |
| 3. killed somebody | 2.3 | 2.3 | **1.0 times [0.6 to 1.6]** |

**What I noticed, before the closed half:**
- **It isn't the night as a whole.** Late evening is like the day (-0.2), after midnight is worse (-7.6 [-14.6 to -1.4]). **Added to what is told from the closed half: both parts by themselves.** They are no main numbers: the answer stays with the night as a whole.
- **Radar's list notices more at night, not less.** Part of it is chance: marks lie about everywhere more often at night. 40 km beside the tornado, in four directions, there was one at 13.6 of 100 at night and 8.6 by day (**added after the first look**, shown beside question 2 in the closed half as well). With that taken off (a chance mark counts for nothing), 74 and 66 of 100 are left.
- So with a rotation on the list, night was warned less: -8.3 [-13.7 to -3.1] among those noticed.
- **Deaths:** the plain difference (2.3 to 1.5 of 100) is gone with strength and the rest held equal. The record since 2009 has few deadly night tornadoes (43 here), so the range is wide. That doesn't contradict the known "twice as likely", which is the plain number since 1950.
- **First of the day** changes much: held equal too, night is at -8.3 instead of -3.4, because by day more tornadoes are the first near them. It stays outside the answer, as written.
- **Times:** if night's touchdowns were all written 2 minutes too early, the difference would be gone. So question 1 leans on times that are hardly that exact.
- Against known numbers: warned before by day 50.7, evening 60.8, night 50.4. Anderson-Frey and Brooks (2003 to 2017) have 60.9, 73.1 and 63.5: the same order. Ours are lower, as a warning in the minute of touchdown or later isn't "before", and the outline has to cover the place.

**Does the range keep its word?** (`sim.txt`) With no difference put in, 2 of 100 made-up sets said "yes" or "better" (3 allowed), and the ranges held the truth 98 of 100 times. A true -5 points is found 65 of 100 times, -10 always. The made-up ranges are a little narrower (4.0 to 4.7 points) than the real one, as only days share their luck there, not blocks of five.

**Radar marks in 2008** (closed half, looked at without any tornado): every month has marks on 26 or more of its kept days, from 89 to 150 radars.

The closed half gets the same code, unchanged. SHA-256:
```
5e7bd980d9468d4ea21af451701a934310713a8b27fc4ffca852ac4466f2ec4d  table.py
43d80005b2a976fd0d6a24f2356dbb910b18c4153dcbd8335a1a8477df9753e2  count.py
a8baa5e9898e47fa584c3191359739e08e7d739e626608a9093fdf54b2fe4ed8  sim.py
3515f4b991cd090dbd934958f19bfe45c51b76848c52b17079a3ea24a8becef3  tornadoes-first.parquet
```
