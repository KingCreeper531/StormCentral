"""python test_learn.py: turning a picture and the beam's direction have to go the same way."""
import numpy as np

import learn as L


class Fixed:
    def __init__(self, a):
        self.a = a

    def uniform(self, lo, hi, n):
        return np.full(n, self.a if lo == -15 else 0.0)


# A bright line from the middle along the beam: it has to stay along the beam that is handed over.
for up, right in ((0.8, 0.6), (-0.5, 0.866), (0.0, -1.0)):
    x = np.full((1, 5, L.N, L.N), 128, np.uint8)
    for r in np.arange(4, 24, 0.2):
        x[0, :, int(L.N / 2 - r * up), int(L.N / 2 + r * right)] = 255
    for a in (-15.0, 0.0, 15.0):
        z = L.batch(x, np.array([[0, -1, -1]]), np.array([[up, right]], np.float32), np.zeros(1, np.float32), 1, Fixed(a)).numpy()[0]
        i, j = np.nonzero(z[0] > 0.8)
        u, v = L.OUT / 2 - (i + 0.5), (j + 0.5) - L.OUT / 2
        u, v = u.mean(), v.mean()
        n = np.hypot(u, v)
        assert abs(u / n - z[5, 0, 0]) < 0.06 and abs(v / n - z[6, 0, 0]) < 0.06, (a, u / n, v / n, z[5, 0, 0], z[6, 0, 0])
print("all right")
