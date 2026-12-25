"""Made-up pictures: python test_came.py"""
import numpy as np

import came

lat, lon = np.array([40.0, 40.0]), np.array([-95.0, -90.0])
row, col = np.round((came.NORTH - lat) * 100).astype(int), np.round((lon - came.WEST) * 100).astype(int)
d3 = came.disks(lat, 3)
a = np.full((3500, 7000), -99.0, np.float32)
a[row[0], col[0]] = 60  # one pixel, 0.95 square km: not enough
assert came.strength(a, row, col, d3).tolist() == [-99, -99]
a[row[0] - 1 : row[0] + 2, col[0] - 1 : col[0] + 1] = 55  # 5.7 square km
assert came.strength(a, row, col, d3).tolist() == [55, -99]
a[row[0], col[0] + 40] = 70
assert came.short(np.array([-999.0, -99, 51.6])).tolist() == [-128, -99, 52]
# A storm that moves 30 pixels east and 10 north in half an hour is found to do so, and is sent on to where it goes.
g = np.random.default_rng(0)
blob = 30 + 25 * g.random((30, 40))
old, new = np.full_like(a, -99), np.full_like(a, -99)
old[row[0] + 20 : row[0] + 50, col[0] - 80 : col[0] - 40] = blob
new[row[0] + 10 : row[0] + 40, col[0] - 50 : col[0] - 10] = blob
v = came.shifts(old, new, row, col)
assert np.allclose(v[0] * 30, [-10, 30]) and np.isnan(v[1]).all(), v
back = np.round(np.nan_to_num(v) * 30).astype(int)
assert came.strength(new, row - back[:, 0], col - back[:, 1], d3)[0] >= 30 > came.strength(new, row, col, d3)[0]
print("all fine")
