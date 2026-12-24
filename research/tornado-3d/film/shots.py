"""The camera's way through the film: 5 s from the ground, then a slow flight round it. shots.py folder [every n-th]  prints one line per picture"""
import sys
import numpy as np
FPS, GROUND, TOTAL = 30, 150, 540
def pose(k):
    t = k / FPS
    if k < GROUND:  # held by hand: a very slow drift
        s = lambda a, b: np.sin(t * a + b)
        return np.array([317, 2404, 12.6]), np.array([10 + 7 * s(.9, 0) + 3 * s(2.3, 1), 0, 440 + 5 * s(1.1, 2) + 2 * s(2.9, 0)]), 42
    u = (k - GROUND) / (TOTAL - GROUND); u = 1 - (1 - min(u / .92, 1)) ** 1.7  # slows down at the end
    b = np.radians(48 + 70 * u); d = 2050 - 150 * u
    return np.array([d * np.sin(b), d * np.cos(b), 380 + 150 * u]), np.array([0, 0, 425 - 20 * u]), 46
if __name__ == "__main__":
    for k in range(0, TOTAL, int(sys.argv[2]) if len(sys.argv) > 2 else 1):
        c, a, f = pose(k); m = (pose(k + 1)[0] - c) * .4 if k >= GROUND and k + 1 < TOTAL else np.zeros(3)
        print(f"{sys.argv[1]}/{k:04d}.raw {k / FPS:.4f} {c[0]:.3f} {c[1]:.3f} {c[2]:.3f} {a[0]:.3f} {a[1]:.3f} {a[2]:.3f} {f} {k + 1} {m[0]:.4f} {m[1]:.4f} {m[2]:.4f}")
